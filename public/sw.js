/**
 * public/sw.js — Service Worker for push notifications
 *
 * Handles:
 *   1. push          — displays browser notification when a reminder fires
 *   2. notificationclick — routes action button taps
 *   3. pushsubscriptionchange — re-subscribes and updates Convex when the
 *                               browser rotates push credentials
 *
 * This file is plain JavaScript (not TypeScript) because service workers
 * are loaded directly by the browser without a bundler step.
 *
 * The Convex React client is NOT available here. Writes to Convex happen via
 * Next.js API proxy routes (same-origin, so relative URLs work in the SW):
 *   - POST /api/complete-task  → proxied to Convex HTTP Action (token-authenticated)
 *   - POST /api/resubscribe    → proxied to Convex HTTP Action (identifies user by old endpoint)
 */

// ---------------------------------------------------------------------------
// push — Show notification when the server sends a reminder
// ---------------------------------------------------------------------------

self.addEventListener("push", (event) => {
  if (!event.data) {
    console.warn("[sw] Push event received with no data — ignoring.");
    return;
  }

  let payload;
  try {
    payload = event.data.json();
  } catch (err) {
    console.error("[sw] Failed to parse push payload as JSON:", err);
    return;
  }

  const title = payload.title || "Personal Assistant";
  const options = {
    body: payload.body || "You have a reminder.",
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    // `data` is passed through to the notificationclick handler
    data: payload.data || {},
    actions: [
      { action: "complete", title: "Mark Complete" },
      { action: "view", title: "View Task" },
    ],
    // Keep the notification visible until the user interacts with it
    requireInteraction: true,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// ---------------------------------------------------------------------------
// notificationclick — Handle taps on notification buttons
// ---------------------------------------------------------------------------

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  const action = event.action;

  if (action === "complete") {
    // "Mark Complete" tapped — call the Convex HTTP action with the task ID
    // and the per-task completion token (no user session required).
    event.waitUntil(
      (async () => {
        const { taskId, token } = data;

        if (!taskId || !token) {
          console.error("[sw] Mark complete: missing taskId or token in notification data.");
          return;
        }

        try {
          const response = await fetch("/api/complete-task", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ taskId, token }),
          });

          if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            console.error("[sw] complete-task failed:", response.status, err);
          } else {
            console.log("[sw] Task marked complete:", taskId);
          }
        } catch (err) {
          console.error("[sw] Network error calling complete-task:", err);
        }
      })()
    );
  } else {
    // "View Task" tapped, or user tapped the notification body itself —
    // open or focus the app window.
    event.waitUntil(
      (async () => {
        const allClients = await clients.matchAll({
          type: "window",
          includeUncontrolled: true,
        });

        // If the app is already open in a tab, focus it
        for (const client of allClients) {
          const url = new URL(client.url);
          if (url.pathname === "/") {
            await client.focus();
            return;
          }
        }

        // Otherwise open a new tab
        await clients.openWindow("/");
      })()
    );
  }
});

// ---------------------------------------------------------------------------
// pushsubscriptionchange — Browser rotated the push subscription credentials
// ---------------------------------------------------------------------------
// This fires when the browser invalidates the current subscription (e.g. after
// a browser update or if the push service rotates keys). We re-subscribe and
// POST the new subscription to a Convex endpoint so reminders keep working.
//
// Note: `event.oldSubscription` and `event.newSubscription` may be null
// depending on the browser — we use `self.registration.pushManager.subscribe()`
// to get a fresh subscription if newSubscription is unavailable.

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      let newSubscription = event.newSubscription;

      if (!newSubscription) {
        // Re-subscribe with the same application server key as before.
        // VAPID_PUBLIC_KEY is baked in as a global by the page that registered
        // the service worker — we read it from the old subscription's options,
        // or fall back to the NEXT_PUBLIC_VAPID_PUBLIC_KEY env var exposed
        // by Next.js on the window (not available here, so we use a fallback
        // stored in IndexedDB or the old subscription).
        const applicationServerKey =
          event.oldSubscription?.options?.applicationServerKey ||
          null;

        if (!applicationServerKey) {
          console.error(
            "[sw] pushsubscriptionchange: cannot re-subscribe — " +
              "no applicationServerKey available. " +
              "User must manually re-enable notifications."
          );
          return;
        }

        try {
          newSubscription = await self.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey,
          });
        } catch (err) {
          console.error("[sw] Failed to re-subscribe after pushsubscriptionchange:", err);
          return;
        }
      }

      // Serialize the new subscription for transmission
      const subJson = newSubscription.toJSON();
      const { endpoint: newEndpoint, keys = {} } = subJson;
      const { p256dh, auth } = keys;

      if (!newEndpoint || !p256dh || !auth) {
        console.error("[sw] pushsubscriptionchange: new subscription is missing keys.");
        return;
      }

      // The old endpoint identifies the user in Convex (no auth session in SW).
      const oldEndpoint = event.oldSubscription?.endpoint;
      if (!oldEndpoint) {
        console.error(
          "[sw] pushsubscriptionchange: oldSubscription.endpoint is unavailable. " +
            "Cannot identify user — update aborted. User must re-enable notifications."
        );
        return;
      }

      // POST old + new subscription data to the Next.js proxy which forwards to
      // the Convex HTTP action. The Convex action looks up the user by oldEndpoint.
      try {
        const response = await fetch("/api/resubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ oldEndpoint, newEndpoint, p256dh, auth }),
        });

        if (!response.ok) {
          console.error("[sw] Failed to update subscription after change:", response.status);
        } else {
          console.log("[sw] Push subscription updated successfully after change.");
        }
      } catch (err) {
        console.error("[sw] Network error updating subscription:", err);
      }
    })()
  );
});
