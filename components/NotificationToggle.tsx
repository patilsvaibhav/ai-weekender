"use client";

/**
 * components/NotificationToggle.tsx
 *
 * A small toggle switch that enables / disables browser push notifications
 * for task reminders.
 *
 * Behaviour:
 *   - ON:  requests permission → subscribes PushManager → saves to Convex
 *   - OFF: marks Convex subscription inactive
 *   - Blocked: shows inline message, toggle stays off
 *
 * Design: Kuvera-inspired
 *   - Track: cyan #00bbff when ON, #e8e8e8 when OFF
 *   - Label: 10px, weight 800, uppercase, #919191
 *   - Radius: 4px (toggle pill), not pill-shaped
 */

import { useState, useEffect } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";

// VAPID public key from Next.js environment (must be exposed as NEXT_PUBLIC_)
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

// Convert the URL-safe base64 VAPID public key to a Uint8Array for PushManager
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
}

export function NotificationToggle() {
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isLoading, setIsLoading] = useState(false);

  // Convex queries + mutations
  const activeSubscription = useQuery(api.push.getActiveSubscription);
  const subscribeMutation = useMutation(api.push.subscribe);
  const unsubscribeMutation = useMutation(api.push.unsubscribe);

  // Keep local permission state in sync with the browser
  useEffect(() => {
    if (typeof Notification !== "undefined") {
      setPermission(Notification.permission);
    }
  }, []);

  // Derive the toggle's current visual state from the Convex subscription
  // (null while loading, true if active subscription exists)
  const isOn = activeSubscription?.is_active === true;
  const isBlocked = permission === "denied";

  async function handleToggle() {
    if (isLoading) return;

    if (isOn) {
      // --- Turn OFF ---
      setIsLoading(true);
      try {
        // Cancel the browser-level push subscription so the push service stops
        // delivering messages to this device. Without this the push service
        // would keep sending (and web-push would keep succeeding) even though
        // Convex marks the subscription inactive — wasting push quota and
        // causing the next re-subscribe to generate a new endpoint anyway.
        if ("serviceWorker" in navigator) {
          const swReg = await navigator.serviceWorker.ready;
          const pushSub = await swReg.pushManager.getSubscription();
          if (pushSub) {
            await pushSub.unsubscribe();
          }
        }
        // Mark inactive in Convex DB after the browser subscription is gone
        await unsubscribeMutation();
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // --- Turn ON ---
    if (!("Notification" in window)) {
      // Browser doesn't support notifications — silently bail
      return;
    }

    if (permission === "denied") {
      // Already blocked — nothing we can do programmatically
      return;
    }

    setIsLoading(true);
    try {
      // Request notification permission (will show native browser prompt
      // only if current permission is "default")
      const result = await Notification.requestPermission();
      setPermission(result);

      if (result !== "granted") {
        // User dismissed or denied — don't subscribe
        return;
      }

      // Register the service worker (idempotent — returns existing if already registered)
      const swRegistration = await navigator.serviceWorker.ready;

      if (!VAPID_PUBLIC_KEY) {
        console.error(
          "NEXT_PUBLIC_VAPID_PUBLIC_KEY is not set. Cannot subscribe to push."
        );
        return;
      }

      // Subscribe the browser to push notifications
      const subscription = await swRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
      });

      // Extract the subscription keys
      const subJson = subscription.toJSON();
      const { endpoint, keys = {} } = subJson;
      const { p256dh, auth } = keys;

      if (!endpoint || !p256dh || !auth) {
        console.error("Push subscription is missing required keys.");
        return;
      }

      // Persist the subscription in Convex
      await subscribeMutation({ endpoint, p256dh, auth });
    } catch (err) {
      console.error("Failed to enable push notifications:", err);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
      {/* Label row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
        }}
      >
        <span
          style={{
            fontSize: "10px",
            fontWeight: 800,
            textTransform: "uppercase",
            color: "#919191",
            letterSpacing: "0.05em",
            fontFamily: "Poppins, sans-serif",
          }}
        >
          Reminders
        </span>

        {/* Toggle switch */}
        <button
          role="switch"
          aria-checked={isOn}
          aria-label="Enable push notifications for task reminders"
          disabled={isBlocked || isLoading}
          onClick={handleToggle}
          style={{
            position: "relative",
            display: "inline-flex",
            alignItems: "center",
            width: "36px",
            height: "20px",
            borderRadius: "4px",
            border: "none",
            cursor: isBlocked ? "not-allowed" : isLoading ? "wait" : "pointer",
            backgroundColor: isOn ? "#00bbff" : "#e8e8e8",
            transition: "background-color 150ms ease",
            padding: 0,
            flexShrink: 0,
            opacity: isBlocked ? 0.5 : 1,
          }}
        >
          {/* Thumb */}
          <span
            style={{
              position: "absolute",
              top: "2px",
              left: isOn ? "calc(100% - 18px)" : "2px",
              width: "16px",
              height: "16px",
              borderRadius: "2px",
              backgroundColor: "#ffffff",
              transition: "left 150ms ease",
              boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
            }}
          />
        </button>

        {/* Loading indicator */}
        {isLoading && (
          <span
            style={{
              fontSize: "10px",
              color: "#919191",
              fontFamily: "Poppins, sans-serif",
            }}
          >
            …
          </span>
        )}
      </div>

      {/* Blocked message */}
      {isBlocked && (
        <p
          style={{
            margin: 0,
            fontSize: "11px",
            color: "#919191",
            fontFamily: "Poppins, sans-serif",
            lineHeight: 1.4,
            maxWidth: "240px",
          }}
        >
          Notifications are blocked — enable them in your browser settings
        </p>
      )}
    </div>
  );
}

export default NotificationToggle;
