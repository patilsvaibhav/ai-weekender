/**
 * authHelpers.ts
 *
 * Server-side helper actions that gate the Convex Auth flows.
 *
 * verifyTurnstile — called by the client before signUp or signIn.
 *   Validates the Cloudflare Turnstile challenge token server-side.
 *   Returns { success: true } or throws a ConvexError so the client
 *   knows not to proceed with the sign-in/sign-up.
 */
import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";

export const verifyTurnstile = action({
  args: {
    token: v.string(),
  },
  handler: async (_ctx, { token }) => {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) {
      throw new ConvexError(
        "TURNSTILE_SECRET_KEY is not configured on the server."
      );
    }

    const formData = new FormData();
    formData.append("secret", secret);
    formData.append("response", token);

    const resp = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: formData,
      }
    );

    if (!resp.ok) {
      throw new ConvexError("Failed to reach Turnstile verification service.");
    }

    const result = (await resp.json()) as {
      success: boolean;
      "error-codes"?: string[];
    };

    if (!result.success) {
      // Log error-codes for debugging (never exposed to the client).
      console.error("Turnstile verification failed:", result["error-codes"]);
      throw new ConvexError(
        "Captcha verification failed. Please try again."
      );
    }

    return { success: true as const };
  },
});
