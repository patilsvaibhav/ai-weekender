"use client";

import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";

interface Task {
  _id: Id<"tasks">;
  title: string;
  due_datetime?: number;
  reminder_datetime?: number;
  is_complete: boolean;
}

interface Props {
  task: Task;
  onConfirm: () => void;
  onDelete: () => void;
}

function tsToDatetimeLocal(ts: number): string {
  // Build a local-time string for the datetime-local input ("YYYY-MM-DDTHH:mm").
  // toISOString() gives UTC, which would show the wrong time for non-UTC users.
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function datetimeLocalToMs(str: string): number {
  // datetime-local strings have no timezone ("YYYY-MM-DDTHH:mm"). Parsing via
  // new Date(str) treats them as UTC per ECMAScript spec — wrong for non-UTC
  // users. Constructing with individual components always uses local time.
  const [datePart, timePart] = str.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute).getTime();
}

export default function NewTaskCard({ task, onConfirm, onDelete }: Props) {
  const updateTask = useMutation(api.tasks.update);

  const [isEditing, setIsEditing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDue, setEditDue] = useState(
    task.due_datetime ? tsToDatetimeLocal(task.due_datetime) : ""
  );
  const [editReminder, setEditReminder] = useState(
    task.reminder_datetime ? tsToDatetimeLocal(task.reminder_datetime) : ""
  );

  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [countdownKey, setCountdownKey] = useState(0);

  function startCountdown() {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(onConfirm, 5000);
  }

  function stopCountdown() {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }

  useEffect(() => {
    startCountdown();
    return () => stopCountdown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleEditClick() {
    setIsEditing(true);
    setSaveError(null);
    stopCountdown();
  }

  function handleCancelEdit() {
    setIsEditing(false);
    setEditTitle(task.title);
    setEditDue(task.due_datetime ? tsToDatetimeLocal(task.due_datetime) : "");
    setEditReminder(task.reminder_datetime ? tsToDatetimeLocal(task.reminder_datetime) : "");
    setCountdownKey((k) => k + 1);
    startCountdown();
  }

  async function handleSave() {
    setSaveError(null);
    const dueDateMs = editDue ? datetimeLocalToMs(editDue) : undefined;
    const reminderMs = editReminder ? datetimeLocalToMs(editReminder) : undefined;

    const clear_due = !dueDateMs && !!task.due_datetime ? true : undefined;
    const clear_reminder = !reminderMs && !!task.reminder_datetime ? true : undefined;

    try {
      await updateTask({
        id: task._id,
        title: editTitle,
        due_datetime: dueDateMs,
        clear_due,
        reminder_datetime: reminderMs,
        clear_reminder,
      });
      onConfirm();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save.");
    }
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.97 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      style={{
        border: "2px solid #00bbff",
        borderRadius: "8px",
        padding: "20px",
        marginBottom: "16px",
        backgroundColor: "white",
        overflow: "hidden",
      }}
    >
      {/* Countdown progress bar */}
      {!isEditing && (
        <>
          <style>{`
            @keyframes countdown {
              from { width: 100%; }
              to { width: 0%; }
            }
          `}</style>
          {/* key resets the CSS animation when countdown restarts after cancel-edit.
              State batch + re-render may cause a single-frame gap between the
              animation restart and the new JS timeout — imperceptible in practice. */}
          <div
            key={countdownKey}
            style={{
              width: "100%",
              height: "3px",
              backgroundColor: "#00bbff",
              marginBottom: "12px",
              borderRadius: "2px",
              animationName: "countdown",
              animationDuration: "5s",
              animationTimingFunction: "linear",
              animationFillMode: "forwards",
            }}
          />
        </>
      )}

      {/* Top row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "8px",
        }}
      >
        <span
          style={{
            fontSize: "10px",
            fontWeight: 600,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: "#919191",
          }}
        >
          New task
        </span>
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          {!isEditing ? (
            <>
              <button
                onClick={onConfirm}
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#00bbff",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                Confirm
              </button>
              <button
                onClick={handleEditClick}
                style={{
                  fontSize: "12px",
                  color: "#666666",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                Edit
              </button>
              <button
                onClick={onDelete}
                style={{
                  fontSize: "12px",
                  color: "#d1322d",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                Delete
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => void handleSave()}
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "white",
                  backgroundColor: "#111111",
                  border: "none",
                  borderRadius: "4px",
                  padding: "4px 10px",
                  cursor: "pointer",
                }}
              >
                Save
              </button>
              <button
                onClick={handleCancelEdit}
                style={{
                  fontSize: "12px",
                  color: "#444444",
                  backgroundColor: "white",
                  border: "1px solid #e8e8e8",
                  borderRadius: "4px",
                  padding: "4px 10px",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>

      {/* Task content / edit form */}
      {!isEditing ? (
        <div>
          <p
            style={{
              fontSize: "18px",
              fontWeight: 700,
              color: "#111111",
              marginBottom: "4px",
            }}
          >
            {task.title}
          </p>
          {task.due_datetime && (
            <p style={{ fontSize: "12px", color: "#919191", marginBottom: "2px" }}>
              Due{" "}
              {new Date(task.due_datetime).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </p>
          )}
          {task.reminder_datetime && (
            <p style={{ fontSize: "12px", color: "#919191" }}>
              Reminder{" "}
              {new Date(task.reminder_datetime).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </p>
          )}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "4px" }}>
          {saveError && (
            <p style={{ fontSize: "12px", color: "#d1322d" }}>{saveError}</p>
          )}
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            placeholder="Task title"
            style={{
              border: "1px solid #e8e8e8",
              borderRadius: "4px",
              padding: "6px 10px",
              fontSize: "14px",
              color: "#111111",
              outline: "none",
              width: "100%",
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = "#00bbff")}
            onBlur={(e) => (e.currentTarget.style.borderColor = "#e8e8e8")}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <label style={{ fontSize: "11px", color: "#919191" }}>Due date</label>
            <input
              type="datetime-local"
              value={editDue}
              onChange={(e) => setEditDue(e.target.value)}
              style={{
                border: "1px solid #e8e8e8",
                borderRadius: "4px",
                padding: "6px 10px",
                fontSize: "13px",
                color: "#111111",
                outline: "none",
              }}
              onFocus={(e) => (e.currentTarget.style.borderColor = "#00bbff")}
              onBlur={(e) => (e.currentTarget.style.borderColor = "#e8e8e8")}
            />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <label style={{ fontSize: "11px", color: "#919191" }}>Reminder</label>
            <input
              type="datetime-local"
              value={editReminder}
              onChange={(e) => setEditReminder(e.target.value)}
              style={{
                border: "1px solid #e8e8e8",
                borderRadius: "4px",
                padding: "6px 10px",
                fontSize: "13px",
                color: "#111111",
                outline: "none",
              }}
              onFocus={(e) => (e.currentTarget.style.borderColor = "#00bbff")}
              onBlur={(e) => (e.currentTarget.style.borderColor = "#e8e8e8")}
            />
          </div>
        </div>
      )}
    </motion.div>
  );
}
