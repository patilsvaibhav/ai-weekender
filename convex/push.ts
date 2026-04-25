import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";

export const subscribe = mutation({
  args: {
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
  },
  handler: async (ctx, { endpoint, p256dh, auth }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const existing = await ctx.db
      .query("push_subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const match = existing.find((s) => s.endpoint === endpoint);

    if (match) {
      await ctx.db.patch(match._id, { p256dh, auth, is_active: true });
    } else {
      for (const sub of existing) {
        if (sub.is_active) await ctx.db.patch(sub._id, { is_active: false });
      }
      await ctx.db.insert("push_subscriptions", {
        userId,
        endpoint,
        p256dh,
        auth,
        is_active: true,
      });
    }

    await ctx.db.patch(userId, { notifications_enabled: true });
  },
});

export const unsubscribe = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const subs = await ctx.db
      .query("push_subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    for (const sub of subs) {
      if (sub.is_active) await ctx.db.patch(sub._id, { is_active: false });
    }

    await ctx.db.patch(userId, { notifications_enabled: false });
  },
});

export const getActiveSubscription = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;

    return await ctx.db
      .query("push_subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .filter((q) => q.eq(q.field("is_active"), true))
      .first() ?? null;
  },
});
