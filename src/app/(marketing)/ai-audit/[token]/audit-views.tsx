import type { ReactNode } from "react";
import { AuditHeader, AuditSteps, ClosedNote } from "./audit-states";
import { DeleteButton } from "./delete-button";
import { QuestionForm } from "./question-form";

/**
 * The audit views that carry a client form (docs/DESIGN-V2.md 7, P5): the questions step and the
 * footer with the delete button. Plain views: the page passes the data and the server actions, and
 * the dev-only design preview passes invented data and stand-in actions.
 */

type RunResult = { ok: true } | { ok: false; error: string };

export function AuditQuestions({
  token,
  domain,
  brand,
  questions,
  min,
  max,
  run,
  footer,
}: {
  token: string;
  domain: string;
  brand: string;
  questions: string[];
  min: number;
  max: number;
  run: (token: string, form: { brand: string; questions: string[] }) => Promise<RunResult>;
  footer?: ReactNode;
}) {
  return (
    <article className="flex flex-col gap-8">
      <AuditSteps current="questions" />
      <AuditHeader eyebrow={`Audit for ${domain}`} title="Check your questions">
        <p className="text-lg leading-relaxed text-muted">
          {questions.length > 0
            ? "These are questions a buyer might ask. Change any of them, remove some or add your own."
            : "We could not write questions from your site. Write your own below."}
        </p>
      </AuditHeader>
      <QuestionForm
        token={token}
        initialBrand={brand}
        initialQuestions={questions}
        min={min}
        max={max}
        run={run}
      />
      {footer}
    </article>
  );
}

/** A draft whose audit has been switched off since: say so, keep the delete button. */
export function AuditQuestionsClosed({ domain, footer }: { domain: string; footer?: ReactNode }) {
  return (
    <article className="flex flex-col gap-8">
      <AuditHeader eyebrow={`Audit for ${domain}`} title="Who does AI recommend?" />
      <ClosedNote />
      {footer}
    </article>
  );
}

/**
 * Under every state that has an audit: how long it is kept, and the button that deletes it now. An
 * unclaimed audit is deleted by its token; a claimed one only by its signed-in owner, so `remove`
 * is null for anyone else and no button shows.
 */
export function AuditFooter({
  target,
  remove,
  claimed = false,
}: {
  target: string;
  remove: ((target: string) => Promise<{ ok: boolean }>) | null;
  /** Claimed into an account: kept until its owner deletes it, and the link still opens it. */
  claimed?: boolean;
}) {
  return (
    <footer className="mt-14 flex flex-col gap-3 border-t border-rule pt-6 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted">
        {claimed
          ? "This audit is in an account. Anyone with this link can still open the report. Only the account owner can delete it."
          : "Audits are deleted after 30 days."}
      </p>
      {remove ? <DeleteButton target={target} remove={remove} /> : null}
    </footer>
  );
}
