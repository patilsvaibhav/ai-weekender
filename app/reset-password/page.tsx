"use client";

/**
 * app/reset-password/page.tsx
 *
 * Two-step password reset form:
 *
 *   Step 1: Enter email + complete Turnstile captcha.
 *           Calls api.passwordReset.requestReset (Convex Action).
 *           On success, advances to Step 2.
 *
 *   Step 2: Enter new password + confirm.
 *           Calls api.passwordReset.resetPassword (Convex Action) with the
 *           reset token returned from Step 1.
 *           On success, redirects to /login.
 *
 * Note on the token flow: In this POC the token is returned directly from
 * requestReset and passed client-side to resetPassword (same-device, same
 * browser session flow). In a production app you would email the token to the
 * user and they would paste/click it into a separate page.
 *
 * Token persistence: The reset token and current step are stored in
 * sessionStorage so a page refresh between Step 1 and Step 2 does not lose
 * the token. sessionStorage is cleared on tab close and is never shared across
 * tabs, which is appropriate for a short-lived security credential.
 *
 * NOTE: @marsidev/react-turnstile must be installed:
 *   npm install @marsidev/react-turnstile
 */

import { useAction } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Turnstile } from "@marsidev/react-turnstile";

type Step = "request" | "reset" | "done";

const SESSION_STEP_KEY = "pwd_reset_step";
const SESSION_TOKEN_KEY = "pwd_reset_token";

export default function ResetPasswordPage() {
  const router = useRouter();
  const requestReset = useAction(api.passwordReset.requestReset);
  const resetPassword = useAction(api.passwordReset.resetPassword);

  // Initialise step and token from sessionStorage so a page refresh between
  // steps does not lose progress.
  const [step, setStep] = useState<Step>(() => {
    if (typeof window === "undefined") return "request";
    const saved = sessionStorage.getItem(SESSION_STEP_KEY);
    return (saved === "reset" || saved === "done") ? saved : "request";
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Step 1 fields
  const [email, setEmail] = useState("");
  const turnstileTokenRef = useRef<string | null>(null);

  // Token returned from Step 1, passed into Step 2.
  // Initialised from sessionStorage so a page refresh doesn't lose it.
  const resetTokenRef = useRef<string>(
    typeof window !== "undefined"
      ? (sessionStorage.getItem(SESSION_TOKEN_KEY) ?? "")
      : ""
  );

  // Keep sessionStorage in sync with the current step.
  useEffect(() => {
    if (step === "request") {
      sessionStorage.removeItem(SESSION_STEP_KEY);
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } else if (step === "done") {
      sessionStorage.removeItem(SESSION_STEP_KEY);
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } else {
      sessionStorage.setItem(SESSION_STEP_KEY, step);
    }
  }, [step]);

  // Step 2 fields
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Focus states for inputs
  const [emailFocused, setEmailFocused] = useState(false);
  const [newPasswordFocused, setNewPasswordFocused] = useState(false);
  const [confirmPasswordFocused, setConfirmPasswordFocused] = useState(false);

  // ------------------------------------------------------------------
  // Step 1 submit
  // ------------------------------------------------------------------
  async function handleRequestSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!turnstileTokenRef.current) {
      setError("Please complete the captcha verification.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await requestReset({
        email,
        turnstileToken: turnstileTokenRef.current,
      });

      // If the email doesn't exist, result.resetToken is "" — we still advance
      // to step 2 and show a generic message to avoid leaking account existence.
      resetTokenRef.current = result.resetToken;
      // Persist the token to sessionStorage so a page refresh doesn't lose it.
      // Only store when non-empty (no-op for the "email not found" case where
      // resetToken is ""; the step-2 submit guard handles that separately).
      if (result.resetToken) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, result.resetToken);
      }
      setStep("reset");
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Request failed. Please try again.";
      setError(message);
      turnstileTokenRef.current = null;
    } finally {
      setSubmitting(false);
    }
  }

  // ------------------------------------------------------------------
  // Step 2 submit
  // ------------------------------------------------------------------
  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!resetTokenRef.current) {
      // This happens when the email wasn't found — show a polite error.
      setError(
        "No reset token available. The email address may not be registered."
      );
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword({
        resetToken: resetTokenRef.current,
        newPassword,
      });
      // Clear persisted token now that it has been consumed.
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      setStep("done");
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Reset failed. Please try again.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------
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
          Reset password
        </h1>

        {step === "done" ? (
          <div
            className="rounded-lg p-8 text-center space-y-6"
            style={{ border: "1px solid #e8e8e8" }}
          >
            <p className="text-sm" style={{ color: "#919191" }}>
              Your password has been reset successfully.
            </p>
            <button
              onClick={() => router.push("/login")}
              className="w-full rounded px-5 py-3 font-semibold uppercase text-white transition-colors disabled:opacity-40"
              style={{
                backgroundColor: "#111111",
                fontSize: "12px",
                letterSpacing: "0.05em",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#2b3d51")}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#111111")}
            >
              Sign in with new password
            </button>
          </div>
        ) : step === "request" ? (
          <div
            className="rounded-lg p-8"
            style={{ border: "1px solid #e8e8e8" }}
          >
            <form onSubmit={handleRequestSubmit} className="space-y-5">
              {error && (
                <p className="mt-2 text-sm" style={{ color: "#d1322d" }}>
                  {error}
                </p>
              )}

              <p className="text-sm" style={{ color: "#919191" }}>
                Enter your account email. If an account exists, you will be
                prompted to set a new password.
              </p>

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
                {submitting ? "Sending…" : "Continue"}
              </button>

              <p className="text-center text-sm" style={{ color: "#919191" }}>
                Remembered your password?{" "}
                <a href="/login" style={{ color: "#00bbff" }}>
                  Sign in
                </a>
              </p>
            </form>
          </div>
        ) : (
          /* step === "reset" */
          <div
            className="rounded-lg p-8"
            style={{ border: "1px solid #e8e8e8" }}
          >
            <form onSubmit={handleResetSubmit} className="space-y-5">
              {error && (
                <p className="mt-2 text-sm" style={{ color: "#d1322d" }}>
                  {error}
                </p>
              )}

              <p className="text-sm" style={{ color: "#919191" }}>
                Enter your new password. It must be at least 8 characters long.
              </p>

              <div className="space-y-1">
                <label
                  htmlFor="newPassword"
                  className="block text-sm font-medium"
                  style={{ color: "#1a1a1a" }}
                >
                  New password
                </label>
                <input
                  id="newPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="rounded px-4 py-3 text-sm w-full outline-none transition-colors"
                  style={{
                    border: newPasswordFocused ? "1px solid #00bbff" : "1px solid #e0e0e0",
                    color: "#1a1a1a",
                  }}
                  onFocus={() => setNewPasswordFocused(true)}
                  onBlur={() => setNewPasswordFocused(false)}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="confirmPassword"
                  className="block text-sm font-medium"
                  style={{ color: "#1a1a1a" }}
                >
                  Confirm new password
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
                {submitting ? "Resetting…" : "Reset password"}
              </button>

              <p className="text-center text-sm" style={{ color: "#919191" }}>
                Token expired or missing?{" "}
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.removeItem(SESSION_TOKEN_KEY);
                    sessionStorage.removeItem(SESSION_STEP_KEY);
                    resetTokenRef.current = "";
                    setStep("request");
                  }}
                  className="bg-transparent border-none p-0 cursor-pointer text-sm"
                  style={{ color: "#00bbff" }}
                >
                  Start over
                </button>
              </p>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
