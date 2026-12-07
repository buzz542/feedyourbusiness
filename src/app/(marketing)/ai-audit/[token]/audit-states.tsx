import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The audit's states as plain views, with no data loading (docs/DESIGN-V2.md 7, P5), so the page
 * and the dev-only design preview draw the same screens. One heading and one action per screen.
 * Every fixed sentence is a row in docs/claims.md; the running count is live data.
 */

/**
 * The primary action's look on every audit screen: 48 px, full width on a phone. Kept under a
 * className key so the copy gate reads it as plumbing, not words.
 */
export const AUDIT_ACTION = {
  className:
    "inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-fit",
} as const;

const SECONDARY_ACTION = {
  className:
    "inline-flex min-h-12 w-full items-center justify-center rounded-full border border-control bg-surface px-6 text-base font-medium transition-colors duration-150 hover:border-ink sm:w-fit",
} as const;

export type AuditStep = "site" | "questions" | "report";

const STEPS: [AuditStep, string][] = [
  ["site", "Your site"],
  ["questions", "Your questions"],
  ["report", "Your report"],
];

/** Where the visitor is: three steps, the current one marked for the eye and for screen readers. */
export function AuditSteps({ current }: { current: AuditStep }) {
  const at = STEPS.findIndex(([id]) => id === current);
  return (
    <nav aria-label="Audit steps">
      <ol className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm sm:gap-x-2">
        {STEPS.map(([id, label], i) => (
          <li
            key={id}
            aria-current={i === at ? "step" : undefined}
            className={`flex items-center gap-2 ${i === at ? "font-semibold text-ink" : "text-muted"}`}
          >
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${i <= at ? "bg-ink" : "border border-control"}`}
            />
            {label}
            {i < STEPS.length - 1 ? (
              <span aria-hidden="true" className="ml-1 hidden h-px w-8 bg-rule sm:block" />
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The heading block every state opens with. */
export function AuditHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4">
      {eyebrow ? (
        <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">{eyebrow}</p>
      ) : null}
      <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">{title}</h1>
      {children}
    </header>
  );
}

function StartAgain() {
  return (
    <Link href="/ai-audit" {...AUDIT_ACTION}>
      Start a new audit
    </Link>
  );
}

/** The link is wrong, or the audit was deleted (by its owner or after 30 days). */
export function AuditMissing() {
  return (
    <article className="flex flex-col gap-8">
      <AuditHeader title="We could not find this audit">
        <p className="text-lg leading-relaxed text-muted">
          It may have been deleted, or the link is wrong. Audits are deleted after 30 days.
        </p>
      </AuditHeader>
      <StartAgain />
    </article>
  );
}

/** The audit is switched off: no form, no link that leads to one. */
export function AuditClosed({ children }: { children?: ReactNode }) {
  return (
    <article className="flex flex-col gap-8">
      <AuditHeader eyebrow="Free AI audit" title="Who does AI recommend?">
        {children}
      </AuditHeader>
      <ClosedNote />
    </article>
  );
}

export function ClosedNote() {
  return (
    <p role="status" className="rounded-3xl border border-rule bg-panel p-6 text-lg">
      The audit is not open yet. Check back soon.
    </p>
  );
}

/**
 * The run is under way (someone reloaded mid-run, or opened the link from another tab). Honest
 * status only: the real number of questions it is asking and a plain wait. No bar, no percentage,
 * no timer; refreshing is the visitor's choice.
 */
export function AuditRunning({ token, questions }: { token: string; questions: number }) {
  return (
    <article className="flex flex-col gap-8">
      <AuditSteps current="report" />
      <AuditHeader title="Your audit is running" />
      <RunningNote questions={questions} />
      <Link href={`/ai-audit/${token}`} {...SECONDARY_ACTION}>
        Refresh this page
      </Link>
    </article>
  );
}

/** The wait, in words. Shared by the running page and the questions form while it runs. */
export function RunningNote({ questions }: { questions: number }) {
  return (
    <div
      role="status"
      className="flex flex-col gap-2 rounded-3xl border border-rule bg-panel p-6 sm:p-7"
    >
      <p data-live-count="" className="flex items-start gap-3 text-lg font-semibold">
        <span
          aria-hidden="true"
          className="mt-2.5 size-2.5 shrink-0 rounded-full bg-ink motion-safe:animate-pulse"
        />
        {`Claude is answering your ${questions} questions.`}
      </p>
      <p className="leading-relaxed text-muted">
        This takes up to a minute. You can leave this page open, and we also email you the report.
      </p>
    </div>
  );
}

/** The run ended with too few answers: no report, and one way forward. */
export function AuditFailed() {
  return (
    <article className="flex flex-col gap-8">
      <AuditHeader title="This audit did not finish">
        <p className="text-lg leading-relaxed text-muted">
          The audit could not get enough answers, so there is no report. Your site address, email
          and questions are deleted after 30 days.
        </p>
      </AuditHeader>
      <StartAgain />
    </article>
  );
}
