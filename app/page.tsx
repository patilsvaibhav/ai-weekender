"use client";

import { useConvexAuth, useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useRouter } from "next/navigation";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import NotificationToggle from "./NotificationToggle";
import { AnimatePresence, motion } from "framer-motion";
import NewTaskCard from "./NewTaskCard";

const PENDING_TASK_KEY = "pending_task";

// Convex setAuth() is async (WebSocket re-auth) — there's a brief window after
// isAuthenticated becomes true where mutations still fail. Retry once after
// 800 ms to cover that window.
async function withAuthRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof Error && err.message.includes("Not authenticated")) {
      await new Promise((r) => setTimeout(r, 800));
      return fn();
    }
    throw err;
  }
}

export default function Home() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { signOut } = useAuthActions();
  const router = useRouter();

  const [taskText, setTaskText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [newTaskId, setNewTaskId] = useState<Id<"tasks"> | null>(null);

  const isAdmin = useQuery(api.admin.isAdmin);

  const parseNL = useAction(api.tasks.parseNaturalLanguage);
  const createTask = useMutation(api.tasks.create);

  // Register service worker for push notifications (safe to call repeatedly)
  useEffect(() => {
    if (!isAuthenticated || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(console.error);
  }, [isAuthenticated]);

  // If the signup page's createTask failed (kept task in localStorage),
  // flush it here once auth is settled.
  const pendingFlushedRef = useRef(false);
  useEffect(() => {
    if (isLoading || !isAuthenticated) return;
    if (pendingFlushedRef.current) return;
    const raw = localStorage.getItem(PENDING_TASK_KEY);
    if (!raw) return;
    pendingFlushedRef.current = true;
    let parsed: { rawInput: string; title: string } | null = null;
    try { parsed = JSON.parse(raw) as { rawInput: string; title: string }; } catch { localStorage.removeItem(PENDING_TASK_KEY); return; }
    withAuthRetry(() => createTask({ rawInput: parsed!.rawInput, title: parsed!.title }))
      .then((taskId) => { localStorage.removeItem(PENDING_TASK_KEY); setNewTaskId(taskId); })
      .catch(() => localStorage.removeItem(PENDING_TASK_KEY));
  }, [isLoading, isAuthenticated, createTask]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = taskText.trim();
    if (!raw) return;

    if (!isAuthenticated) {
      localStorage.setItem(PENDING_TASK_KEY, JSON.stringify({ rawInput: raw, title: raw }));
      router.push("/signup");
      return;
    }

    setSubmitting(true);
    setTaskError(null);
    try {
      const parsed = await parseNL({
        rawText: raw,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        currentDatetime: new Date().toISOString(),
      });
      const taskId = await withAuthRetry(() =>
        createTask({
          rawInput: raw,
          title: parsed.task,
          due_datetime: parsed.due_datetime
            ? new Date(parsed.due_datetime).getTime()
            : undefined,
          reminder_datetime: parsed.reminder_datetime
            ? new Date(parsed.reminder_datetime).getTime()
            : undefined,
        })
      );
      setNewTaskId(taskId);
      setTaskText("");
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : "Failed to add task.");
    } finally {
      setSubmitting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <span className="text-sm" style={{ color: "#919191" }}>Loading…</span>
      </div>
    );
  }

  const nav = (
    <nav
      className="flex items-center justify-between px-6 py-4"
      style={{ borderBottom: "1px solid #e8e8e8" }}
    >
      <span
        className="text-sm font-bold uppercase"
        style={{ letterSpacing: "0.12em", color: "#111111" }}
      >
        TodoAI
      </span>
      <div className="flex items-center gap-5 text-sm">
        {isAuthenticated ? (
          <>
            {isAdmin && (
              <a
                href="/admin"
                className="transition-colors hover:text-black"
                style={{ color: "#666666" }}
              >
                Admin
              </a>
            )}
            <button
              onClick={() => void signOut()}
              className="transition-colors"
              style={{ color: "#666666" }}
            >
              Sign out
            </button>
          </>
        ) : (
          <>
            <a href="/login" style={{ color: "#666666" }} className="transition-colors hover:text-black">
              Sign in
            </a>
            <a
              href="/signup"
              className="font-semibold transition-colors"
              style={{ color: "#00bbff" }}
            >
              Create account
            </a>
          </>
        )}
      </div>
    </nav>
  );

  const taskInputForm = (placeholder: string, showMicroCopy: boolean) => (
    <form onSubmit={handleSubmit}>
      <div className="flex gap-2">
        <input
          type="text"
          value={taskText}
          onChange={(e) => setTaskText(e.target.value)}
          placeholder={placeholder}
          className="flex-1 rounded px-4 py-3 outline-none transition-colors"
          style={{
            border: "1px solid #e0e0e0",
            fontSize: "15px",
            color: "#1a1a1a",
          }}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#00bbff")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "#e0e0e0")}
        />
        <button
          type="submit"
          disabled={submitting || !taskText.trim()}
          className="rounded px-5 py-3 font-semibold uppercase text-white transition-colors disabled:opacity-40"
          style={{
            backgroundColor: "#111111",
            fontSize: "12px",
            letterSpacing: "0.05em",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#2b3d51")}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#111111")}
        >
          {submitting ? "Adding…" : "Add task"}
        </button>
      </div>
      {taskError && (
        <p className="mt-2 text-sm" style={{ color: "#d1322d" }}>{taskError}</p>
      )}
      {showMicroCopy && (
        <p className="mt-3 text-center text-xs" style={{ color: "#919191" }}>
          You&rsquo;ll be asked to create a free account to save your task.
        </p>
      )}
    </form>
  );

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-white">
        {nav}

        {/* Hero */}
        <section className="mx-auto max-w-xl px-6 pt-20 pb-16 text-center">
          <h1
            className="mb-4 font-semibold text-gray-900"
            style={{ fontSize: "2.75rem", letterSpacing: "-0.04em", lineHeight: 1.08 }}
          >
            Your to-do list,<br />in plain English.
          </h1>
          <p className="mb-10 text-base" style={{ color: "#666666", lineHeight: 1.6 }}>
            Type a task the way you&rsquo;d say it out loud.<br />
            AI parses the date, time, and reminder automatically.
          </p>
          {taskInputForm("e.g. Call dentist tomorrow at 3pm, remind me at 2pm", true)}
        </section>

        {/* AI Parse Demo */}
        <section style={{ backgroundColor: "#fafafa", borderTop: "1px solid #e8e8e8", borderBottom: "1px solid #e8e8e8" }}>
          <div className="mx-auto max-w-2xl px-6 py-14">
            <p
              className="mb-6 text-center font-semibold uppercase"
              style={{ fontSize: "11px", letterSpacing: "0.12em", color: "#919191" }}
            >
              You type one line. We handle the rest.
            </p>
            <div
              className="overflow-hidden rounded-xl"
              style={{ border: "1px solid #e8e8e8", backgroundColor: "white" }}
            >
              <div className="grid sm:grid-cols-2">
                {/* Left: what user typed */}
                <div className="px-8 py-8" style={{ borderBottom: "1px solid #e8e8e8" }}>
                  <p
                    className="mb-4 font-semibold uppercase"
                    style={{ fontSize: "10px", letterSpacing: "0.1em", color: "#919191" }}
                  >
                    You type
                  </p>
                  <p
                    className="italic"
                    style={{ fontSize: "15px", color: "#444444", lineHeight: 1.5 }}
                  >
                    &ldquo;Call dentist tomorrow at 3pm, remind me an hour before&rdquo;
                  </p>
                </div>
                {/* Right: what TodoAI creates */}
                <div
                  className="px-8 py-8 sm:border-l"
                  style={{ borderBottom: "1px solid #e8e8e8", borderColor: "#e8e8e8" }}
                >
                  <p
                    className="mb-4 font-semibold uppercase"
                    style={{ fontSize: "10px", letterSpacing: "0.1em", color: "#919191" }}
                  >
                    TodoAI creates
                  </p>
                  <div className="space-y-2">
                    <div className="flex items-baseline gap-2">
                      <span style={{ fontSize: "11px", color: "#919191", minWidth: "60px" }}>Task</span>
                      <span style={{ fontSize: "14px", fontWeight: 600, color: "#111111" }}>Call dentist</span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span style={{ fontSize: "11px", color: "#919191", minWidth: "60px" }}>Due</span>
                      <span style={{ fontSize: "14px", color: "#444444" }}>Tomorrow, 3:00 PM</span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span style={{ fontSize: "11px", color: "#919191", minWidth: "60px" }}>Reminder</span>
                      <span style={{ fontSize: "14px", color: "#444444" }}>Tomorrow, 2:00 PM</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature chips */}
        <section className="mx-auto max-w-2xl px-6 py-14">
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              {
                icon: (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                ),
                label: "Browser push notifications. No app download.",
              },
              {
                icon: (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                ),
                label: "Your tasks, your account. No sharing.",
              },
              {
                icon: (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                ),
                label: "Free. No subscription, no trial, no credit card.",
              },
            ].map(({ icon, label }) => (
              <div
                key={label}
                className="rounded-xl px-6 py-5"
                style={{ border: "1px solid #e8e8e8" }}
              >
                <div style={{ color: "#00bbff", marginBottom: "10px" }}>{icon}</div>
                <p style={{ fontSize: "13px", color: "#444444", lineHeight: 1.55 }}>{label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Footer nudge */}
        <section style={{ borderTop: "1px solid #e8e8e8" }}>
          <div className="mx-auto max-w-xl px-6 py-16 text-center">
            <h2
              className="mb-2 font-semibold"
              style={{ fontSize: "1.4rem", letterSpacing: "-0.02em", color: "#111111" }}
            >
              Ready to clear your head?
            </h2>
            <p className="mb-8 text-sm" style={{ color: "#919191" }}>
              Start typing. No setup required.
            </p>
            {taskInputForm("Add your first task…", true)}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {nav}
      <main className="mx-auto max-w-xl px-6 py-16">
        {/* Dashboard heading + notification toggle */}
        <div className="mb-6 flex items-center justify-between">
          <h2
            className="font-semibold uppercase"
            style={{ fontSize: "10px", letterSpacing: "0.11em", color: "#919191" }}
          >
            Your Tasks
          </h2>
          <NotificationToggle />
        </div>

        {/* Task input */}
        <div className="mb-8">
          {taskInputForm("Add a task…", false)}
        </div>

        <TaskList
          newTaskId={newTaskId}
          onNewTaskConfirmed={() => setNewTaskId(null)}
        />
      </main>
    </div>
  );
}

function TaskList({
  newTaskId,
  onNewTaskConfirmed,
}: {
  newTaskId: Id<"tasks"> | null;
  onNewTaskConfirmed: () => void;
}) {
  const tasks = useQuery(api.tasks.list);
  const toggleComplete = useMutation(api.tasks.toggleComplete);
  const deleteTask = useMutation(api.tasks.deleteTask);

  if (tasks === undefined) {
    return <p className="text-sm" style={{ color: "#919191" }}>Loading tasks…</p>;
  }

  if (tasks.length === 0 && !newTaskId) {
    return (
      <p className="py-8 text-center text-sm" style={{ color: "#919191" }}>
        No tasks yet. Add one above.
      </p>
    );
  }

  const incomplete = tasks.filter((t) => !t.is_complete);
  const complete = tasks.filter((t) => t.is_complete);

  // Find the newly created task to show as a card at the top
  const newTask = newTaskId
    ? incomplete.find((t) => t._id === newTaskId) ?? complete.find((t) => t._id === newTaskId)
    : null;
  const otherIncomplete = incomplete.filter((t) => t._id !== newTaskId);

  return (
    <div>
      <AnimatePresence mode="popLayout">
        {newTask && (
          <NewTaskCard
            key={newTask._id}
            task={newTask}
            onConfirm={onNewTaskConfirmed}
            onDelete={() => {
              void deleteTask({ id: newTask._id });
              onNewTaskConfirmed();
            }}
          />
        )}
      </AnimatePresence>

      {otherIncomplete.length > 0 && (
        <ul style={{ borderTop: "1px solid #e8e8e8" }}>
          <AnimatePresence mode="popLayout">
            {otherIncomplete.map((task) => (
              <motion.li
                key={task._id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.18 }}
              >
                <TaskRow
                  task={task}
                  onToggle={() => void toggleComplete({ id: task._id })}
                  onDelete={() => void deleteTask({ id: task._id })}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}

      {complete.length > 0 && (
        <div className="mt-8">
          <p
            className="mb-3 font-semibold uppercase"
            style={{ fontSize: "10px", letterSpacing: "0.11em", color: "#919191" }}
          >
            Completed
          </p>
          <ul style={{ borderTop: "1px solid #e8e8e8" }}>
            <AnimatePresence mode="popLayout">
              {complete.map((task) => (
                <motion.li
                  key={task._id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.18 }}
                >
                  <TaskRow
                    task={task}
                    onToggle={() => void toggleComplete({ id: task._id })}
                    onDelete={() => void deleteTask({ id: task._id })}
                  />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </div>
      )}
    </div>
  );
}

function TaskRow({
  task,
  onToggle,
  onDelete,
}: {
  task: {
    _id: Id<"tasks">;
    title: string;
    due_datetime?: number;
    reminder_datetime?: number;
    is_complete: boolean;
  };
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className="flex items-start gap-3 py-3"
      style={{ borderBottom: "1px solid #e8e8e8" }}
    >
      {/* Checkbox */}
      <motion.button
        whileTap={{ scale: 0.85 }}
        onClick={onToggle}
        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border transition-colors"
        style={{
          borderColor: task.is_complete ? "#00bbff" : "#e0e0e0",
          backgroundColor: task.is_complete ? "#00bbff" : "transparent",
        }}
        aria-label={task.is_complete ? "Mark incomplete" : "Mark complete"}
      >
        {task.is_complete && (
          <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
            <path d="M1 3.5L4 6.5L9 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </motion.button>

      {/* Title + meta */}
      <div className="flex-1 min-w-0">
        <p
          className="text-sm leading-snug"
          style={{
            fontWeight: 500,
            color: task.is_complete ? "#919191" : "#1a1a1a",
            textDecoration: task.is_complete ? "line-through" : "none",
          }}
        >
          {task.title}
        </p>
        {task.due_datetime && (
          <p className="mt-0.5 text-xs" style={{ color: "#919191" }}>
            Due {new Date(task.due_datetime).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </p>
        )}
        {task.reminder_datetime && (
          <p className="mt-0.5 text-xs" style={{ color: "#919191" }}>
            ⏰ Reminder {new Date(task.reminder_datetime).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </p>
        )}
      </div>

      {/* Delete */}
      <button
        onClick={onDelete}
        className="ml-2 shrink-0 text-xs transition-colors hover:text-red-500"
        style={{ color: "#c8c8c8" }}
        aria-label="Delete task"
      >
        ✕
      </button>
    </div>
  );
}
