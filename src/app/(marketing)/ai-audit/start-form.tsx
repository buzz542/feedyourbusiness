"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { START_ERRORS } from "./messages";

type Result = { ok: true; token: string } | { ok: false; error: string };

/** The first form: your site and your email. */
export function StartForm({
  start,
}: {
  start: (form: { url: string; email: string }) => Promise<Result>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const result = await start({
      url: String(data.get("url") ?? ""),
      email: String(data.get("email") ?? ""),
    }).catch((): Result => ({ ok: false, error: "unavailable" }));
    if (result.ok) router.push(`/ai-audit/${result.token}`);
    else {
      setBusy(false);
      setError(START_ERRORS[result.error] ?? START_ERRORS.unavailable!);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-5 rounded-3xl border border-rule bg-panel p-5 sm:p-7"
    >
      <label className="flex flex-col gap-2 text-sm font-medium">
        Your website
        <input
          name="url"
          required
          maxLength={2048}
          inputMode="url"
          autoComplete="url"
          placeholder="yourproduct.com"
          className="min-h-12 rounded-xl border border-control bg-surface px-4 text-base font-normal"
        />
      </label>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Your email, so we can send the report
        <input
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          className="min-h-12 rounded-xl border border-control bg-surface px-4 text-base font-normal"
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="inline-flex min-h-12 items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink hover:opacity-90 disabled:opacity-50 sm:self-start"
      >
        {busy ? "Reading your site..." : "Write my questions"}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-muted">
        {error}
      </p>
    </form>
  );
}
