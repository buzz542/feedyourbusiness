"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Button, buttonClass } from "@/components/ui/button";
import { type LoginState, loginAction } from "./actions";

const MESSAGES: Record<Exclude<LoginState["kind"], "idle">, string> = {
  reset_sent:
    "If there is an account for that email, a link to set a new password is on its way. Open it in this browser.",
  wrong:
    "That email and password do not match. Try again, or use Forgot your password to set a new one.",
  private_beta:
    "FeedYourBusiness is in private beta. Sign-in is open to invited people only for now.",
  invalid: "Enter a valid email address.",
  error: "Something went wrong. Try again in a minute.",
};

/**
 * Sign in, or, after Forgot your password, a screen with only the email box (the founder, 3 Dec
 * 2026). Both submit to loginAction, told apart by `intent`: "password" signs in, "reset" sends the
 * link. The email typed on one screen is kept on the other. New people use Create an account, a
 * link to /signup.
 */
export function LoginForm({
  next,
  initialMode = "signin",
}: {
  next: string | null;
  initialMode?: "signin" | "reset";
}) {
  const [state, submit, pending] = useActionState<LoginState, FormData>(loginAction, {
    kind: "idle",
  });
  const [mode, setMode] = useState<"signin" | "reset">(initialMode);
  const [email, setEmail] = useState("");
  const message = state.kind === "idle" ? "" : MESSAGES[state.kind];

  const emailField = (
    <>
      <label htmlFor="email" className="block text-sm font-medium">
        Email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="username"
        inputMode="email"
        required
        maxLength={320}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="min-h-12 w-full rounded-xl border border-control bg-surface px-4 text-base"
      />
    </>
  );

  if (mode === "reset")
    return (
      <div className="mt-8 max-w-sm space-y-6">
        <form action={submit} className="space-y-3">
          <h2 className="text-xl tracking-tight">Reset your password</h2>
          <p className="text-sm text-muted">
            Enter your email and we will send you a link to set a new password.
          </p>
          {emailField}
          <Button type="submit" name="intent" value="reset" disabled={pending} className="w-full">
            {pending ? "Working" : "Send reset link"}
          </Button>
          <Button type="button" variant="quiet" onClick={() => setMode("signin")}>
            Back to sign in
          </Button>
          <p role="status" aria-live="polite" className="min-h-6 text-sm">
            {message}
          </p>
        </form>
      </div>
    );

  return (
    <div className="mt-8 max-w-sm space-y-6">
      <form action={submit} className="space-y-3">
        {next ? <input type="hidden" name="next" value={next} /> : null}
        {emailField}
        <label htmlFor="password" className="block text-sm font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={200}
          className="min-h-12 w-full rounded-xl border border-control bg-surface px-4 text-base"
        />
        <Button type="submit" name="intent" value="password" disabled={pending} className="w-full">
          {pending ? "Working" : "Sign in"}
        </Button>
        <Link
          href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}
          className={buttonClass("secondary", "w-full")}
        >
          Create an account
        </Link>
        <Button type="button" variant="quiet" data-forgot="" onClick={() => setMode("reset")}>
          Forgot your password?
        </Button>
        <p role="status" aria-live="polite" className="min-h-6 text-sm">
          {message}
        </p>
      </form>
    </div>
  );
}
