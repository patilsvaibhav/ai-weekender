# POC 3 — web-push Inside a Convex Action

## Verdict: Use web-push with "use node" directive

### Does web-push work in a Convex Action?

**Not in the default runtime.** The `web-push` library depends on Node.js built-ins:
- `crypto` — used by `encryption-helper.js` (AES-128-GCM encryption) and `vapid-helper.js` (EC key ops, JWT signing)
- `https` — used by `web-push-lib.js` to make the actual HTTP request to the push service
- `http_ece` (transitive npm dep) — also uses Node `crypto`
- `jws` + `asn1.js` (transitive) — JWT signing and ASN.1 encoding for the PEM-formatted VAPID private key

The default Convex runtime is a V8 isolate with Web Crypto (`crypto.subtle`) and `fetch`, but no Node built-ins. Importing `web-push` in the default runtime would fail at module-load time.

### Solution: "use node" directive

Convex supports a second runtime — full Node.js 18+ — enabled by placing `"use node";` as the first statement in the file. The bundler detects this string and routes the file to the Node.js environment.

```typescript
// convex/reminders.ts
"use node";
import webpush from "web-push";
// ... everything works
```

### Constraint: "use node" files may only contain actions

Queries and mutations always run in V8, regardless of any directive. Putting a query or mutation in a `"use node"` file causes a bundler error. This required splitting the module:

| File | Runtime | Contents |
|---|---|---|
| `convex/reminders.ts` | Node.js (`"use node"`) | `send` internalAction |
| `convex/remindersHelpers.ts` | V8 (default) | `getTaskAndUser` internalQuery, `markSubscriptionInactive` + `markTaskComplete` internalMutations |

The action calls helpers via `ctx.runQuery()` and `ctx.runMutation()` across the runtime boundary — this is the intended Convex pattern for cross-runtime calls.

### No polyfills or manual Web Push implementation needed

All `web-push` transitive dependencies (`http_ece`, `jws`, `asn1.js`) are installed in `node_modules/` and work correctly in the Node.js runtime.

### Approach taken

- `reminders.ts`: `"use node"` + `webpush.setVapidDetails()` + `webpush.sendNotification()`
- No manual ECDH / AES / JWT implementation required

### VAPID key format

`web-push` requires keys as **URL-safe base64 without padding** (no `=`):

```bash
# Generate once — store output in Convex environment variables
npx web-push generate-vapid-keys
```

Environment variables required:
| Variable | Value |
|---|---|
| `VAPID_PUBLIC_KEY` | URL-safe base64, 65 bytes decoded (uncompressed P-256 point) |
| `VAPID_PRIVATE_KEY` | URL-safe base64, 32 bytes decoded |
| `VAPID_SUBJECT` | `mailto:your@email.com` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Same as `VAPID_PUBLIC_KEY` — exposed to Next.js frontend for `PushManager.subscribe()` |

The public key must be 65 bytes (uncompressed EC point: 0x04 prefix + 32-byte X + 32-byte Y). `web-push generate-vapid-keys` outputs this correctly.

### Gotchas

1. **Stale VAPID details:** `webpush.setVapidDetails()` mutates module-level state. In the Node.js runtime this is per-invocation (each action is a fresh Node.js context), so there is no cross-request bleed.

2. **410/404 subscription responses:** The push service returns 410 (Gone) when a subscription has been revoked. The `send` action catches this and calls `markSubscriptionInactive` to clean up, preventing repeated failed attempts.

3. **At-most-once delivery:** Convex scheduled actions do NOT auto-retry on failure (unlike scheduled mutations which retry exactly-once). A transient push failure means the reminder is missed. This is an acceptable trade-off for a personal tool — add retry logic in a future slice if needed.
