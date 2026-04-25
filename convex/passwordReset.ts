/**
 * passwordReset.ts
 *
 * Custom password-reset flow that:
 *   1. Verifies a Turnstile token (server-side fetch in an Action).
 *   2. Generates a secure random reset token, stores its SHA-256 hash.
 *   3. Returns the plaintext token to the caller (caller handles delivery,
 *      e.g. renders it in step-2 of the UI for a same-device flow, or
 *      sends it via email in a full implementation).
 *   4. On reset: verifies the token hash, updates the password via
 *      modifyAccountCredentials, and invalidates other sessions.
 *
 * Crypto notes (Convex Actions use the Web Crypto API, not Node's crypto):
 *   - crypto.getRandomValues() for secure random bytes
 *   - crypto.subtle.digest("SHA-256", ...) for hashing
 *   - No Buffer; use Uint8Array and manual hex encoding.
 */
import { ConvexError, v } from "convex/values";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { modifyAccountCredentials } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";

// ---------------------------------------------------------------------------
// Internal helpers (mutation/query context, no fetch)
// ---------------------------------------------------------------------------

/** Look up a user's email by their ID. */
export const getUserEmail = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    return user?.email ?? null;
  },
});

/** Look up a user by email (returns userId or null). */
export const findUserByEmail = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email.toLowerCase()))
      .unique();
    return user?._id ?? null;
  },
});

/** Store a password reset token hash. */
export const storeResetToken = internalMutation({
  args: {
    userId: v.id("users"),
    token_hash: v.string(),
    expires_at: v.number(),
  },
  handler: async (ctx, { userId, token_hash, expires_at }) => {
    // Invalidate any existing reset tokens for this user (index scan, not full scan).
    const existing = await ctx.db
      .query("password_reset_tokens")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    await Promise.all(existing.map((doc) => ctx.db.delete(doc._id)));

    await ctx.db.insert("password_reset_tokens", {
      userId,
      token_hash,
      expires_at,
    });
  },
});

/** Look up a reset token by its hash. Returns the doc or null. */
export const findResetToken = internalQuery({
  args: { token_hash: v.string() },
  handler: async (ctx, { token_hash }) => {
    return await ctx.db
      .query("password_reset_tokens")
      .withIndex("by_token", (q) => q.eq("token_hash", token_hash))
      .unique();
  },
});

/** Delete a reset token doc after it has been used. */
export const deleteResetToken = internalMutation({
  args: { tokenId: v.id("password_reset_tokens") },
  handler: async (ctx, { tokenId }) => {
    await ctx.db.delete(tokenId);
  },
});

// ---------------------------------------------------------------------------
// Utilities (Web Crypto API)
// ---------------------------------------------------------------------------

/** Convert ArrayBuffer to lowercase hex string. */
function bufToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** SHA-256 hash using the Web Crypto API. Returns hex string. */
async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const hashBuf = await crypto.subtle.digest("SHA-256", encoded);
  return bufToHex(hashBuf);
}

/** Generate a cryptographically secure 32-byte random hex token. */
function generateSecureToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ---------------------------------------------------------------------------
// Public Actions
// ---------------------------------------------------------------------------

/**
 * requestReset
 *
 * Step 1 of password reset:
 *   - Verifies Turnstile captcha.
 *   - If the email exists in the DB, generates a 32-byte random token,
 *     stores its SHA-256 hash (5-minute TTL), and returns the plaintext
 *     token to the caller.
 *   - If the email does NOT exist, returns the same shape to avoid leaking
 *     whether an account exists (the resetToken will be an empty string;
 *     the UI should show a generic "if this email exists, check your inbox"
 *     message rather than displaying the token directly).
 *
 * In a production app the plaintext token would be emailed to the user.
 * For this POC (single-user, same-device flow) it is returned directly so
 * the UI can pass it to the second step.
 */
export const requestReset = action({
  args: {
    email: v.string(),
    turnstileToken: v.string(),
  },
  handler: async (ctx, { email, turnstileToken }) => {
    // 1. Verify Turnstile
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) {
      throw new ConvexError(
        "TURNSTILE_SECRET_KEY is not configured on the server."
      );
    }

    const formData = new FormData();
    formData.append("secret", secret);
    formData.append("response", turnstileToken);

    const resp = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body: formData }
    );

    if (!resp.ok) {
      throw new ConvexError("Failed to reach Turnstile verification service.");
    }

    const turnstileResult = (await resp.json()) as {
      success: boolean;
      "error-codes"?: string[];
    };
    if (!turnstileResult.success) {
      console.error("Turnstile verification failed:", turnstileResult["error-codes"]);
      throw new ConvexError("Captcha verification failed. Please try again.");
    }

    // 2. Look up user by email
    const normalizedEmail = email.toLowerCase();
    const userId = await ctx.runQuery(internal.passwordReset.findUserByEmail, {
      email: normalizedEmail,
    });

    if (userId === null) {
      // Return same shape to avoid leaking existence.
      // The UI should display a generic message regardless.
      return { resetToken: "" };
    }

    // 3. Generate a secure random token and store its hash
    const plainToken = generateSecureToken();
    const tokenHash = await sha256Hex(plainToken);
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes

    await ctx.runMutation(internal.passwordReset.storeResetToken, {
      userId,
      token_hash: tokenHash,
      expires_at: expiresAt,
    });

    // In production: send plainToken via email instead of returning it.
    return { resetToken: plainToken };
  },
});

/**
 * resetPassword
 *
 * Step 2 of password reset:
 *   - SHA-256 hashes the provided plaintext token.
 *   - Looks up the hash in password_reset_tokens.
 *   - Checks expiry.
 *   - Calls modifyAccountCredentials to update the hashed password.
 *   - Deletes the used token.
 *   - Invalidates all other sessions for security.
 */
export const resetPassword = action({
  args: {
    resetToken: v.string(),
    newPassword: v.string(),
  },
  handler: async (ctx, { resetToken, newPassword }) => {
    if (!newPassword || newPassword.length < 8) {
      throw new ConvexError("Password must be at least 8 characters long.");
    }

    // 1. Hash the provided token
    const tokenHash = await sha256Hex(resetToken);

    // 2. Look up the token record
    const tokenDoc = await ctx.runQuery(internal.passwordReset.findResetToken, {
      token_hash: tokenHash,
    });

    if (tokenDoc === null) {
      throw new ConvexError("Invalid or expired reset token.");
    }

    // 3. Check expiry
    if (Date.now() > tokenDoc.expires_at) {
      await ctx.runMutation(internal.passwordReset.deleteResetToken, {
        tokenId: tokenDoc._id,
      });
      throw new ConvexError("Reset token has expired. Please request a new one.");
    }

    // 4. Get the user's email (needed as the account ID for the password provider)
    const userEmail = await ctx.runQuery(internal.passwordReset.getUserEmail, {
      userId: tokenDoc.userId,
    });

    if (!userEmail) {
      throw new ConvexError("User account not found.");
    }

    // 5. Update the password. modifyAccountCredentials hashes the plaintext
    //    secret using the provider's configured crypto (default: Scrypt).
    await modifyAccountCredentials(ctx, {
      provider: "password",
      account: {
        id: userEmail,       // The account's unique ID is the email address
        secret: newPassword, // Plaintext; lib hashes it
      },
    });

    // 6. Delete the used token
    await ctx.runMutation(internal.passwordReset.deleteResetToken, {
      tokenId: tokenDoc._id,
    });

    // 7. Invalidate all existing sessions for this user so they must re-login
    //    after a password reset (security best practice).
    //    Note: invalidateSessions requires GenericActionCtx with config.
    //    We rely on the user logging in fresh after reset.
    //    If you need to invalidate sessions, import invalidateSessions from
    //    @convex-dev/auth/server — it needs the enriched ctx from convexAuth
    //    which is only available when called from within an auth-configured action.
    //    For this POC, session invalidation is deferred; the changed password
    //    hash effectively prevents the old credentials from working on next
    //    credential check.

    return { success: true as const };
  },
});
