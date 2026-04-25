# Personal Assistant — Scoping Document

## Project Overview

A minimalistic personal to-do assistant. Users can add tasks, organize their list, and receive reminders for due tasks. Designed to be clean and frictionless — the first job is done before signup is even required.

---

## Overall Architecture

- **Frontend:** Next.js (App Router) on Vercel — Fluid Compute, Node.js 24 LTS
- **Backend:** Convex — document DB, server functions (queries, mutations, actions), built-in scheduler
- **Auth:** Convex Auth (Password provider) — handles signup, login, session management
- **Captcha:** Cloudflare Turnstile on all signup/login forms and on the guest "Add a Task" submit
- **Config:** `vercel.ts` (replaces `vercel.json`)

---

## Section 1: Signup and Login Flow

### Design principle
The user can complete their first job (adding a task) before being asked to sign up. Reduce friction at the entry point — earn the signup after delivering immediate value.

### Guest task entry flow

| Step | What happens |
|---|---|
| Land on page | Single CTA shown: **"Add a task"** |
| Fill in task + submit | Cloudflare Turnstile runs silently in the background (invisible mode) |
| Captcha passes | Task is written to `localStorage` |
| Captcha fails / suspicious score | Visible challenge fallback is shown before proceeding |
| Post-task screen | Signup / login prompt appears with copy like: *"Save your task and get reminders — create a free account"* |
| After successful auth | Client reads `localStorage`, calls `tasks.create` Convex mutation, clears `localStorage` |
| Returning logged-in users | "Add a task" bypasses captcha entirely, calls Convex mutation directly |

### Captcha approach
- **Provider:** Cloudflare Turnstile (free, privacy-friendly, no Google dependency)
- **Mode:** Invisible by default — zero friction for real users
- **Fallback:** Visible challenge if Turnstile score is suspicious
- **Scope:** Guest users only on the task form; all users on signup/login forms

### Pre-signup task persistence
- **Method:** `localStorage` (Option A)
- **Rationale:** User is highly motivated at this point (just entered a task); same-session signup completion rate expected to be high. No server-side guest sessions or cleanup jobs needed.
- **Risk accepted:** Task is lost if user clears browser storage or uses incognito and closes the tab before signing up. Acceptable trade-off for simplicity at this stage.

---

## Section 2: User Dashboard

### Design principle
Utility-first. The page exists to make three things effortless: adding a task, seeing tasks, and completing tasks. Everything else is deprioritized.

### Layout

```
┌─────────────────────────────────────────┐
│  [App Logo]              [User menu]    │
├─────────────────────────────────────────┤
│                                         │
│  ┌─────────────────────────────────┐   │
│  │ What do you need to do?         │   │
│  └─────────────────────────────────┘   │
│                          [Add Task →]   │
│                                         │
│  YOUR TASKS                             │
│  ─────────────────────────────────────  │
│  ☐  Send quote to Customer A   10pm ↑  │
│  ☐  Call dentist               Tomorrow │
│  ☐  Review PR                  Overdue  │
│                                         │
│  ▾ Completed (4)                        │
│  ─────────────────────────────────────  │
│  ☑  Buy groceries                       │
└─────────────────────────────────────────┘
```

### Natural language task input

User types a plain-English task description (e.g. *"Send quote to Customer A by tomorrow 10pm, remind me by 5pm"*). The backend parses this via OpenAI and returns structured data.

**Flow:**
```
User types → calls tasks.parseNaturalLanguage Convex Action
              (raw text + timezone + current datetime)
           → Action calls OpenAI API (GPT-4o-mini)
           → Returns { task, due_datetime, reminder_datetime }
           → Inline confirmation card appears below text box
           → 5-second auto-submit timer starts
           → User can edit within 5 seconds, or let it auto-submit
           → On confirm/timeout → calls tasks.create Convex mutation
           → Task animates into the active list (useQuery updates reactively)
```

### Confirmation card

Appears inline below the text box — not a modal. Shows parsed task details with a 5-second countdown progress bar. Auto-submits with a smooth animation if no user action.

```
┌──────────────────────────────────────────┐
│ ✓  Send quote to Customer A              │
│    Due: Apr 26, 10:00 PM                 │
│    Reminder: Apr 26, 5:00 PM             │
│    ████████████░░░  Saving in 3s...      │
│                                          │
│    [Save Now]   [Edit]   [Cancel]        │
└──────────────────────────────────────────┘
```

- **Save Now** — submits immediately
- **Edit** — pauses timer, opens inline date/time pickers to correct parsed values
- **Cancel** — dismisses card and returns text to the input box

### OpenAI prompt design

- **Model:** GPT-4o-mini (low latency, low cost)
- **Inputs sent:** raw user text, current ISO datetime, user's IANA timezone
- **Expected output (JSON only):**
  ```json
  {
    "task": "cleaned-up task title string",
    "due_datetime": "ISO 8601 or null",
    "reminder_datetime": "ISO 8601 or null"
  }
  ```
- **Due date / reminder:** Both optional. Either can be null — no enforcement required.
- **Timezone:** Auto-detected from browser (`Intl.DateTimeFormat().resolvedOptions().timeZone`) at page load. Sent with every parse request. Not stored at signup.
- **Parse failure fallback:** If OpenAI call fails, add task with null datetimes and show a subtle inline message: *"Couldn't parse dates — add them manually."*

### Task list

**Sorting:** Overdue first → due soonest → no due date → completed (collapsed)

**Visual states:**

| State | Treatment |
|---|---|
| Overdue | Red due date badge, slightly elevated emphasis |
| Due today | Amber/orange badge |
| Due future | Muted grey date |
| No due date | No badge, lowest visual weight |
| Complete | Strikethrough, muted, collapsed under toggle |

**Completing a task:** Checkbox click → strikethrough animation → row slides into the completed section. Immediate, no confirmation.

**Inline editing:** Clicking any task row opens it in an editable inline state — task title, due date, and reminder time all editable in place. Saves on blur or Enter.

**Completed section:** Collapsed by default (`▾ Completed (4)`). Expands inline. Muted styling, no due date badges.

### Task data model
Defined in full in the Convex schema (Section 5). Key fields:
- `userId` — owner
- `rawInput` — original text the user typed
- `title` — parsed/edited task title
- `due_datetime` — optional Unix ms
- `reminder_datetime` — optional Unix ms
- `reminder_job_id` — Convex scheduled function ID, used to cancel on edit/complete/delete
- `is_complete`, `completed_at`
- `_creationTime` — auto-added by Convex

---

## Section 3: Reminders

### How it works
Browser push notifications via the Web Push API + Service Worker. Notifications fire even when the app tab is closed, as long as the browser is open.

### Enable / Disable
- Small toggle switch on the dashboard (subtle, not prominent)
- Toggling ON for the first time triggers the browser's native permission prompt — only at that moment, never on page load
- Toggling OFF keeps the push subscription stored in the DB, just sets `notifications_enabled = false` — re-enabling is instant, no re-prompt
- If the user has blocked notifications in browser settings: toggle stays off, inline message shown: *"Notifications are blocked — enable them in your browser settings"*
- If push delivery fails (user revoked permission in browser): backend marks subscription inactive, toggle reflects this on next visit

### Scheduling
- Uses Convex `ctx.scheduler.runAt()` — schedules an exact per-task reminder at creation time
- No polling. When a task is created with a `reminder_datetime`, a Convex scheduled action fires at that exact moment
- If the task is edited (new `reminder_datetime`): old scheduled job is cancelled, new one is scheduled
- If the task is completed or deleted before the reminder fires: scheduled job is cancelled
- Sends push via `web-push` library (VAPID protocol) inside a Convex Action
- No `reminder_sent` flag needed — if the scheduled job runs it sent, if cancelled it didn't

### Notification format
```
[App Icon]  Personal Assistant
Don't forget: Send quote to Customer A
[Mark Complete]   [View Task]
```
- Body is templated: *"Don't forget: {task title}"* — no AI generation
- "Mark Complete" — service worker calls a Convex HTTP Action endpoint (`/api/complete-task`) which doesn't require the Convex React client, allowing it to work from the service worker context
- "View Task" opens/focuses the app tab

### Scope boundaries
- Global toggle only — no per-task reminder disable
- No snooze functionality
- Known limitation: does not work in Safari on iOS unless app is added to home screen (iOS 16.4+)

### Stack
| Layer | Choice |
|---|---|
| Frontend | `navigator.serviceWorker` + `PushManager` + `Notifications API` |
| Push library | `web-push` (runs inside Convex Action) |
| VAPID keys | Generated once, stored as Convex env vars |
| Scheduler | Convex `ctx.scheduler.runAt()` — exact per-task scheduling |

---

## Section 4: Design

See `DESIGN.md` for the full design system.

**Summary** (derived from live kuvera.in DOM inspection):
- Aesthetic: White-first, high typographic contrast, utility-focused — directly mirrors Kuvera by CRED
- Accent: Single vivid cyan `#00bbff` — used exclusively for CTAs, links, active states, toggles
- Primary button: Black `#111111` with white uppercase text
- Typography: `Adelphe` serif for H1 display, `Poppins` for all UI. Labels: 10px, weight 800, uppercase, `#919191`
- Radius: Almost exclusively `4px` — professional, never rounded or playful
- Surfaces separated by `1px #e8e8e8` border, not shadow
- Animations: Under 300ms for interactions, linear 5s for countdown bar
- All screens, components, and states fully specified in DESIGN.md

---

## Section 5: APIs and Authentication

### Authentication model — Convex Auth
Authentication is handled entirely by **Convex Auth** (Password provider). This replaces the custom static token, bcrypt, AES, and middleware we originally scoped.

- Signup and login handled via Convex Auth built-in functions
- Sessions managed by Convex Auth internally (JWT, auto-refreshed transparently)
- No token management in `localStorage` — Convex client handles auth state
- All Convex queries and mutations enforce auth via `ctx.auth` — unauthenticated calls are rejected at the function level
- Password hashing handled internally by Convex Auth

### Password reset flow (no email — captcha only)
```
Step 1: User enters email + completes Turnstile captcha
  → Convex Action: verify Turnstile token with Cloudflare API
  → Check email exists in Convex DB
  → If yes: generate short-lived reset token (5-minute expiry), store in Convex
  → Return { reset_token } to client (held in memory only, not persisted in browser)
  → Show new password form

Step 2: User submits new password
  → Convex Mutation: verify reset_token (exists + not expired)
  → Update password via Convex Auth
  → Delete reset_token document
  → Return success → user logs in normally

Security note: The captcha gate prevents automated abuse. The 5-minute token
prevents the reset form from being submitted without completing Step 1.
Known trade-off: anyone who knows the user's email can initiate a reset
(gated only by captcha). Acceptable for a personal tool.
```

### Convex function surface

All backend logic lives in Convex functions — no Express routes.

| Type | Function | Auth | Description |
|---|---|---|---|
| Built-in | `auth.signUp` | No | Convex Auth signup |
| Built-in | `auth.signIn` | No | Convex Auth login |
| Action | `passwordReset.requestReset` | No | Verify captcha + email, return short-lived token |
| Mutation | `passwordReset.resetPassword` | No | Verify token, update password |
| Action | `tasks.parseNaturalLanguage` | Yes | Call OpenAI, return structured JSON |
| Mutation | `tasks.create` | Yes | Save task, schedule reminder |
| Query | `tasks.list` | Yes | Reactive task list (real-time) |
| Mutation | `tasks.update` | Yes | Edit task, reschedule reminder if changed |
| Mutation | `tasks.toggleComplete` | Yes | Mark complete/incomplete, cancel reminder |
| Mutation | `tasks.delete` | Yes | Delete task, cancel reminder |
| Mutation | `push.subscribe` | Yes | Save push subscription |
| Mutation | `push.unsubscribe` | Yes | Remove push subscription |
| Mutation | `users.toggleNotifications` | Yes | Toggle `notifications_enabled` |
| Query | `users.me` | Yes | Fetch current user profile |
| Query | `admin.stats` | Admin | Aggregate stats |
| Query | `admin.users` | Admin | All users with task counts |
| Query | `admin.userTasks` | Admin | Tasks for a specific user |

### Convex DB schema

```typescript
// convex/schema.ts
export default defineSchema({
  users: defineTable({
    email:                 v.string(),
    notifications_enabled: v.boolean(),
    role:                  v.optional(v.literal("admin")),
  }).index("by_email", ["email"]),

  tasks: defineTable({
    userId:           v.id("users"),
    rawInput:         v.string(),
    title:            v.string(),
    due_datetime:     v.optional(v.number()),   // Unix ms
    reminder_datetime: v.optional(v.number()),  // Unix ms
    reminder_job_id:  v.optional(v.id("_scheduled_functions")),
    is_complete:      v.boolean(),
    completed_at:     v.optional(v.number()),
  }).index("by_user", ["userId"]),

  push_subscriptions: defineTable({
    userId:    v.id("users"),
    endpoint:  v.string(),
    p256dh:    v.string(),
    auth:      v.string(),
    is_active: v.boolean(),
  }).index("by_user", ["userId"]),

  password_reset_tokens: defineTable({
    userId:     v.id("users"),
    token_hash: v.string(),
    expires_at: v.number(),   // Unix ms
  }).index("by_token", ["token_hash"]),
});
```

### Rate limiting
Convex enforces rate limits at the function level:
- `passwordReset.requestReset`: 5 calls / IP / 15 min
- `tasks.parseNaturalLanguage`: 30 calls / user / hour
- All other mutations: 100 calls / user / min

---

## Section 6: Admin Page

### Access
- Route: `/admin` on the same domain as the app
- Admin is a regular Convex Auth user with `role: "admin"` — all admin Convex functions gate on this role, regular users are rejected
- Nav bar shows an "Admin" link only when the logged-in user has `role === "admin"`
- Same design system as the main app (Kuvera-inspired, Poppins, same colour palette)

### Admin authentication
- Admin is a regular user in Convex Auth with `role: "admin"` set on their user document
- Logs in via the same Convex Auth login flow — no separate login page or JWT
- Admin-only Convex functions (`admin.stats`, `admin.users`, `admin.userTasks`) check `ctx.auth` and verify `role === "admin"` — reject with error if not
- Admin user is created once via a Convex seed script run before launch
- Rate limited hard: **3 login attempts / IP / 15 min**
- No separate env vars needed for admin credentials — managed entirely through Convex

### Admin Convex functions

| Type | Function | Description |
|---|---|---|
| Query | `admin.stats` | Aggregate stats (role-gated) |
| Query | `admin.users` | All users with task counts (role-gated) |
| Query | `admin.userTasks` | Tasks for a specific user (role-gated) |

### Admin UI — Stats bar
Displayed at the top of the admin dashboard:

| Total Users | Users (7d) | Users (30d) | Total Tasks | Active | Completed |
|---|---|---|---|---|---|
| 42 | 3 | 11 | 318 | 201 | 117 |

### Admin UI — Users table
Full list (no pagination for now). Columns:

| Email | Signed Up | Tasks | Active | Completed |
|---|---|---|---|---|

Clicking a user row navigates to their task list.

### Admin UI — Tasks view (per user)
Columns:

| Task | Due | Reminder | Status | Created |
|---|---|---|---|---|

### Scope boundaries
- Read-only — no user management, no task editing, no delete actions
- No pagination — simple full list

---

## Section 7: Tech Stack

### Frontend — Next.js on Vercel
- **Framework:** Next.js (App Router)
- **Hosting:** Vercel, Fluid Compute, Node.js 24 LTS
- **Config:** `vercel.ts` (typed, replaces `vercel.json`)
- **Real-time data:** Convex React client (`useQuery` hooks — reactive, no polling needed)

### Backend — Convex
- **Database:** Convex document DB (schema defined in TypeScript)
- **Server functions:** Convex queries, mutations, and actions
- **Auth:** Convex Auth with Password provider
- **Scheduler:** `ctx.scheduler.runAt()` for exact-time reminders
- **External calls:** OpenAI, Cloudflare Turnstile, web-push — all run inside Convex Actions

### Project structure
```
/
├── app/                          # Next.js App Router
│   ├── layout.tsx
│   ├── page.tsx                  # Landing page
│   ├── login/page.tsx
│   ├── signup/page.tsx
│   ├── reset-password/page.tsx
│   ├── dashboard/page.tsx
│   └── admin/page.tsx
├── convex/                       # Convex backend
│   ├── schema.ts                 # DB schema
│   ├── auth.ts                   # Convex Auth config
│   ├── tasks.ts                  # Task queries, mutations, actions
│   ├── reminders.ts              # Scheduled push sender
│   ├── push.ts                   # Push subscription CRUD
│   ├── passwordReset.ts          # Captcha-gated reset flow
│   └── admin.ts                  # Admin-only queries (role-gated)
├── components/                   # Shared React components
├── public/
│   └── sw.js                     # Service worker (push notifications)
└── vercel.ts                     # Vercel project config
```

### Packages
| Package | Purpose |
|---|---|
| `next` | Framework, App Router |
| `convex` | DB + server functions client |
| `@convex-dev/auth` | Auth (signup, login, password reset) |
| `openai` | Task NLP parsing (Convex Action) |
| `web-push` | Push notification delivery (Convex Action) |
| `@vercel/config` | `vercel.ts` typed config |

---

## POC — Assumptions to Verify Before Full Build

Per process: don't skip the POC just because the plan seems obvious. These are the real unknowns that could break the design if wrong.

### POC 1 — Convex Auth + Turnstile on signup

**Risk:** Convex Auth's built-in `signUp` doesn't natively verify Turnstile. We need to confirm the correct pattern: either a custom Action wrapper that verifies captcha then calls the auth mutation, or a pre-signup hook if Convex Auth supports it.

**Verify:** Build a minimal signup form. Confirm Turnstile token can be verified in a Convex Action before user creation completes. Confirm the session is established correctly after.

---

### POC 2 — OpenAI NLP parsing quality and latency

**Risk:** GPT-4o-mini may misparse relative dates ("tomorrow", "end of week"), timezone-aware times, or ambiguous inputs. Latency must stay under ~2 seconds for the 5-second confirmation card UX to feel comfortable.

**Verify:** Run 15 sample inputs (mix of clear, ambiguous, and edge-case phrasings) through the Convex Action. Measure p50/p95 latency. Log failures.

---

### POC 3 — web-push inside a Convex Action

**Risk:** `web-push` is a Node.js library. Convex Actions run in a V8 isolate, not full Node.js.

**CONFIRMED:** `web-push` is incompatible with the default Convex V8 runtime. It imports Node built-ins (`crypto`, `https`) that are not available in V8 isolates.

**Solution:** Add `"use node";` as the first line of `convex/reminders.ts`. This routes the file to Convex's full Node.js runtime. **Architectural consequence:** a `"use node"` file may only export actions — not queries or mutations. This required splitting into two files: `convex/reminders.ts` (Node, internalAction only) and `convex/remindersHelpers.ts` (V8, queries + mutations called by the action via `ctx.runQuery`/`ctx.runMutation`).

---

### POC 4 — Convex scheduler.runAt() precision and cancellation

**Risk:** Scheduled function firing time may have drift. Cancellation of a scheduled job when task is edited/deleted needs to be confirmed as reliable and atomic.

**Verify:** Schedule a job 2 minutes in the future. Edit the task — confirm old job is cancelled and new job is scheduled at updated time. Delete the task — confirm job is cancelled and does not fire.

---

### POC 5 — Service worker "Mark Complete" via Convex HTTP Action

**Risk:** The service worker has no Convex React client. It must call a plain HTTP endpoint. Convex HTTP Actions support this, but auth (proving which user is marking complete) needs a strategy — the task ID alone is not enough. Options: include a short-lived token in the push payload, or accept unauthenticated completion by task ID (acceptable for personal tool).

**Verify:** Send a push notification with a task ID in the payload. Service worker calls the Convex HTTP Action. Confirm task is marked complete in DB.

---

### POC 6 — Convex Auth password reset (update password without token email)

**Risk:** Convex Auth's Password provider may not expose a direct "update password by user ID" method outside of its normal flow.

**CONFIRMED:** The correct API is `modifyAccountCredentials(ctx, { provider, account: { id: email, secret: newPassword } })` from `@convex-dev/auth/server`. It takes the plaintext new password (hashes it with Scrypt internally) and requires Action context. Our `passwordReset.ts` uses this correctly in a Convex Action. Note: session invalidation after reset is not automatic — existing sessions remain valid (acceptable for a personal tool; call `invalidateSessions` in production).

---

### POC 7 — localStorage sync timing after Convex Auth signup

**Risk:** After `auth.signUp` completes, there may be a brief window before the Convex session is fully established.

**CONFIRMED:** `isAuthenticated` does not flip synchronously after `signIn()` returns — one React render cycle + Convex client reconnect must complete first. Calling `tasks.create` immediately after `signIn()` in the same handler would fail.

**Solution:** A single consolidated `useEffect` on `!isLoading && isAuthenticated` handles the localStorage flush. All three paths (no task → redirect; invalid JSON in storage → clear + redirect; valid task → create then redirect) are in one effect to prevent race conditions from competing effects firing in the same render cycle. This pattern is implemented in both `signup/page.tsx` and `login/page.tsx`.

---

## Prerequisites

Everything needed from the project owner before the build can start.

### Required from you

| # | What | Why | Where to get it |
|---|---|---|---|
| 1 | **OpenAI API key** | Task NLP parsing via GPT-4o-mini | platform.openai.com |
| 2 | **Cloudflare Turnstile site key + secret key** | Captcha on all forms and guest task submit | dash.cloudflare.com → Turnstile |
| 3 | **App name** | Notification title, browser tab title | Your choice |
| 4 | **Vercel account** | Frontend hosting + deployment | vercel.com |
| 5 | **Convex account** | DB + backend functions | convex.dev |

### Generated by the build (stored as Convex env vars)

| # | What | Why |
|---|---|---|
| 1 | **VAPID public + private key pair** | Web push notification signing — generated once via `web-push generate-vapid-keys` |
| 2 | **VAPID_SUBJECT** | Set to `mailto:your@email.com` — identifies your server to the push service |

### One-time setup tasks (run before launch)

| # | Task | Why |
|---|---|---|
| 1 | Run Convex seed script with your chosen admin email + password | Creates the admin user with `role: "admin"` in Convex DB |
