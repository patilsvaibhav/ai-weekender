# POC 4 — Convex Scheduler: runAt() Precision and Cancellation

## ctx.scheduler.runAt() — Exact API

Source: `node_modules/convex/src/server/scheduler.ts`

```typescript
// Schedule at a specific Date or Unix timestamp (ms since epoch)
const jobId = await ctx.scheduler.runAt(
  timestamp: number | Date,       // Date or ms timestamp
  functionReference: FuncRef,     // internal.moduleName.functionName
  ...args: OptionalRestArgs<FuncRef>
): Promise<Id<"_scheduled_functions">>;

// Cancel by the job ID returned from runAt / runAfter
await ctx.scheduler.cancel(id: Id<"_scheduled_functions">): Promise<void>;
```

### Usage in this project

```typescript
// In tasks.create mutation:
const jobId = await ctx.scheduler.runAt(
  reminder_datetime,              // Unix ms (from the task form)
  internal.reminders.send,        // internalAction in reminders.ts
  { taskId, userId: user._id },   // args passed to send()
);
await ctx.db.patch(taskId, { reminder_job_id: jobId });

// In tasks.update, tasks.toggleComplete, tasks.delete:
await ctx.scheduler.cancel(task.reminder_job_id);
```

## Precision

- **Convex documentation states:** "The scheduled function will run at approximately the specified time."
- **Practical precision:** Convex runs scheduled functions within **seconds** of the target time — typically within 1–5 seconds under normal platform load.
- **Not sub-second.** The scheduler is not a real-time clock — it's a polling system internally.
- **Past timestamps:** If `reminder_datetime` is in the past when `runAt` is called, the function is scheduled to run "as soon as possible after the current mutation commits."
- **Range limit:** Timestamp must be within 5 years past to 5 years future. Beyond that range an error is thrown.

For a personal task reminder tool, within-seconds precision is more than adequate.

## Cancellation Semantics

From `scheduler.ts` docs:

| State | Cancel behaviour |
|---|---|
| Pending (not yet started) | Job is cancelled atomically — will not run |
| In progress (action already started) | Action continues running; any jobs it tries to schedule are cancelled |
| Already completed / failed | `cancel()` throws an error |

### Atomicity

**Within a mutation:** Yes, fully atomic. The mutation's entire effect (DB writes + scheduler operations) either commits together or rolls back together. So `ctx.db.patch(taskId, { reminder_job_id: newJobId })` and `ctx.scheduler.runAt(...)` are atomic — both happen or neither does.

**Cancellation in a mutation:** `ctx.scheduler.cancel(oldJobId)` inside a mutation is also atomic with that mutation. If the mutation rolls back (e.g. due to an optimistic concurrency conflict), the cancel is also rolled back — the old job will still fire.

**Edge case — cancel after action started:** If `cancel()` is called while an action is already executing, the action finishes. For reminders this means: if a task is completed in the same second the reminder fires, the push might still arrive. The `send` action handles this gracefully — it checks `task.is_complete` at the start and bails out if the task is already done.

### Pattern used for rescheduling

```typescript
// In tasks.update:
if (task.reminder_job_id) {
  try {
    await ctx.scheduler.cancel(task.reminder_job_id);
  } catch {
    // Job may have already fired — ignore cancellation errors
  }
}
const newJobId = await ctx.scheduler.runAt(newReminderTime, internal.reminders.send, { taskId });
await ctx.db.patch(taskId, { reminder_job_id: newJobId });
```

The `try/catch` on cancel is important — if the reminder already fired before the edit was saved, `cancel()` throws. We swallow this error and proceed to schedule the new reminder.

## Scheduled Functions Table

All scheduled jobs appear in Convex's `_scheduled_functions` system table. They can be inspected in the Convex dashboard under "Scheduled Functions". The `reminder_job_id` stored on the task document is an `Id<"_scheduled_functions">`.
