import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

export default defineSchema({
  ...authTables,
  users: defineTable({
    email: v.string(),
    notifications_enabled: v.boolean(),
    role: v.optional(v.literal("admin")),
  }).index("by_email", ["email"]),
  tasks: defineTable({
    userId: v.id("users"),
    rawInput: v.string(),
    title: v.string(),
    due_datetime: v.optional(v.number()),
    reminder_datetime: v.optional(v.number()),
    reminder_job_id: v.optional(v.id("_scheduled_functions")),
    is_complete: v.boolean(),
    completed_at: v.optional(v.number()),
    // Per-task secret for service worker mark-complete (no user session needed).
    // Generated at task creation, included in push payloads, verified by HTTP action.
    // Added by Slice C (POC 5).
    completion_token: v.optional(v.string()),
  }).index("by_user", ["userId"]),
  push_subscriptions: defineTable({
    userId: v.id("users"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    is_active: v.boolean(),
  }).index("by_user", ["userId"]),
  password_reset_tokens: defineTable({
    userId: v.id("users"),
    token_hash: v.string(),
    expires_at: v.number(),
  })
    .index("by_token", ["token_hash"])
    .index("by_user", ["userId"]),
});
