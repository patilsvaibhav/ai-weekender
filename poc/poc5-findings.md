# POC 5 — Service Worker "Mark Complete" via Convex HTTP Action

## Auth Strategy: Per-Task Completion Token

### The problem

The service worker runs in a browser-managed context with no persistent state. It cannot:
- Hold a Convex session token (no `useAuth()` hook)
- Use `localStorage` or `sessionStorage` (SW runs in a separate origin-scoped context)
- Call the Convex React client
- Store credentials between push events

The only data the service worker has access to at notification-click time is what was included in the **push notification payload**.

### Solution: Per-task completion token

Each task is assigned a randomly generated 40-character hex token at creation time:

```typescript
// In tasks.create mutation (convex/tasks.ts):
const tokenBytes = new Uint8Array(20);
crypto.getRandomValues(tokenBytes);          // uses Web Crypto (V8 runtime)
const completion_token = Array.from(tokenBytes)
  .map((b) => b.toString(16).padStart(2, "0"))
  .join("");
// → stored as tasks.completion_token in schema
```

This token is:
1. Stored on the task document (`completion_token` field, `v.optional(v.string())`)
2. Included in the push notification payload sent by `reminders.send`
3. Extracted by the service worker when the user taps "Mark Complete"
4. Sent to `POST /api/complete-task` along with the `taskId`
5. Verified server-side in `remindersHelpers.markTaskComplete` before writing to DB

### Schema addition

Added to `convex/schema.ts` tasks table:
```typescript
completion_token: v.optional(v.string()),
```
It is `optional` for backward compatibility — existing tasks without a token cannot be completed from a notification (they'd receive a new token if edited or re-created).

### Token generation

- Length: 20 random bytes → 40 hex chars → 160 bits of entropy
- Method: `crypto.getRandomValues(Uint8Array)` — Web Crypto API, available in the Convex V8 mutation runtime
- No expiry: the token is valid for the lifetime of the task

### HTTP Action: POST /api/complete-task

Located in `convex/http.ts`, registered on the Convex HTTP router.

**Request:**
```json
POST /api/complete-task
Content-Type: application/json

{ "taskId": "<Convex document ID>", "token": "<40-char hex>" }
```

**Response (success):**
```json
HTTP 200
{ "success": true }
```

**Response (failure):**
```json
HTTP 400
{ "error": "Invalid token" }
```

The action delegates to `internal.remindersHelpers.markTaskComplete`, which:
1. Fetches the task by ID
2. Compares the provided token against `task.completion_token` (timing-safe comparison is not strictly needed here — tokens are long enough that timing attacks are impractical, and this is a personal tool)
3. If valid: cancels any pending reminder job, marks task complete
4. If task already complete: returns success (idempotent)

### CORS Setup

The service worker's `fetch("/api/complete-task", ...)` goes to the **same origin** as the app (Convex HTTP actions are served under the Convex deployment URL, but the SW calls a relative path — so Next.js rewrites or the same Convex deployment URL applies).

In practice, service worker fetch requests have `origin: null` in some browsers (Firefox), which can trigger CORS preflight. The HTTP action sets permissive CORS headers:

```
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: POST, OPTIONS
Access-Control-Allow-Headers: Content-Type
```

And handles the OPTIONS preflight method. This is acceptable because the token is the real authentication mechanism — CORS is just for browser plumbing.

## Security Analysis

### Is a per-task token sufficient for a personal tool?

**Yes, with the following understanding:**

| Threat | Assessment |
|---|---|
| Attacker brute-forces the token | 160-bit token space → 2^160 combinations. Rate limiting at the Convex layer prevents enumeration. Effectively impossible. |
| Attacker intercepts the push payload | Push payloads are encrypted end-to-end with the p256dh key pair held only by the browser. An intercepted payload cannot be decrypted without the browser's private key. |
| Attacker with physical device access | Can see notifications and tap "Mark Complete" — same as any person with physical access. Acceptable for personal use. |
| Token replay after task completion | `markTaskComplete` is idempotent — marking an already-complete task is a no-op. No harm. |
| Token leaked via JS bundle | Token is generated server-side and only appears in the encrypted push payload — never in client JS. |

### Known limitations

1. **No token expiry:** If a notification is somehow replayed months later with the original token, it would still work. Acceptable for personal use; add expiry if needed.

2. **No user identity check:** The HTTP action verifies the token but does not verify which user is making the request. In a multi-user app this would need strengthening. For a personal assistant with a single user, this is fine.

3. **Non-HTTPS localhost testing:** Push notifications require HTTPS or localhost. The token verification will work on localhost; the push subscription itself requires a valid VAPID setup.

## Flow Summary

```
Reminder fires (scheduler)
  → reminders.send (Node action)
    → fetches task, user, subscription
    → builds payload: { title, body, data: { taskId, token } }
    → webpush.sendNotification(subscription, payload)
      → browser decrypts payload
        → service worker push event fires
          → showNotification({ ..., data: { taskId, token }, actions: ['complete', 'view'] })
            → user taps "Mark Complete"
              → notificationclick handler
                → fetch POST /api/complete-task { taskId, token }
                  → Convex HTTP action
                    → runMutation(markTaskComplete, { taskId, token })
                      → verify token, mark is_complete: true
```
