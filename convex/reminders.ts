/**
 * convex/reminders.ts
 *
 * Scheduled reminder sender for the personal to-do assistant.
 *
 * ============================================================
 * RUNTIME APPROACH: "use node" + web-push library
 * ============================================================
 * The `web-push` npm package requires Node.js built-ins:
 *   - `crypto`  (used by encryption-helper.js and vapid-helper.js)
 *   - `https`   (used by web-push-lib.js for outbound HTTP requests)
 *   - `http_ece` (npm transitive dep; also uses Node crypto)
 *   - `jws`, `asn1.js` (npm transitive deps for VAPID JWT signing)
 *
 * The default Convex runtime is a V8 isolate — it has Web Crypto
 * (crypto.subtle) and fetch, but NOT Node built-ins. Importing web-push in
 * the default runtime would fail at runtime with module resolution errors.
 *
 * Solution: `"use node"` directive at the top of this file. Convex's bundler
 * detects this string and routes the entire file to the Node.js 18+ runtime,
 * making all Node APIs and npm packages available.
 *
 * IMPORTANT CONSTRAINT: A "use node" file may only export actions (action,
 * internalAction, httpAction). Queries and mutations must live in separate
 * files — they always execute in the V8 runtime regardless of the directive.
 * Moving getTaskAndUser and markSubscriptionInactive to remindersHelpers.ts
 * keeps this file valid.
 *
 * See poc/poc3-webpush-research.md for the full compatibility analysis.
 * ============================================================
 */
"use node";

import webpush from "web-push";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

// ---------------------------------------------------------------------------
// send — internal Action (scheduled by tasks.create / tasks.update)
// ---------------------------------------------------------------------------
// Fires at the task's reminder_datetime via ctx.scheduler.runAt().
// Fetches task + user + subscription via an internal query, checks
// notification consent, and delivers the push notification.
//
// This action is NOT publicly callable — only the Convex scheduler invokes it.
// Actions are at-most-once — this will NOT be automatically retried on failure.

export const send = internalAction({
  args: {
    taskId: v.id("tasks"),
    // userId is passed for logging context; authoritative lookup is from the
    // task document itself to avoid stale-argument issues.
    userId: v.id("users"),
  },
  handler: async (ctx, { taskId }) => {
    // Fetch task + user + active subscription via internal query
    const data = await ctx.runQuery(internal.remindersHelpers.getTaskAndUser, {
      taskId,
    });

    if (!data) {
      console.log(`[reminders.send] Task ${taskId} not found — skipping.`);
      return;
    }

    const { task, user, subscription } = data;

    // Skip if task is already complete (completed before reminder fired)
    if (task.is_complete) {
      console.log(
        `[reminders.send] Task ${taskId} already complete — skipping.`
      );
      return;
    }

    // Respect the user's global notification preference
    if (!user.notifications_enabled) {
      console.log(
        `[reminders.send] Notifications disabled for user ${user._id} — skipping.`
      );
      return;
    }

    // No active push subscription — nothing to deliver to
    if (!subscription) {
      console.log(
        `[reminders.send] No active push subscription for user ${user._id} — skipping.`
      );
      return;
    }

    // Read VAPID credentials from Convex environment variables
    const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
    const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
    const vapidSubject = process.env.VAPID_SUBJECT;

    if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
      console.error(
        "[reminders.send] VAPID environment variables are not configured. " +
          "Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT in Convex dashboard."
      );
      return;
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    // Build the push notification payload.
    // `token` is the per-task completion secret stored on the task document.
    // The service worker includes it when calling POST /api/complete-task
    // so the HTTP action can authenticate the request without a user session.
    // See poc/poc5-findings.md for the security analysis.
    const payload = JSON.stringify({
      title: "Personal Assistant",
      body: `Don't forget: ${task.title}`,
      data: {
        taskId: task._id,
        token: task.completion_token ?? "",
      },
    });

    const pushSubscription = {
      endpoint: subscription.endpoint,
      keys: {
        p256dh: subscription.p256dh,
        auth: subscription.auth,
      },
    };

    try {
      await webpush.sendNotification(pushSubscription, payload);
      console.log(
        `[reminders.send] Push delivered for task ${taskId} (user ${user._id})`
      );
    } catch (err: unknown) {
      // web-push throws a WebPushError with .statusCode for HTTP-level failures
      const webPushErr = err as {
        statusCode?: number;
        body?: string;
        message?: string;
      };

      if (webPushErr.statusCode === 410 || webPushErr.statusCode === 404) {
        // 410 Gone / 404 Not Found — subscription is expired or revoked.
        // Mark it inactive so future reminders skip it cleanly.
        console.warn(
          `[reminders.send] Subscription for user ${user._id} is gone ` +
            `(HTTP ${webPushErr.statusCode}) — marking inactive.`
        );
        await ctx.runMutation(
          internal.remindersHelpers.markSubscriptionInactive,
          { subscriptionId: subscription._id }
        );
      } else {
        // Transient or unexpected error — log and move on
        console.error(
          `[reminders.send] Push delivery failed for task ${taskId}: ` +
            `HTTP ${webPushErr.statusCode ?? "?"} — ${webPushErr.body ?? webPushErr.message}`
        );
      }
    }
  },
});
