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
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        Your website
        <input
          name="url"
          required
          maxLength={2048}
          inputMode="url"
          autoComplete="url"
          placeholder="yourproduct.com"
          className="rounded-xl border border-control bg-paper px-2 py-1.5"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Your email, so we can send the report
        <input
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          className="rounded-xl border border-control bg-paper px-2 py-1.5"
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="self-start rounded-full bg-accent-fill px-4 py-1.5 text-sm font-medium text-accent-ink hover:opacity-90 disabled:opacity-50"
      >
        {busy ? "Reading your site..." : "Write my questions"}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-muted">
        {error}
      </p>
    </form>
  );
}
