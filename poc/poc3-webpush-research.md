# POC 3 — web-push Compatibility Research

## Question
Can the `web-push` npm library run inside a Convex Action, or does it require special handling?

## Findings

### What web-push imports

Traced through all source files in `node_modules/web-push/src/`:

| File | Node.js built-ins used |
|---|---|
| `web-push-lib.js` | `url` (Node built-in), `https` (Node built-in) |
| `encryption-helper.js` | `crypto` (Node built-in), `http_ece` (npm, also uses `crypto`) |
| `vapid-helper.js` | `crypto` (Node built-in), `asn1.js` (npm), `jws` (npm), `url` (Node built-in) |

**Summary:** `web-push` depends on Node.js built-ins `crypto`, `https`, and `url`. It uses `https.request()` directly to send push notifications — this is full Node.js networking, not the Web Fetch API.

### Convex Action Runtimes

Convex Actions support **two runtimes**:

1. **Default (V8 isolate):** A restricted JavaScript environment. Has Web APIs like `fetch` and `crypto.subtle`, but does NOT have Node.js built-ins (`https`, `crypto` module, `Buffer` as global, etc.).

2. **Node.js runtime:** Full Node.js environment, enabled by adding `"use node"` as the first line of the action file. Supports all Node.js APIs, npm packages that use them, and the full `Buffer` global.

Evidence found in `node_modules/convex/src/bundler/index.ts`:
```
"It looks like you are using Node APIs from a file without the "use node" directive.
Split out actions using Node.js APIs like this into a new file only containing actions that uses "use node"
so these actions will run in a Node.js environment."
```

### Verdict

**`web-push` is NOT compatible with the default Convex V8 runtime.** It requires Node.js built-ins (`crypto`, `https`) that are not available in the V8 isolate.

**Solution:** Add `"use node";` as the first line of `convex/reminders.ts`. This opts that file into the Node.js runtime, making all Node.js APIs and npm packages that use them (including `web-push`, `http_ece`, `jws`, `asn1.js`) fully available.

This is the official Convex pattern — no polyfills or manual Web Push implementation needed.

### Dependencies confirmed installed

All transitive dependencies of `web-push` are present in `node_modules/`:
- `http_ece` — AES-128-GCM encrypted content encoding
- `jws` — JWT signing for VAPID
- `asn1.js` — ASN.1 encoding for EC private key PEM export

## Conclusion

Use `web-push` as-is, in a file that begins with `"use node";`. No manual implementation of the Web Push protocol is needed.

## VAPID Key Format Note

`web-push` requires keys as **URL-safe base64 (no padding `=`)** strings.

Generate once via:
```bash
npx web-push generate-vapid-keys
```

This outputs `publicKey` and `privateKey` — store both as Convex environment variables:
- `VAPID_PUBLIC_KEY` — URL-safe base64 string (65 bytes decoded, uncompressed EC point)
- `VAPID_PRIVATE_KEY` — URL-safe base64 string (32 bytes decoded)
- `VAPID_SUBJECT` — `mailto:user@example.com` (identifies server to push services)

The public key is also used on the frontend for `PushManager.subscribe()` — expose it as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
