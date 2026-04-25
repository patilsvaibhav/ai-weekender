"use client";

/**
 * app/login/page.tsx
 *
 * Login form with:
 *   - Email + password fields
 *   - Cloudflare Turnstile widget
 *   - On submit: verify Turnstile server-side, then call Convex Auth signIn
 *   - After login: check localStorage for pending_task, create it, clear it
 *
 * Same Turnstile integration pattern as signup (soft gate via Convex Action).
 * Same localStorage pending-task flush pattern (useEffect on isAuthenticated).
 *
 * NOTE: @marsidev/react-turnstile must be installed:
 *   npm install @marsidev/react-turnstile
 */

import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useMutation, useAction } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Turnstile } from "@marsidev/react-turnstile";

const PENDING_TASK_KEY = "pending_task";

export default function LoginPage() {
  const { signIn } = useAuthActions();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const router = useRouter();

  const createTask = useMutation(api.tasks.create);
  const verifyTurnstile = useAction(api.authHelpers.verifyTurnstile);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const turnstileTokenRef = useRef<string | null>(null);

  // Single effect that handles all post-auth cases:
  //   1. Already authenticated when the page loads → redirect immediately.
  //   2. Just logged in with a pending task → flush the task then redirect.
  //   3. Just logged in without a pending task → redirect immediately.
  //
  // Mirrors the signup page pattern — one effect prevents competing
  // router.replace() calls that could navigate away before createTask resolves.
  const pendingTaskFlushedRef = useRef(false);
  useEffect(() => {
    if (isLoading || !isAuthenticated) return;
    if (pendingTaskFlushedRef.current) return;

    const raw = localStorage.getItem(PENDING_TASK_KEY);
    if (!raw) {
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

    createTask({ rawInput: parsed.rawInput, title: parsed.title })
      .then(() => {
        localStorage.removeItem(PENDING_TASK_KEY);
        router.replace("/");
      })
      .catch((err: unknown) => {
        console.error("Failed to create pending task after login:", err);
        localStorage.removeItem(PENDING_TASK_KEY);
        router.replace("/");
      });
  }, [isLoading, isAuthenticated, createTask, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!turnstileTokenRef.current) {
      setError("Please complete the captcha verification.");
      return;
    }

    setSubmitting(true);
    try {
      // Step 1: Verify Turnstile server-side.
      await verifyTurnstile({ token: turnstileTokenRef.current });

      // Step 2: Sign in via Convex Auth Password provider.
      await signIn("password", {
        email,
        password,
        flow: "signIn",
      });

      // isAuthenticated will become true asynchronously.
      // The useEffect above handles the pending-task flush and redirect.
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Sign in failed. Please try again.";
      setError(message);
      turnstileTokenRef.current = null;
    } finally {
      setSubmitting(false);
    }
  }

  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);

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
          href="/signup"
          className="text-sm font-semibold transition-colors"
          style={{ color: "#00bbff" }}
        >
          Create account
        </a>
      </nav>

      <div className="mx-auto max-w-sm px-6 py-16">
        <h1
          className="mb-8 font-light"
          style={{ fontSize: "1.75rem", color: "#111111" }}
        >
          Sign in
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
                autoComplete="current-password"
                required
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
              {submitting ? "Signing in…" : "Sign in"}
            </button>

            <div className="flex justify-between text-sm">
              <a
                href="/signup"
                style={{ color: "#00bbff" }}
              >
                Create account
              </a>
              <a
                href="/reset-password"
                style={{ color: "#00bbff" }}
              >
                Forgot password?
              </a>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
