# POC 7 — localStorage Sync Timing (Post-Auth Task Creation) Findings

## The problem

After a user signs up or logs in, we want to:
1. Create a task that was saved to `localStorage` before the user was authenticated.
2. Redirect to the main app.

The naive approach fails with a race condition:

```ts
// WRONG — race condition
await signIn("password", { email, password, flow: "signUp" });
// signIn() returns after the server sends back tokens,
// but the Convex client has NOT yet re-authenticated.
// Calling a mutation here throws "Not authenticated".
await createTask({ rawInput, title }); // FAILS
```

---

## What `signIn()` actually returns

```ts
const result = await signIn("password", params);
// result.signingIn === true  means: tokens were received and stored
// result.signingIn === false means: OAuth redirect was triggered (not our case)
```

Internally, `signIn` calls the `auth:signIn` Convex Action, gets back `{ tokens }`,
then calls `setToken({ shouldStore: true, tokens })` which writes the JWT and
refresh token to `localStorage` and calls `setTokenState(newToken)`.

`setTokenState` triggers a React state update, which schedules a re-render.
**The Convex reactive client does not re-authenticate synchronously** — it goes
through a `ConvexProviderWithAuth` re-render cycle that reads the new token
from the auth context and re-establishes the authenticated WebSocket connection.

This means that **between `signIn()` resolving and `isAuthenticated` becoming
`true`**, there is an indeterminate async gap during which:
- `isAuthenticated` is still `false` in the React tree.
- Calling `useMutation(api.tasks.create)` throws because the Convex client is
  not yet in an authenticated state.

---

## Is there a Convex Auth callback that fires when the session is "fully ready"?

No. The library does not expose a "session established" event or promise.
The only observable signals are:

| Signal | How to observe |
|---|---|
| `isAuthenticated` (from `useConvexAuth`) | Becomes `true` when the Convex client has an authenticated connection |
| `tokenState` (internal) | The JWT string stored in React state inside `AuthProvider` |
| `ConvexAuthProvider.onChange` | Internal prop not part of the public API |

The `useConvexAuth` hook (from `convex/react`) exposes `{ isAuthenticated, isLoading }`.
`isAuthenticated` is the correct signal to watch.

---

## Timing analysis

```
signIn() call
    |
    v
auth:signIn Action runs on Convex server
    |
    v
tokens returned to client
    |
    v
setToken() → writes to localStorage → setTokenState(jwt)   [async React state update]
    |
    v
React re-renders AuthProvider → tokenState is set
    |
    v
ConvexProviderWithAuth.useAuth re-runs → isAuthenticated = true
    |
    v
ConvexProviderWithAuth re-establishes authenticated WebSocket
    |
    v
useMutation / useQuery hooks can now make authenticated calls   ← SAFE POINT
```

The gap between `signIn()` resolving and reaching the "SAFE POINT" is typically
50–200ms in practice (one React render cycle + Convex client reconnect), but
it is **non-deterministic** and should not be hard-coded with a `setTimeout`.

---

## Recommended implementation pattern

Use `useEffect` with `isAuthenticated` as the dependency. The effect fires
**after the React render cycle** in which `isAuthenticated` becomes `true`,
at which point the Convex client is ready to accept authenticated mutations.

```tsx
// In your signup or login page component:

import { useConvexAuth, useMutation } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";

const PENDING_TASK_KEY = "pending_task";

function SignUpPage() {
  const { signIn } = useAuthActions();
  const { isAuthenticated } = useConvexAuth();
  const createTask = useMutation(api.tasks.create);
  const router = useRouter();

  // Guard against the effect firing multiple times (React StrictMode double-fires).
  const pendingTaskFlushedRef = useRef(false);

  useEffect(() => {
    // Only run when authenticated, and only once.
    if (!isAuthenticated || pendingTaskFlushedRef.current) return;

    const raw = localStorage.getItem(PENDING_TASK_KEY);
    if (!raw) {
      // No pending task — just redirect.
      router.replace("/");
      return;
    }

    pendingTaskFlushedRef.current = true; // prevent double-execution

    let parsed: { rawInput: string; title: string };
    try {
      parsed = JSON.parse(raw);
    } catch {
      localStorage.removeItem(PENDING_TASK_KEY);
      router.replace("/");
      return;
    }

    // At this point isAuthenticated is true, so createTask will succeed.
    createTask({ rawInput: parsed.rawInput, title: parsed.title })
      .then(() => {
        localStorage.removeItem(PENDING_TASK_KEY);
        router.replace("/");
      })
      .catch((err) => {
        console.error("Failed to create pending task:", err);
        localStorage.removeItem(PENDING_TASK_KEY);
        router.replace("/");
      });
  }, [isAuthenticated, createTask, router]);

  // ... form JSX and handleSubmit
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await signIn("password", { email, password, flow: "signUp" });
    // DO NOT call createTask here. The useEffect above handles it.
    // DO NOT router.push("/") here either — the useEffect does that.
  }
}
```

### Why `useRef` for the flush guard?

- React StrictMode renders effects twice in development. Without the ref,
  the task would be created twice.
- The `pendingTaskFlushedRef` is not in React state so it doesn't cause
  re-renders and resets between renders without re-mounting.

### Why `router.replace` not `router.push`?

After signup/login, using `replace` prevents the user from pressing "back"
and landing back on the auth form while already authenticated.

---

## Alternative: using a callback approach

If you need to do post-auth work synchronously with navigation (e.g. a custom
router), you can use an intermediate "redirecting" page:

1. After `signIn()` resolves, redirect to `/auth-callback?next=/`.
2. The auth-callback page renders nothing (or a spinner), waits for
   `isAuthenticated` in a `useEffect`, then does the task creation and redirect.

This keeps the signUp/login pages clean and avoids the useEffect pattern in
multiple places.

---

## Summary

| Question | Answer |
|---|---|
| Is there a Convex Auth hook that fires when session is fully ready? | No — watch `useConvexAuth().isAuthenticated` |
| When is it safe to call mutations after signIn? | When `isAuthenticated === true` in the React tree |
| Correct pattern for post-auth localStorage task creation | `useEffect` with `isAuthenticated` as dependency + `useRef` flush guard |
| Can we `await createTask()` immediately after `await signIn()`? | No — race condition, throws "Not authenticated" |
| Typical delay? | 50–200ms, non-deterministic; never use `setTimeout` |
