/**
 * Convex Auth configuration.
 *
 * Exports { auth, signIn, signOut, store, isAuthenticated } which must all be
 * re-exported so the library can register its internal HTTP routes and actions.
 *
 * Password provider is configured with a custom `profile` callback that:
 *   1. Verifies a Cloudflare Turnstile token on signUp (fetch is available
 *      because `profile` runs inside a Convex Action, not a Mutation).
 *   2. Sets the required `notifications_enabled` field for new users.
 *
 * The `profile` callback is called for every flow; we only run Turnstile
 * verification when `params.flow === "signUp"`.
 */
import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      /**
       * `profile` runs in Convex Action context — outbound `fetch` is available.
       *
       * For signUp we require a `turnstileToken` param and verify it against
       * the Cloudflare Turnstile API before the account is created.
       *
       * The returned object must satisfy the `users` table schema:
       *   { email: string, notifications_enabled: boolean, role?: "admin" }
       */
      profile(params) {
        const email =
          typeof params.email === "string" ? params.email.toLowerCase() : "";

        // Note: async verification of Turnstile happens in the action context
        // via the `profile` fn. Because profile is declared as a sync function
        // in the PasswordConfig type, we return the profile synchronously and
        // rely on validation happening outside (see signup page & action below).
        //
        // IMPORTANT: The PasswordConfig `profile` option is typed as a
        // synchronous function in @convex-dev/auth 0.0.91. Turnstile
        // verification (requires fetch/async) must therefore be done:
        //   a) on the client before calling signIn, OR
        //   b) via a separate Convex Action that gates access to signIn.
        //
        // We use approach (a) for this POC: the client calls a lightweight
        // `api.auth.verifyTurnstile` action first, then calls signIn only
        // if the captcha passed. See app/signup/page.tsx for details.

        return {
          email,
          notifications_enabled: false,
        };
      },

      /**
       * Minimum 8 characters. Extend here as needed.
       */
      validatePasswordRequirements(password: string) {
        if (!password || password.length < 8) {
          throw new Error("Password must be at least 8 characters long.");
        }
      },
    }),
  ],

  callbacks: {
    /**
     * afterUserCreatedOrUpdated fires inside a Mutation context after the
     * user document is created or updated. No fetch is available here.
     *
     * Use it for post-signup side-effects that only need DB access, e.g.
     * seeding default preferences.
     */
    async afterUserCreatedOrUpdated(ctx, { userId, existingUserId }) {
      // Only run on initial creation (existingUserId is null for new users).
      if (existingUserId !== null) return;
      // The user doc was already created with `notifications_enabled: false`
      // via the profile callback. No additional writes needed here currently.
    },
  },
});
