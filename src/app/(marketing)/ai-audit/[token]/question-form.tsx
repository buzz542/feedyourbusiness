"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RUN_ERRORS } from "../messages";

type Result = { ok: true } | { ok: false; error: string };

/**
 * The editable list. One question per line; the visitor can change, remove or add. The limits come
 * in as props from the server, so this file holds no numbers of its own.
 */
export function QuestionForm({
  token,
  initialBrand,
  initialQuestions,
  min,
  max,
  run,
}: {
  token: string;
  initialBrand: string;
  initialQuestions: string[];
  min: number;
  max: number;
  run: (token: string, form: { brand: string; questions: string[] }) => Promise<Result>;
}) {
  const router = useRouter();
  const [brand, setBrand] = useState(initialBrand);
  const [text, setText] = useState(initialQuestions.join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await run(token, { brand, questions: lines }).catch((): Result => ({
      ok: false,
      error: "unavailable",
    }));
    if (result.ok) router.refresh();
    else {
      setBusy(false);
      setError(RUN_ERRORS[result.error] ?? RUN_ERRORS.unavailable!);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        Your product or company name
        <input
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          required
          maxLength={80}
          className="rounded-xl border border-control bg-paper px-2 py-1.5"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Questions, one per line ({lines.length} now, {min} to {max} allowed)
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={Math.min(18, Math.max(8, lines.length + 2))}
          className="rounded-xl border border-control bg-paper px-2 py-1.5 leading-relaxed"
        />
      </label>
      <p className="text-sm text-muted">
        Write them the way a buyer would, without your own name in them. Leave out links, email
        addresses and usernames.
      </p>
      <button
        type="submit"
        disabled={busy}
        className="self-start rounded-full bg-accent-fill px-4 py-1.5 text-sm font-medium text-accent-ink hover:opacity-90 disabled:opacity-50"
      >
        {busy ? "Asking AI search, this takes up to a minute..." : "Run the audit"}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-muted">
        {error}
      </p>
    </form>
  );
}
