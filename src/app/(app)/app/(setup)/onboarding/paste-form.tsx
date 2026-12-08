"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { draftAction, type DraftState } from "./actions";

/** The steps a draft runs through, named as they run (docs/PLAN.md 4.3 step 3). */
export const STEPS = [
  "Reading your site",
  "Figuring out who it's for",
  "Writing your search terms",
];
const STEP_MS = [20_000, 12_000];

/**
 * `auto`: the site of the user's claimed audit (the founder, 8 Dec 2026). The form sends it once
 * on its own, without asking for the website again; if the read cannot use it, the usual field comes
 * back with the message. Without JavaScript the one button sends the same site.
 */
export function PasteForm({
  initial = "",
  auto,
}: {
  initial?: string;
  auto?: { url: string; domain: string };
}) {
  const [state, draft, pending] = useActionState<DraftState, FormData>(draftAction, {
    kind: "idle",
  });
  const [step, setStep] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const started = useRef(false);
  const fromAudit = auto !== undefined && state.kind === "idle";

  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    form.current?.requestSubmit();
  }, [auto]);

  useEffect(() => {
    if (!pending) return;
    const timers = STEP_MS.map((_, i) =>
      setTimeout(
        () => setStep(i + 1),
        STEP_MS.slice(0, i + 1).reduce((a, b) => a + b, 0),
      ),
    );
    return () => timers.forEach(clearTimeout);
  }, [pending]);

  return (
    <form
      ref={form}
      action={draft}
      onSubmit={() => setStep(0)}
      className="mt-8 max-w-prose space-y-4"
    >
      {fromAudit ? (
        <input type="hidden" name="input" value={auto.url} data-from-audit="" />
      ) : (
        <>
          <label htmlFor="onboarding-input" className="block font-medium">
            Paste your website.
          </label>
          <textarea
            id="onboarding-input"
            name="input"
            rows={3}
            required
            defaultValue={state.kind === "message" ? state.input : initial}
            aria-describedby="onboarding-hint onboarding-status"
            className="w-full rounded-xl border border-control bg-paper p-3"
          />
          <p id="onboarding-hint" className="text-sm text-muted">
            No website yet? Describe your product in a sentence or two.
          </p>
        </>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Working on it" : fromAudit ? "Read my site" : "Read my product"}
      </Button>
      <div id="onboarding-status" role="status" aria-live="polite" className="min-h-6 text-sm">
        {pending ? (
          <ol className="space-y-1">
            {STEPS.map((label, i) => (
              <li key={label} className={i === step ? "text-ink" : "text-muted"}>
                {i < step ? "Done: " : i === step ? "Now: " : ""}
                {label}
              </li>
            ))}
          </ol>
        ) : state.kind === "message" ? (
          state.text
        ) : null}
      </div>
    </form>
  );
}
