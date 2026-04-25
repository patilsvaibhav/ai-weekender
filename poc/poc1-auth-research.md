# POC 1 — @convex-dev/auth API Research Notes

Researched from: `node_modules/@convex-dev/auth` (version 0.0.91)

---

## Package structure

```
@convex-dev/auth/
  dist/
    server/          ← convex backend code
    react/           ← browser React hooks
    nextjs/          ← Next.js-specific provider
    providers/       ← individual auth providers
```

---

## Server-side exports (`@convex-dev/auth/server`)

### `convexAuth(config)`

Configures the library. Returns five exports that must be re-exported from `convex/auth.ts`:

```ts
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [...],
  callbacks: { ... },
});
```

| export | type | purpose |
|---|---|---|
| `auth` | object | `.addHttpRoutes(http)` for JWKS/OAuth routes |
| `signIn` | RegisteredAction (public) | called by the client to sign in |
| `signOut` | RegisteredAction (public) | called by the client to sign out |
| `store` | RegisteredMutation (internal) | library-internal DB writes |
| `isAuthenticated` | RegisteredQuery (public) | utility query for SSR frameworks |

### `getAuthUserId(ctx)` → `GenericId<"users"> | null`

Works in query, mutation, and action ctx. The canonical way to get the current user.

### `createAccount(ctx, args)`

Used **inside a ConvexCredentials `authorize` callback** to create a new user+account pair.

```ts
const { account, user } = await createAccount(ctx, {
  provider: "password",
  account: { id: email, secret: password },
  profile: { email, notifications_enabled: false },
});
```

### `retrieveAccount(ctx, args)`

Used inside `authorize` to look up an existing account and verify credentials.

### `modifyAccountCredentials(ctx, args)`

**This is the password-update API.** Changes the hashed secret for an existing account.

```ts
await modifyAccountCredentials(ctx, {
  provider: "password",
  account: { id: email, secret: newPassword }, // newPassword is plaintext; lib hashes it
});
```

Called from an Action context. The `crypto` option on the Password provider determines the hashing algorithm (default: Scrypt from Lucia).

### `invalidateSessions(ctx, { userId, except? })`

Terminates all sessions for a user. Called after password reset to boot other sessions.

### `authTables`

Spread into `defineSchema()`. Provides:
- `users` (optional fields: name, email, phone, image, emailVerificationTime, etc.)
- `authSessions`
- `authAccounts` (stores the hashed `secret`, provider, providerAccountId)
- `authRefreshTokens`
- `authVerificationCodes`
- `authVerifiers`
- `authRateLimits`

The `users` table in `authTables` has all optional fields. Our custom schema **adds required fields** (`notifications_enabled`, etc.) by merging; the Password provider's `profile` callback must return all required fields.

---

## Password provider (`@convex-dev/auth/providers/Password`)

```ts
import Password from "@convex-dev/auth/providers/Password";
```

Uses `ConvexCredentials` internally. Supports these flows via `params.flow`:

| flow | description |
|---|---|
| `"signUp"` | Create new account (requires `email`, `password`) |
| `"signIn"` | Sign in (requires `email`, `password`) |
| `"reset"` | Request password reset via email OTP (requires configured `reset` email provider) |
| `"reset-verification"` | Verify OTP code and change password (requires `reset` provider + `newPassword`) |
| `"email-verification"` | Verify email OTP during sign-in (requires `verify` provider) |

### `PasswordConfig` options

| option | type | purpose |
|---|---|---|
| `id` | string | Override provider ID (default `"password"`) |
| `profile(params, ctx)` | function | Customize/validate sign-up data; must return `{ email, ...userFields }` |
| `validatePasswordRequirements(password)` | function | Custom password validation; throw to reject |
| `crypto` | `{ hashSecret, verifySecret }` | Custom password hashing (default: Scrypt) |
| `reset` | EmailConfig | Email provider for password reset OTP |
| `verify` | EmailConfig | Email provider for email verification |

### `profile` callback — the only pre-signup hook

There is no dedicated "before signUp" hook separate from `profile`. The `profile` function is called for **every** flow (signUp, signIn, reset, reset-verification, email-verification). To intercept signup specifically, check `params.flow === "signUp"` inside `profile`.

The `profile` function receives the raw `params` and `ctx`, so it can do async DB reads (via `ctx.runQuery`). However, **it cannot call Turnstile here** because it runs inside a ConvexCredentials mutation context, not an HTTP action context — no `fetch` is available.

### `callbacks` on `convexAuth`

- `createOrUpdateUser(ctx, args)` — runs in a Mutation context; no fetch available.
- `afterUserCreatedOrUpdated(ctx, args)` — same limitation.
- `beforeSessionCreation(ctx, args)` — same.

**Conclusion: Turnstile cannot be verified inside any Convex Auth callback** because all callbacks run in Convex mutation/query context which has no outbound `fetch`.

---

## Client-side (`@convex-dev/auth/react`)

### `ConvexAuthProvider`

Replaces `ConvexProvider`. Wraps `ConvexProviderWithAuth`. Props:
- `client: ConvexReactClient` — required
- `storage?: TokenStorage` — defaults to `localStorage`
- `storageNamespace?: string` — defaults to deployment URL
- `replaceURL?: (url: string) => void` — for router integration
- `shouldHandleCode?: boolean | (() => boolean)`

### `useAuthActions()` → `{ signIn, signOut }`

```ts
const { signIn } = useAuthActions();

// signUp
await signIn("password", { email, password, flow: "signUp" });

// signIn
await signIn("password", { email, password, flow: "signIn" });
```

`signIn` returns `{ signingIn: boolean, redirect?: URL }`.

### `ConvexAuthNextjsProvider` (`@convex-dev/auth/nextjs`)

Next.js-specific version. Uses `ConvexProviderWithAuth` internally. Simpler props: just `client` + `children`. Recommended for Next.js apps.

---

## Turnstile integration — chosen pattern

Since Convex Auth callbacks have no outbound `fetch`, Turnstile verification **must happen before** calling `signIn`. The pattern is:

1. Client renders the Turnstile widget and collects a token on form submit.
2. Client calls a **Convex Action** (`verifyTurnstileAndSignUp`) that:
   a. Calls the Cloudflare Turnstile API to verify the token (Actions have fetch).
   b. If valid, calls the Convex Auth `signIn` action internally via `ctx.runAction`.
3. On success, the client calls `useAuthActions().signIn(...)` with an extra custom param that signals "already verified". OR (simpler): the action returns a success flag and the client calls `signIn` independently.

**Simplest working pattern** (chosen for this POC):
- Collect Turnstile token on the client.
- Call a lightweight Convex Action that only verifies the Turnstile token, returns `{ ok: true }`.
- If ok, proceed with `useAuthActions().signIn("password", { email, password, flow: "signUp" })`.
- The Turnstile check is a gate, not cryptographically bound to the signUp action. This is acceptable for a personal-use app (a determined attacker can bypass by calling signIn directly), but the Turnstile widget provides effective bot protection in the browser flow.

For stronger binding, the alternative is a custom `ConvexCredentials` provider that reads a turnstile token from params and verifies it via `fetch` inside the `authorize` action callback (which *does* run as a Convex Action and *does* have `fetch`).

**Actually confirmed**: The `authorize` callback in `ConvexCredentials` runs as a Convex **Action** (not mutation), so `fetch` IS available there. The Password provider's `profile` callback also runs in action context. So we CAN verify Turnstile inside a custom `Password` `profile` callback by checking `params.turnstileToken` when `params.flow === "signUp"`.

---

## `modifyAccountCredentials` for password reset

Our custom password reset flow uses this function from an Action:

```ts
import { modifyAccountCredentials } from "@convex-dev/auth/server";
import { action } from "./_generated/server";

export const resetPassword = action({
  args: { resetToken: v.string(), newPassword: v.string() },
  handler: async (ctx, { resetToken, newPassword }) => {
    // 1. Verify token hash in password_reset_tokens table (via ctx.runQuery)
    // 2. Look up user email (via ctx.runQuery)
    // 3. Call modifyAccountCredentials to update the hashed secret
    await modifyAccountCredentials(ctx, {
      provider: "password",
      account: { id: userEmail, secret: newPassword },
    });
    // 4. Delete the reset token doc (via ctx.runMutation)
    // 5. Invalidate other sessions
  },
});
```

Note: `modifyAccountCredentials` takes the plaintext new password as `secret`; the library hashes it using the provider's configured `crypto` (default Scrypt).

---

## Key limitations found

1. **No pre-signup hook at the HTTP level** — all callbacks are in mutation/action context. Use the `profile` option on Password provider (runs in Action ctx, has `fetch`) to verify Turnstile.
2. **No session-ready callback on the client** — `signIn()` returns `{ signingIn: boolean }` but `signingIn: true` only means tokens were received, not that the Convex reactive queries have re-subscribed with the new auth. See poc7-findings.md for the race condition analysis.
3. **Password provider `profile` is called for all flows** — guard with `params.flow` check.
4. **`modifyAccountCredentials` requires Action context** — cannot call from a mutation directly.
