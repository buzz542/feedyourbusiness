"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AUDIT_ACTION } from "./[token]/audit-states";
import { START_ERRORS } from "./messages";

type Result = { ok: true; token: string } | { ok: false; error: string };

/**
 * The first form: your site and your email. The email carries the per-email limit and the report,
 * so both fields stay. While the site is read, the form locks and the wait is said in words.
 */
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
      <fieldset disabled={busy} className="flex flex-col gap-5">
        <label className="flex flex-col gap-2 text-sm font-medium">
          Your website
          <input
            name="url"
            required
            maxLength={2048}
            inputMode="url"
            autoComplete="url"
            placeholder="yourproduct.com"
            className="min-h-12 w-full rounded-xl border border-control bg-surface px-4 text-base font-normal"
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
            className="min-h-12 w-full rounded-xl border border-control bg-surface px-4 text-base font-normal"
          />
        </label>
      </fieldset>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <button type="submit" disabled={busy} {...AUDIT_ACTION}>
          {busy ? "Reading your site..." : "Write my questions"}
        </button>
        <p role="status" aria-live="polite" className="text-sm text-muted">
          {busy ? "This takes up to a minute." : error}
        </p>
      </div>
    </form>
  );
}
