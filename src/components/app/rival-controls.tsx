"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CORRECTION_LABELS, CORRECTIONS, type Correction } from "@/server/rivals/rivals";

export type MarkRivalWrong = (input: { id: string; correct: string }) => Promise<{ ok: boolean }>;
export type SetSwitchAlerts = (on: boolean) => Promise<{ ok: boolean }>;

/**
 * "Wrong label?" on a Rivals card: the user picks what it should be from five fixed choices. What
 * they pick tunes the next labels for their product; it is never free text.
 */
export function WrongLabel({
  id,
  current,
  marked,
  mark,
}: {
  id: string;
  current: string | null;
  marked: Correction | null;
  mark: MarkRivalWrong;
}) {
  const [choice, setChoice] = useState<Correction | "">("");
  const [done, setDone] = useState<Correction | null>(marked);
  const [problem, setProblem] = useState(false);
  const [pending, start] = useTransition();
  const field = useId();
  if (done)
    return (
      <p className="text-sm text-muted" role="status">
        Marked as: {CORRECTION_LABELS[done]}. Thanks, this tunes your labels.
      </p>
    );
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted hover:text-ink">Wrong label?</summary>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label htmlFor={field} className="text-muted">
          It should be
        </label>
        <select
          id={field}
          value={choice}
          onChange={(e) => setChoice(e.target.value as Correction | "")}
          className="min-h-11 sm:min-h-9 rounded-xl border border-control bg-surface px-2 text-ink"
        >
          <option value="">Choose one</option>
          {CORRECTIONS.filter((c) => c !== current).map((c) => (
            <option key={c} value={c}>
              {CORRECTION_LABELS[c]}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          disabled={!choice || pending}
          onClick={() =>
            start(async () => {
              setProblem(false);
              const result = await mark({ id, correct: choice }).catch(() => ({ ok: false }));
              if (result.ok && choice) setDone(choice);
              else setProblem(true);
            })
          }
        >
          Save
        </Button>
        {problem ? <span role="status">Could not save that. Try again.</span> : null}
      </div>
    </details>
  );
}

/** The opt-in email for new switching posts. Off until the user turns it on. */
export function SwitchAlertsToggle({ initial, set }: { initial: boolean; set: SetSwitchAlerts }) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState(false);
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="flex items-center gap-2 font-medium text-ink">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            start(async () => {
              setProblem(false);
              const result = await set(next).catch(() => ({ ok: false }));
              if (result.ok) setOn(next);
              else setProblem(true);
            });
          }}
        />
        Email me when someone wants to leave a rival
      </label>
      <p className="text-muted">
        Off until you turn it on. One email at most a day, with links and our labels only.
      </p>
      {problem ? <p role="status">Could not change that. Try again.</p> : null}
    </div>
  );
}
