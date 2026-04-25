/**
 * convex/remindersHelpers.ts
 *
 * Internal queries and mutations that support the `reminders.ts` action.
 *
 * These MUST live in a separate file from reminders.ts because:
 * - reminders.ts uses `"use node"` — that directive applies to the entire file
 *   and only actions can appear in a "use node" file.
 * - Queries and mutations always run in the default V8 runtime, regardless of
 *   any directive. Mixing them into a "use node" file would cause a bundler error.
 *
 * This file has NO "use node" directive — it runs in the V8 isolate.
 */

import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

// ---------------------------------------------------------------------------
// getTaskAndUser — internal Query
// ---------------------------------------------------------------------------
// Fetches the task, its owning user, and the user's active push subscription
// in a single query. Called by reminders.send via ctx.runQuery.

export const getTaskAndUser = internalQuery({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const task = await ctx.db.get(taskId);
    if (!task) {
      return null;
    }

    const user = await ctx.db.get(task.userId);
    if (!user) {
      return null;
    }

    // Fetch the user's active push subscription
    const subscription = await ctx.db
      .query("push_subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .filter((q) => q.eq(q.field("is_active"), true))
      .first();

    return { task, user, subscription: subscription ?? null };
  },
});

// ---------------------------------------------------------------------------
// markSubscriptionInactive — internal Mutation
// ---------------------------------------------------------------------------
// Called by reminders.send when the push service returns 410 or 404
// (subscription revoked or expired). Marks it inactive so future reminders
// skip it cleanly without attempting a failed delivery again.

export const markSubscriptionInactive = internalMutation({
  args: { subscriptionId: v.id("push_subscriptions") },
  handler: async (ctx, { subscriptionId }) => {
    const sub = await ctx.db.get(subscriptionId);
    if (!sub) {
      // Already deleted — nothing to do
      return;
    }
    await ctx.db.patch(subscriptionId, { is_active: false });
  },
});

// ---------------------------------------------------------------------------
// upsertSubscriptionByOldEndpoint — internal Mutation
// ---------------------------------------------------------------------------
// Called by the HTTP action POST /api/resubscribe when the service worker's
// pushsubscriptionchange handler fires (browser rotated push credentials).
//
// The SW has no auth session, so we identify the user by looking up the OLD
// endpoint that the browser is replacing. The old endpoint is known to the SW
// via event.oldSubscription.endpoint. If the old endpoint is not found (e.g.
// the user cleared the DB or this device was never registered), we bail out —
// the user must manually re-enable notifications from the app.

export const upsertSubscriptionByOldEndpoint = internalMutation({
  args: {
    oldEndpoint: v.string(),
    newEndpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
  },
  handler: async (ctx, { oldEndpoint, newEndpoint, p256dh, auth }) => {
    // Find the old subscription to determine which user this belongs to
    const oldSub = await ctx.db
      .query("push_subscriptions")
      .filter((q) => q.eq(q.field("endpoint"), oldEndpoint))
      .first();

    if (!oldSub) {
      // Old endpoint not recognised — cannot determine user. Log and bail.
      console.warn(
        `[resubscribe] Old endpoint not found in DB — user must re-enable manually.`
      );
      return;
    }

    const userId = oldSub.userId;

    // Fetch all subscriptions for this user
    const allSubs = await ctx.db
      .query("push_subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    // Check if the new endpoint is already registered
    const matchNew = allSubs.find((s) => s.endpoint === newEndpoint);

    if (matchNew) {
      // Already exists — update keys and mark active
      await ctx.db.patch(matchNew._id, { p256dh, auth, is_active: true });
    } else {
      // Mark all existing subs inactive, then insert new one
      for (const sub of allSubs) {
        if (sub.is_active) {
          await ctx.db.patch(sub._id, { is_active: false });
        }
      }
      await ctx.db.insert("push_subscriptions", {
        userId,
        endpoint: newEndpoint,
        p256dh,
        auth,
        is_active: true,
      });
    }

    // Always mark the old subscription inactive (it may be the same record if
    // the endpoint string somehow stayed the same, which is harmless to patch)
    if (!matchNew || matchNew._id !== oldSub._id) {
      await ctx.db.patch(oldSub._id, { is_active: false });
    }
  },
});

// ---------------------------------------------------------------------------
// markTaskComplete — internal Mutation
// ---------------------------------------------------------------------------
// Called by the HTTP action (convex/http.ts) when the service worker's
// "Mark Complete" button triggers POST /api/complete-task.
// Verifies the per-task completion token before marking the task done.

export const markTaskComplete = internalMutation({
  args: {
    taskId: v.id("tasks"),
    token: v.string(),
  },
  handler: async (ctx, { taskId, token }) => {
    const task = await ctx.db.get(taskId);
    if (!task) {
      return { success: false, error: "Task not found" } as const;
    }

    // Verify the completion token matches the one stored on the task
    if (!task.completion_token || task.completion_token !== token) {
      return { success: false, error: "Invalid token" } as const;
    }

    if (task.is_complete) {
      // Idempotent — already done, treat as success
      return { success: true } as const;
    }

    // Cancel any pending reminder job before marking complete
    if (task.reminder_job_id) {
      try {
        await ctx.scheduler.cancel(task.reminder_job_id);
      } catch {
        // Already fired or cancelled — safe to ignore
      }
    }

    await ctx.db.patch(taskId, {
      is_complete: true,
      completed_at: Date.now(),
      reminder_job_id: undefined,
    });

    return { success: true } as const;
  },
});
