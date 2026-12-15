"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { request } from "@/lib/http";
export function AuthForm({
  mode,
  configured,
  initialError = "",
  hasSession = true,
  initialCode = "",
}: {
  mode: "login" | "register" | "client" | "forgot" | "reset";
  configured: boolean;
  initialError?: string;
  hasSession?: boolean;
  initialCode?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      if (mode === "client") {
        const result = await request<{ sessionId: string }>("/api/join", {
          name: form.get("name"),
          code: form.get("code"),
        });
        router.push(`/client/game/${result.sessionId}`);
      } else if (mode === "forgot") {
        await request<{ ok: boolean }>("/api/auth", {
          action: "forgot",
          email: form.get("email"),
        });
        setMessage(
          "If an account exists for that email, we’ve sent a password reset link. Check your inbox and spam folder.",
        );
      } else if (mode === "reset") {
        const password = String(form.get("password") ?? "");
        const confirmPassword = String(form.get("confirmPassword") ?? "");
        if (password !== confirmPassword) {
          setError("Passwords do not match.");
          return;
        }
        await request<{ ok: boolean }>("/api/auth", {
          action: "reset",
          password,
        });
        router.push("/counselor/dashboard");
        router.refresh();
      } else {
        const result = await request<{ confirmationRequired: boolean }>(
          "/api/auth",
          {
            action: mode,
            email: form.get("email"),
            password: form.get("password"),
          },
        );
        if (result.confirmationRequired)
          setMessage("Check your email to confirm your account, then sign in.");
        else {
          router.push("/counselor/dashboard");
          router.refresh();
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const heading =
    mode === "client"
      ? "Come as you are."
      : mode === "register"
        ? "Create your account."
        : mode === "forgot"
          ? "Reset your password."
          : mode === "reset"
            ? "Choose a new password."
            : "Welcome back.";
  const subtitle =
    mode === "client"
      ? "Enter the code shared by your counselor. We’ll take it from there."
      : mode === "forgot"
        ? "Enter your email address and we’ll send you a link to set a new password."
        : mode === "reset"
          ? "Enter a new password for your counselor account."
          : "A thoughtful space to prepare, connect, and reflect.";
  return (
    <div className="auth-card">
      <p className="eyebrow">
        {mode === "client" ? "YOUR JOURNEY STARTS HERE" : "COUNSELOR SPACE"}
      </p>
      <h1>{heading}</h1>
      <p className="muted">{subtitle}</p>
      {!configured && (
        <div className="notice">
          Live sessions need Supabase configuration. You can{" "}
          <Link href="/demo">explore the board preview</Link> now.
        </div>
      )}
      {mode === "reset" && !hasSession ? (
        <div>
          <p role="alert" className="error">
            This password reset link is missing or has expired.
          </p>
          <Link href="/counselor/forgot-password" className="button wide">
            Request a new reset link ↗
          </Link>
        </div>
      ) : (
        <form onSubmit={submit}>
          {mode === "client" ? (
            <>
              <label>
                Your name
                <input
                  name="name"
                  autoComplete="given-name"
                  maxLength={100}
                  required
                  placeholder="What should we call you?"
                />
              </label>
              <label>
                Session code
                <input
                  name="code"
                  autoComplete="off"
                  className="code-input"
                  defaultValue={initialCode}
                  maxLength={10}
                  minLength={10}
                  required
                  placeholder="10-character code"
                />
              </label>
            </>
          ) : mode === "forgot" ? (
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@practice.com"
              />
            </label>
          ) : mode === "reset" ? (
            <>
              <label>
                New password
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  placeholder="At least 8 characters"
                />
              </label>
              <label>
                Confirm new password
                <input
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  placeholder="Re-enter your new password"
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="you@practice.com"
                />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                  minLength={8}
                  required
                  placeholder="At least 8 characters"
                />
              </label>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="notice">
              {message}
            </p>
          )}
          <button disabled={busy || !configured} className="wide">
            {busy
              ? "One moment…"
              : mode === "client"
                ? "Join the session ↗"
                : mode === "register"
                  ? "Create account ↗"
                  : mode === "forgot"
                    ? "Send reset link ↗"
                    : mode === "reset"
                      ? "Update password ↗"
                      : "Sign in ↗"}
          </button>
        </form>
      )}
      {mode === "login" ? (
        <div className="section-line muted">
          <Link href="/counselor/register">New here? Create an account</Link>
          <Link href="/counselor/forgot-password" className="text-link">
            Forgot password?
          </Link>
        </div>
      ) : (
        <p className="muted">
          {mode === "client" ? (
            "Your code is single-use and valid for ten minutes."
          ) : mode === "register" ? (
            <Link href="/counselor/login">Already registered? Sign in</Link>
          ) : (
            <Link href="/counselor/login">Back to sign in</Link>
          )}
        </p>
      )}
    </div>
  );
}
