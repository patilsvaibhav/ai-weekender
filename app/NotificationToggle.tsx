"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../convex/_generated/api";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export default function NotificationToggle() {
  const activeSub = useQuery(api.push.getActiveSubscription);
  const subscribeMutation = useMutation(api.push.subscribe);
  const unsubscribeMutation = useMutation(api.push.unsubscribe);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOn = !!activeSub;

  async function toggle() {
    setError(null);
    setBusy(true);
    try {
      if (isOn) {
        // Turn off: unsubscribe browser-level first, then DB
        const reg = await navigator.serviceWorker.ready;
        const pushSub = await reg.pushManager.getSubscription();
        if (pushSub) await pushSub.unsubscribe();
        await unsubscribeMutation({});
      } else {
        // Turn on: request permission, subscribe, save to DB
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setError("Permission denied. Enable notifications in your browser settings.");
          return;
        }
        const reg = await navigator.serviceWorker.ready;
        const pushSub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
        const json = pushSub.toJSON();
        await subscribeMutation({
          endpoint: json.endpoint!,
          p256dh: (json.keys as Record<string, string>).p256dh,
          auth: (json.keys as Record<string, string>).auth,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <span className="text-xs font-semibold uppercase" style={{ letterSpacing: "0.11em", color: "#919191" }}>
        Reminders
      </span>
      <button
        onClick={toggle}
        disabled={busy || activeSub === undefined}
        aria-label={isOn ? "Disable reminders" : "Enable reminders"}
        className="relative flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-40"
        style={{ backgroundColor: isOn ? "#00bbff" : "#d1d5db" }}
      >
        <span
          className="absolute h-4 w-4 rounded-full bg-white shadow transition-transform"
          style={{ transform: isOn ? "translateX(24px)" : "translateX(4px)" }}
        />
      </button>
      {error && <p className="text-xs" style={{ color: "#d1322d" }}>{error}</p>}
    </div>
  );
}
