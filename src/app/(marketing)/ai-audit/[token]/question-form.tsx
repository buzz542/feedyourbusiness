"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { RUN_ERRORS } from "../messages";
import { AUDIT_ACTION, RunningNote } from "./audit-ui";

type Result = { ok: true } | { ok: false; error: string };

/** What a screen reader hears when the count leaves or re-enters the allowed range, and only then. */
export function rangeMessage(count: number, min: number, max: number): string {
  if (count < min) return `Add more questions. The audit needs at least ${min}.`;
  if (count > max) return `Remove some questions. The audit takes at most ${max}.`;
  return "";
}

/**
 * The editable list. One question per line; the visitor can change, remove or add. The limits come
 * in as props from the server, so this file holds no numbers of its own.
 *
 * Focus and announcements: the submit button stays mounted (aria-disabled while busy, never
 * unmounted or disabled), so focus is not lost; one status region is always mounted and holds the
 * wait while the run is under way, or the error after a refusal, when focus moves to the error.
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
  const errorRef = useRef<HTMLParagraphElement>(null);

  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const count = lines.length;
  const outOfRange = rangeMessage(count, min, max);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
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
    <form onSubmit={onSubmit} aria-busy={busy} className="flex flex-col gap-6">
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
            <span id="audit-question-count" className="text-sm text-muted tabular-nums">
              {`${count} now, ${min} to ${max} allowed`}
            </span>
          </div>
          <textarea
            id="audit-questions"
            aria-describedby="audit-question-count audit-question-range audit-question-hint"
            aria-invalid={outOfRange ? true : undefined}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={Math.min(16, Math.max(10, count + 1))}
            className="min-h-12 w-full rounded-xl border border-control bg-surface px-4 py-3 text-base leading-relaxed font-normal"
          />
          {/* Changes only when the count leaves or re-enters the range, not on every keystroke. */}
          <p
            id="audit-question-range"
            aria-live="polite"
            className="text-sm font-semibold text-ink empty:hidden"
          >
            {outOfRange}
          </p>
          <p id="audit-question-hint" className="text-sm text-muted">
            Write them the way a buyer would, without your own name in them. Leave out links, email
            addresses and usernames.
          </p>
        </div>
      </fieldset>

      <button type="submit" aria-disabled={busy} {...AUDIT_ACTION}>
        {busy ? "Running the audit..." : "Run the audit"}
      </button>

      <div role="status" aria-live="polite">
        {busy ? <RunningNote questions={count} /> : null}
        {!busy && error ? (
          <p ref={errorRef} tabIndex={-1} className="text-sm font-medium text-negative">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
