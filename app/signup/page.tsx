"use client";

/**
 * app/signup/page.tsx
 *
 * Signup form with:
 *   - Email + password fields
 *   - Cloudflare Turnstile widget (via @marsidev/react-turnstile)
 *   - On submit: verify Turnstile server-side, then call Convex Auth signUp
 *   - After signup: check localStorage for pending_task, create it, clear it
 *
 * Turnstile integration pattern:
 *   The @convex-dev/auth Password provider's profile/authorize callbacks run
 *   in Convex Action context (has fetch), but the PasswordConfig.profile type
 *   is synchronous, making async Turnstile verification inside it awkward.
 *
 *   Instead we use a two-step gate on the client:
 *     1. Call api.authHelpers.verifyTurnstile (a Convex Action) to verify the
 *        captcha token server-side.
 *     2. Only if that succeeds, call signIn("password", { flow: "signUp", ... }).
 *
 *   This is a "soft gate" — a determined attacker with direct Convex access can
 *   bypass it. For a personal-use app this is acceptable. For stronger binding
 *   see poc1-auth-research.md (custom ConvexCredentials with Turnstile in
 *   the authorize callback, which CAN use fetch).
 *
 * localStorage task sync:
 *   After signUp completes, useConvexAuth's isAuthenticated will eventually
 *   become true as the Convex client exchanges tokens. We cannot safely call
 *   tasks.create immediately after signIn() returns because the auth handshake
 *   is asynchronous. See poc7-findings.md for the recommended pattern using
 *   useEffect + isAuthenticated.
 *
 * NOTE: @marsidev/react-turnstile must be installed:
 *   npm install @marsidev/react-turnstile
 * (already added to package.json dependencies)
 */

import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useMutation, useAction } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";

// Turnstile widget — requires @marsidev/react-turnstile to be installed.
// If it's not installed yet, this import will fail at build time; run:
//   npm install @marsidev/react-turnstile
import { Turnstile } from "@marsidev/react-turnstile";

const PENDING_TASK_KEY = "pending_task";

export default function SignUpPage() {
  const { signIn } = useAuthActions();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const router = useRouter();

  const createTask = useMutation(api.tasks.create);
  const verifyTurnstile = useAction(api.authHelpers.verifyTurnstile);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Turnstile token from the widget callback
  const turnstileTokenRef = useRef<string | null>(null);

  // Single effect that handles all post-auth cases:
  //   1. Already authenticated when the page loads → redirect immediately.
  //   2. Just signed up with a pending task → flush the task then redirect.
  //   3. Just signed up without a pending task → redirect immediately.
  //
  // Using a single effect (instead of three separate ones) avoids the race
  // where competing effects both call router.replace() — the task-flush effect
  // was kicking off createTask() while a redirect effect simultaneously
  // navigated away.
  const pendingTaskFlushedRef = useRef(false);
  useEffect(() => {
    // Wait until the auth state is settled.
    if (isLoading || !isAuthenticated) return;
    // Prevent double-execution in React StrictMode.
    if (pendingTaskFlushedRef.current) return;

    const raw = localStorage.getItem(PENDING_TASK_KEY);
    if (!raw) {
      // No pending task — redirect straight to the app.
      router.replace("/");
      return;
    }

    pendingTaskFlushedRef.current = true;

    let parsed: { rawInput: string; title: string } | null = null;
    try {
      parsed = JSON.parse(raw) as { rawInput: string; title: string };
    } catch {
      localStorage.removeItem(PENDING_TASK_KEY);
      router.replace("/");
      return;
    }

    const attemptCreate = () =>
      createTask({ rawInput: parsed!.rawInput, title: parsed!.title });

    attemptCreate()
      .catch(async (err: unknown) => {
        // Retry once — Convex WebSocket re-auth is async and may not be ready
        // immediately after isAuthenticated becomes true.
        if (err instanceof Error && err.message.includes("Not authenticated")) {
          await new Promise((r) => setTimeout(r, 800));
          return attemptCreate();
        }
        throw err;
      })
      .then(() => {
        localStorage.removeItem(PENDING_TASK_KEY);
        router.replace("/");
      })
      .catch((err: unknown) => {
        console.error("Failed to create pending task after signup:", err);
        // Keep the task in localStorage — the home page will pick it up.
        router.replace("/");
      });
  }, [isLoading, isAuthenticated, createTask, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!turnstileTokenRef.current) {
      setError("Please complete the captcha verification.");
      return;
    }

    setSubmitting(true);
    try {
      // Step 1: Verify Turnstile server-side via a Convex Action.
      await verifyTurnstile({ token: turnstileTokenRef.current });

      // Step 2: Create the account via Convex Auth Password provider.
      await signIn("password", {
        email,
        password,
        flow: "signUp",
      });

      // signIn() returning does NOT mean isAuthenticated === true yet.
      // The useEffect above handles the post-auth task flush.
      // If there's no pending task, the useEffect below redirects.
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Sign up failed. Please try again.";
      setError(message);
      // Reset Turnstile so user can retry
      turnstileTokenRef.current = null;
    } finally {
      setSubmitting(false);
    }
  }

  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [confirmPasswordFocused, setConfirmPasswordFocused] = useState(false);

  return (
    <div className="min-h-screen bg-white">
      {/* Nav */}
      <nav
        className="flex items-center justify-between px-6 py-4"
        style={{ borderBottom: "1px solid #e8e8e8" }}
      >
        <span
          className="text-sm font-bold uppercase"
          style={{ letterSpacing: "0.12em", color: "#111111" }}
        >
          TodoAI
        </span>
        <a
          href="/login"
          className="text-sm font-semibold transition-colors"
          style={{ color: "#00bbff" }}
        >
          Sign in
        </a>
      </nav>

      <div className="mx-auto max-w-sm px-6 py-16">
        <h1
          className="mb-8 font-light"
          style={{ fontSize: "1.75rem", color: "#111111" }}
        >
          Create an account
        </h1>

        <div
          className="rounded-lg p-8"
          style={{ border: "1px solid #e8e8e8" }}
        >
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <p className="mt-2 text-sm" style={{ color: "#d1322d" }}>
                {error}
              </p>
            )}

            <div className="space-y-1">
              <label
                htmlFor="email"
                className="block text-sm font-medium"
                style={{ color: "#1a1a1a" }}
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded px-4 py-3 text-sm w-full outline-none transition-colors"
                style={{
                  border: emailFocused ? "1px solid #00bbff" : "1px solid #e0e0e0",
                  color: "#1a1a1a",
                }}
                onFocus={() => setEmailFocused(true)}
                onBlur={() => setEmailFocused(false)}
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="password"
                className="block text-sm font-medium"
                style={{ color: "#1a1a1a" }}
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded px-4 py-3 text-sm w-full outline-none transition-colors"
                style={{
                  border: passwordFocused ? "1px solid #00bbff" : "1px solid #e0e0e0",
                  color: "#1a1a1a",
                }}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="confirmPassword"
                className="block text-sm font-medium"
                style={{ color: "#1a1a1a" }}
              >
                Confirm password
              </label>
              <input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="rounded px-4 py-3 text-sm w-full outline-none transition-colors"
                style={{
                  border: confirmPasswordFocused ? "1px solid #00bbff" : "1px solid #e0e0e0",
                  color: "#1a1a1a",
                }}
                onFocus={() => setConfirmPasswordFocused(true)}
                onBlur={() => setConfirmPasswordFocused(false)}
              />
            </div>

            {/* Cloudflare Turnstile widget */}
            <div>
              <Turnstile
                siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ""}
                onSuccess={(token) => {
                  turnstileTokenRef.current = token;
                }}
                onExpire={() => {
                  turnstileTokenRef.current = null;
                }}
                onError={() => {
                  turnstileTokenRef.current = null;
                  setError("Captcha failed to load. Please refresh the page.");
                }}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded px-5 py-3 font-semibold uppercase text-white transition-colors disabled:opacity-40"
              style={{
                backgroundColor: "#111111",
                fontSize: "12px",
                letterSpacing: "0.05em",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#2b3d51")}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#111111")}
            >
              {submitting ? "Creating account…" : "Create account"}
            </button>

            <p className="text-center text-sm" style={{ color: "#919191" }}>
              Already have an account?{" "}
              <a href="/login" style={{ color: "#00bbff" }}>
                Sign in
              </a>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
