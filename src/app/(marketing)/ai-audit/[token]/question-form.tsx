"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RUN_ERRORS } from "../messages";
import { AUDIT_ACTION, RunningNote } from "./audit-states";

type Result = { ok: true } | { ok: false; error: string };

/**
 * The editable list. One question per line; the visitor can change, remove or add. The limits come
 * in as props from the server, so this file holds no numbers of its own. While the run is under way
 * the form stays where it is (no layout jump), locked, and the wait is said in words with the real
 * number of questions being asked.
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
  const count = lines.length;
  const fits = count >= min && count <= max;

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
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      <fieldset
        disabled={busy}
        className="flex flex-col gap-5 rounded-3xl border border-rule bg-panel p-5 disabled:opacity-60 sm:p-7"
      >
        <label className="flex flex-col gap-2 text-sm font-medium">
          Your product or company name
          <input
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            required
            maxLength={80}
            className="min-h-12 w-full rounded-xl border border-control bg-surface px-4 text-base font-normal"
          />
        </label>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <label htmlFor="audit-questions" className="text-sm font-medium">
              Questions, one per line
            </label>
            <span
              id="audit-question-count"
              aria-live="polite"
              className={`text-sm tabular-nums ${fits ? "text-muted" : "font-semibold text-ink"}`}
            >
              {`${count} now, ${min} to ${max} allowed`}
            </span>
          </div>
          <textarea
            id="audit-questions"
            aria-describedby="audit-question-count audit-question-hint"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={Math.min(16, Math.max(10, count + 1))}
            className="min-h-12 w-full rounded-xl border border-control bg-surface px-4 py-3 text-base leading-relaxed font-normal"
          />
          <p id="audit-question-hint" className="text-sm text-muted">
            Write them the way a buyer would, without your own name in them. Leave out links, email
            addresses and usernames.
          </p>
        </div>
      </fieldset>

      {busy ? (
        <RunningNote questions={count} />
      ) : (
        <div className="flex flex-col gap-3">
          <button type="submit" {...AUDIT_ACTION}>
            Run the audit
          </button>
          <p role="status" aria-live="polite" className="text-sm text-negative">
            {error}
          </p>
        </div>
      )}
    </form>
  );
}
