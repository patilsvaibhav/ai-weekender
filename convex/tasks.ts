/**
 * convex/tasks.ts
 *
 * Task queries, mutations, and actions for the personal to-do assistant.
 *
 * NOTE: This file references `internal.reminders.send` from convex/reminders.ts.
 * That file will be written by another agent. Until it exists, the scheduler
 * calls below are typed-safe stubs — they reference the internal API path that
 * reminders.ts must export as an internalAction named `send`.
 *
 * Import reminder from: import { internal } from "./_generated/api";
 * Expected signature in reminders.ts:
 *   export const send = internalAction({
 *     args: { taskId: v.id("tasks"), userId: v.id("users") },
 *     handler: async (ctx, { taskId, userId }) => { ... }
 *   });
 */

import { v } from "convex/values";
import { action, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { getAuthUserId } from "@convex-dev/auth/server";
import OpenAI from "openai";

// ---------------------------------------------------------------------------
// parseNaturalLanguage — Action (calls OpenAI, may not access DB directly)
// ---------------------------------------------------------------------------

export const parseNaturalLanguage = action({
  args: {
    rawText: v.string(),
    timezone: v.string(),
    currentDatetime: v.string(),
  },
  handler: async (_ctx, { rawText, timezone, currentDatetime }) => {
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      console.error("OPENAI_API_KEY is not set");
      return {
        task: rawText,
        due_datetime: null,
        reminder_datetime: null,
        parseError: true,
      };
    }

    const client = new OpenAI({ apiKey });

    const systemPrompt = `You are a task parser. Extract structured data from the user's input.
Current datetime: ${currentDatetime}
User timezone: ${timezone}

Return ONLY valid JSON with no markdown:
{
  "task": "cleaned task title string",
  "due_datetime": "ISO 8601 datetime string or null",
  "reminder_datetime": "ISO 8601 datetime string or null"
}

Rules:
- Parse relative dates ("tomorrow", "next Tuesday", "end of day") relative to the current datetime and timezone
- If no due date is mentioned, due_datetime is null
- If no reminder is mentioned, reminder_datetime is null
- Clean up the task title — remove date/time references from the title itself
- Return only the JSON object, no other text`;

    try {
      const completion = await client.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: rawText },
        ],
        response_format: { type: "json_object" },
        temperature: 0,
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        throw new Error("Empty response from OpenAI");
      }

      const parsed = JSON.parse(content) as {
        task?: string;
        due_datetime?: string | null;
        reminder_datetime?: string | null;
      };

      return {
        // Use || (not ??) so that an empty string returned by the model also
        // falls back to rawText. ?? only catches null/undefined.
        task: parsed.task || rawText,
        due_datetime: parsed.due_datetime ?? null,
        reminder_datetime: parsed.reminder_datetime ?? null,
      };
    } catch (err) {
      console.error("parseNaturalLanguage error:", err);
      return {
        task: rawText,
        due_datetime: null,
        reminder_datetime: null,
        parseError: true,
      };
    }
  },
});

// ---------------------------------------------------------------------------
// create — Mutation
// ---------------------------------------------------------------------------

export const create = mutation({
  args: {
    rawInput: v.string(),
    title: v.string(),
    due_datetime: v.optional(v.number()),
    reminder_datetime: v.optional(v.number()),
  },
  handler: async (ctx, { rawInput, title, due_datetime, reminder_datetime }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const user = await ctx.db.get(userId);
    if (!user) throw new Error("User not found");

    // Generate a per-task completion token for the service worker "Mark Complete" button.
    // Included in push notification payloads so the service worker can call
    // POST /api/complete-task without a Convex session. (POC 5 / Slice C)
    const completionTokenBytes = new Uint8Array(20);
    crypto.getRandomValues(completionTokenBytes);
    const completion_token = Array.from(completionTokenBytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    // Insert the task first (without reminder_job_id)
    const taskId = await ctx.db.insert("tasks", {
      userId: user._id,
      rawInput,
      title,
      due_datetime,
      reminder_datetime,
      is_complete: false,
      completion_token,
    });

    // Schedule reminder if applicable
    if (reminder_datetime !== undefined && user.notifications_enabled) {
      const jobId = await ctx.scheduler.runAt(
        reminder_datetime,
        internal.reminders.send,
        { taskId, userId: user._id },
      );
      await ctx.db.patch(taskId, { reminder_job_id: jobId });
    }

    return taskId;
  },
});

// ---------------------------------------------------------------------------
// list — Query (reactive)
// ---------------------------------------------------------------------------

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    // Split into incomplete and complete
    const incomplete = tasks
      .filter((t) => !t.is_complete)
      .sort((a, b) => {
        // nulls last: tasks with due dates sort before those without
        if (a.due_datetime == null && b.due_datetime == null) return 0;
        if (a.due_datetime == null) return 1;
        if (b.due_datetime == null) return -1;
        return a.due_datetime - b.due_datetime;
      });

    const complete = tasks
      .filter((t) => t.is_complete)
      .sort((a, b) => {
        // Most recently completed first
        const aAt = a.completed_at ?? 0;
        const bAt = b.completed_at ?? 0;
        return bAt - aAt;
      });

    return [...incomplete, ...complete];
  },
});

// ---------------------------------------------------------------------------
// update — Mutation
// ---------------------------------------------------------------------------

export const update = mutation({
  args: {
    id: v.id("tasks"),
    title: v.optional(v.string()),
    due_datetime: v.optional(v.number()),
    clear_due: v.optional(v.boolean()),
    // Pass a number to set/change the reminder, or pass `true` to clear it.
    // Omitting the field entirely means "leave reminder unchanged".
    reminder_datetime: v.optional(v.number()),
    clear_reminder: v.optional(v.boolean()),
  },
  handler: async (ctx, { id, title, due_datetime, clear_due, reminder_datetime, clear_reminder }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const task = await ctx.db.get(id);
    if (!task) throw new Error("Task not found");
    if (task.userId !== userId) throw new Error("Unauthorized");

    const user = await ctx.db.get(userId);
    if (!user) throw new Error("User not found");

    const updates: Partial<{
      title: string;
      due_datetime: number | undefined;
      reminder_datetime: number | undefined;
      reminder_job_id: typeof task.reminder_job_id;
    }> = {};

    if (title !== undefined) updates.title = title;
    if (clear_due) {
      updates.due_datetime = undefined;
    } else if (due_datetime !== undefined) {
      updates.due_datetime = due_datetime;
    }

    // ── Reminder clearing ────────────────────────────────────────────────────
    // `clear_reminder: true` cancels any existing job and wipes both fields.
    if (clear_reminder) {
      if (task.reminder_job_id) {
        try {
          await ctx.scheduler.cancel(task.reminder_job_id);
        } catch {
          // Job may have already fired; safe to ignore
        }
      }
      updates.reminder_datetime = undefined;
      updates.reminder_job_id = undefined;
    }
    // ── Reminder set / reschedule ────────────────────────────────────────────
    // Only schedule when the value actually changed and the user has opted in.
    else if (
      reminder_datetime !== undefined &&
      reminder_datetime !== task.reminder_datetime
    ) {
      // Cancel old job if one exists
      if (task.reminder_job_id) {
        try {
          await ctx.scheduler.cancel(task.reminder_job_id);
        } catch {
          // Job may have already fired; ignore cancellation errors
        }
      }

      updates.reminder_datetime = reminder_datetime;

      // Only schedule a new job when notifications are enabled (mirrors create)
      if (user.notifications_enabled) {
        const newJobId = await ctx.scheduler.runAt(
          reminder_datetime,
          internal.reminders.send,
          { taskId: id, userId: user._id },
        );
        updates.reminder_job_id = newJobId;
      }
    }

    await ctx.db.patch(id, updates);
  },
});

// ---------------------------------------------------------------------------
// toggleComplete — Mutation
// ---------------------------------------------------------------------------

export const toggleComplete = mutation({
  args: { id: v.id("tasks") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const task = await ctx.db.get(id);
    if (!task) throw new Error("Task not found");
    if (task.userId !== userId) throw new Error("Unauthorized");

    const nowCompleting = !task.is_complete;

    if (nowCompleting && task.reminder_job_id) {
      try {
        await ctx.scheduler.cancel(task.reminder_job_id);
      } catch {
        // Already fired; safe to ignore
      }
    }

    await ctx.db.patch(id, {
      is_complete: nowCompleting,
      completed_at: nowCompleting ? Date.now() : undefined,
      reminder_job_id: nowCompleting ? undefined : task.reminder_job_id,
    });
  },
});

// ---------------------------------------------------------------------------
// deleteTask — Mutation
// ---------------------------------------------------------------------------

export const deleteTask = mutation({
  args: { id: v.id("tasks") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const task = await ctx.db.get(id);
    if (!task) throw new Error("Task not found");
    if (task.userId !== userId) throw new Error("Unauthorized");

    // Cancel scheduled reminder if one exists
    if (task.reminder_job_id) {
      try {
        await ctx.scheduler.cancel(task.reminder_job_id);
      } catch {
        // Already fired or cancelled; safe to ignore
      }
    }

    await ctx.db.delete(id);
  },
});
