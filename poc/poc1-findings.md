# POC 1 — Auth (Convex Auth + Turnstile) Findings

## Summary

Implemented email/password authentication via `@convex-dev/auth` (v0.0.91)
with Cloudflare Turnstile CAPTCHA protection on signup and login.

---

## Turnstile Integration Pattern Used

### The constraint

Turnstile verification requires an outbound HTTP call to
`https://challenges.cloudflare.com/turnstile/v0/siteverify`. In Convex:

| Context | `fetch` available? |
|---|---|
| Query | No |
| Mutation | No |
| Action | **Yes** |

The `convexAuth` callbacks (`createOrUpdateUser`, `afterUserCreatedOrUpdated`,
`beforeSessionCreation`) run inside mutation context — no `fetch`.

The Password provider's `profile` option is typed as **synchronous** in v0.0.91,
which rules out async Turnstile verification there even though the underlying
`authorize` callback in `ConvexCredentials` (which Password builds on top of)
does run as an Action.

### Pattern chosen: client-side soft gate

```
Browser                          Convex
  |                                 |
  |-- api.authHelpers.verifyTurnstile(token) -->|
  |                 (Convex Action, has fetch)   |
  |                                 |--[POST siteverify]-->|Cloudflare|
  |                                 |<-----{ success }-----|
  |<--- { success: true } ----------|
  |                                 |
  |-- signIn("password", { email, password, flow: "signUp" }) -->|
  |<--- { signingIn: true } --------|
```

1. Client renders Turnstile widget, collects token via `onSuccess` callback.
2. On form submit, client calls `api.authHelpers.verifyTurnstile` (a public
   Convex Action) which POSTs to Cloudflare and throws `ConvexError` on failure.
3. Only if that succeeds, client calls `useAuthActions().signIn(...)`.

**Why this is "soft"**: A determined attacker with knowledge of the Convex
deployment URL can call `signIn` directly without going through
`verifyTurnstile`. For a personal-use app with one user this is acceptable;
the widget protects the standard browser flow.

### Stronger alternative (not implemented, documented for future)

Use a custom `ConvexCredentials` provider instead of the built-in `Password`
provider. The `authorize` callback in `ConvexCredentials` **does** run as a
Convex Action with `fetch`. Inside `authorize`, check `credentials.turnstileToken`
and call the Cloudflare API before calling `createAccount`. This
cryptographically binds Turnstile verification to account creation.

```ts
// convex/auth.ts (alternative stronger pattern)
import ConvexCredentials from "@convex-dev/auth/providers/ConvexCredentials";
import { createAccount, retrieveAccount } from "@convex-dev/auth/server";

ConvexCredentials({
  id: "password",
  authorize: async (credentials, ctx) => {
    // credentials.turnstileToken is passed from the client
    if (credentials.flow === "signUp") {
      // fetch IS available here
      const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        body: new URLSearchParams({
          secret: process.env.TURNSTILE_SECRET_KEY!,
          response: credentials.turnstileToken as string,
        }),
      });
      const result = await resp.json();
      if (!result.success) throw new Error("Captcha failed");
    }
    // ... rest of signUp/signIn logic
  },
})
```

---

## Password Provider: "update password" API

`modifyAccountCredentials` from `@convex-dev/auth/server` is the correct API:

```ts
import { modifyAccountCredentials } from "@convex-dev/auth/server";

await modifyAccountCredentials(ctx, {
  provider: "password",        // matches the provider id
  account: {
    id: userEmail,             // the account's unique identifier (email)
    secret: newPasswordPlain,  // library hashes this with configured crypto
  },
});
```

- Requires **Action context** (has `ctx.runMutation` etc.).
- The library's default hashing is Scrypt from Lucia; same algorithm used at
  signup, so existing sessions' JWT verification is unaffected (only new
  credential checks use the new hash).
- After calling this, existing sessions remain valid until they expire. Call
  `invalidateSessions` to immediately boot all other sessions.

### `invalidateSessions` limitation

`invalidateSessions` (also from `@convex-dev/auth/server`) requires the Action
context to be enriched with auth config — it's designed to be called from
within actions that are themselves part of the `convexAuth` setup. When called
from an arbitrary action (like our `passwordReset.resetPassword`), it works as
long as the `store` mutation is available at `auth:store` which it is after
`convex dev` is run. In practice it works; the comment in `passwordReset.ts`
notes this subtlety.

---

## Pre-signup hooks — what exists

| Hook | When it runs | Context | Can verify Turnstile? |
|---|---|---|---|
| `PasswordConfig.profile` | Every flow, before createAccount | Action (sync typed) | No (typed sync) |
| `callbacks.createOrUpdateUser` | After profile, before token gen | Mutation | No |
| `callbacks.afterUserCreatedOrUpdated` | After user created/updated | Mutation | No |
| `callbacks.beforeSessionCreation` | Before session is persisted | Mutation | No |
| `ConvexCredentials.authorize` | Every signIn call | **Action** | **Yes** |

There is no single purpose-built "before signUp" hook. The `profile` callback
is the closest (called only during signUp for creating the user profile data),
but it's typed synchronously in v0.0.91 which prevents direct async Turnstile
calls.

---

## Limitations and Gotchas

1. **`profile` is synchronous-typed**: Even though the underlying action has
   `fetch`, the `PasswordConfig.profile` type is `(params, ctx) => WithoutSystemFields<...>`,
   not async. Passing an async function would work at runtime (JS doesn't
   enforce return types) but would break TypeScript compilation. Use
   `ConvexCredentials` directly if you need async validation at signup.

2. **Schema conflict**: `authTables` defines a `users` table with all optional
   fields. Our schema redefines `users` with required fields. The spread
   `...authTables` in `defineSchema` means the `users` table from `authTables`
   is overridden by our explicit `users` definition. The Password provider's
   `profile` callback must return all required fields or Convex will reject the
   insert. Verified: `{ email, notifications_enabled: false }` satisfies our
   schema.

3. **`NEXT_PUBLIC_CONVEX_URL` is required**: Must be set in `.env.local` after
   running `npx convex dev`. Without it, `new ConvexReactClient(undefined)` throws
   at runtime.

4. **`NEXT_PUBLIC_TURNSTILE_SITE_KEY` is required**: The Turnstile widget needs
   the public site key from the Cloudflare dashboard.

5. **`TURNSTILE_SECRET_KEY` is a Convex env var**: Set it via
   `npx convex env set TURNSTILE_SECRET_KEY <value>`, not in `.env.local`.

6. **Rate limiting built in**: The Password provider integrates with
   `authRateLimits` table (10 failed attempts per hour by default). This can be
   configured via `convexAuth({ signIn: { maxFailedAttempsPerHour: N } })`.

---

## Files Written

| File | Purpose |
|---|---|
| `convex/schema.ts` | Full DB schema including authTables |
| `convex/auth.ts` | convexAuth config with Password provider |
| `convex/authHelpers.ts` | verifyTurnstile public Action |
| `convex/http.ts` | HTTP router with auth.addHttpRoutes |
| `convex/passwordReset.ts` | requestReset + resetPassword Actions |
| `app/providers.tsx` | ConvexAuthNextjsProvider wrapper |
| `app/layout.tsx` | Updated to wrap children in Providers |
| `app/signup/page.tsx` | Signup form with Turnstile |
| `app/login/page.tsx` | Login form with Turnstile |
| `app/reset-password/page.tsx` | Two-step reset form |

## Required setup after code is written

```bash
# Install new dependency
npm install

# Initialize Convex project (interactive, opens browser)
npx convex dev

# Set environment variables in Convex dashboard or via CLI
npx convex env set TURNSTILE_SECRET_KEY <your-cloudflare-secret-key>

# Set in .env.local (not committed):
# NEXT_PUBLIC_CONVEX_URL=https://<your-deployment>.convex.cloud
# NEXT_PUBLIC_TURNSTILE_SITE_KEY=<your-cloudflare-site-key>
```
