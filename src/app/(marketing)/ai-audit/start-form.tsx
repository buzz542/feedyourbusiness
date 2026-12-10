"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AUDIT_ACTION } from "./[token]/audit-ui";
import { START_ERRORS } from "./messages";

type Result = { ok: true; token: string } | { ok: false; error: string };
type RunResult = { ok: true } | { ok: false; error: string };

/** The steps the visitor sees. Each one is a real server call, shown while it runs. */
export const START_STEPS = [
  "Reading your site and writing buyer questions",
  "Asking Claude your buyers' questions, with web search on",
  "Opening your report and checking your site's basics",
] as const;

type Phase = "idle" | 0 | 1 | 2;

/** Each step's mark, under className keys (the copy gate reads them as plumbing). */
const DOT = {
  done: {
    className:
      "inline-flex size-5 items-center justify-center rounded-full bg-ink text-xs text-paper",
  },
  now: { className: "size-5 rounded-full border-2 border-ink motion-safe:animate-pulse" },
  next: { className: "size-5 rounded-full border border-control" },
} as const;

/**
 * The free audit in one step (the founder's brief, 10 Dec 2026): the site address, then the run.
 * The progress is the server's own: step one is the start action (it reads the site and writes the
 * questions), step two the run action (it asks them), step three the report page, which checks the
 * site while it opens. Nothing is timed or faked. If the site gave too few questions, the report
 * page asks the visitor to write their own.
 *
 * The email field is shown only while the database still needs one (`emailRequired`); otherwise the
 * report page offers to email the report, optionally.
 */
export function StartForm({
  start,
  runDraft,
  emailRequired,
}: {
  start: (form: { url: string; email?: string }) => Promise<Result>;
  runDraft: (token: string) => Promise<RunResult>;
  emailRequired: boolean;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const busy = phase !== "idle";

  useEffect(() => {
    if (error) statusRef.current?.focus();
  }, [error]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setError(null);
    setPhase(0);
    const started = await start({
      url: String(data.get("url") ?? ""),
      ...(emailRequired ? { email: String(data.get("email") ?? "") } : {}),
    }).catch((): Result => ({ ok: false, error: "unavailable" }));
    if (!started.ok) {
      setPhase("idle");
      setError(START_ERRORS[started.error] ?? START_ERRORS.unavailable!);
      return;
    }
    setPhase(1);
    // Whatever the run says, the audit's page shows its true state: the report, the questions to
    // write when the site gave too few, or what went wrong.
    await runDraft(started.token).catch(() => null);
    setPhase(2);
    router.push(`/ai-audit/${started.token}`);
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
        {emailRequired ? (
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
        ) : null}
      </fieldset>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <button type="submit" aria-disabled={busy} {...AUDIT_ACTION}>
          {busy ? "Running your audit..." : "Run the free AI audit"}
        </button>
        <p
          ref={statusRef}
          tabIndex={-1}
          role="status"
          aria-live="polite"
          className="text-sm text-muted"
        >
          {busy ? `Step ${Number(phase) + 1} of 3: ${START_STEPS[phase as 0 | 1 | 2]}.` : error}
        </p>
      </div>
      {busy ? (
        <ol aria-hidden="true" className="flex flex-col gap-2.5 border-t border-rule pt-5">
          {START_STEPS.map((step, i) => {
            const state = i < Number(phase) ? "done" : i === phase ? "now" : "next";
            return (
              <li
                key={step}
                data-state={state}
                className="flex items-center gap-3 text-[15px] data-[state=next]:text-muted"
              >
                <span {...DOT[state]}>{state === "done" ? "✓" : null}</span>
                {step}
              </li>
            );
          })}
        </ol>
      ) : null}
    </form>
  );
}
