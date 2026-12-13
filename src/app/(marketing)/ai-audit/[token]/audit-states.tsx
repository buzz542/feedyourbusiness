import Link from "next/link";
import type { ReactNode } from "react";
import { AUDIT_ACTION, RunningNote, SECONDARY_ACTION } from "./audit-ui";

/**
 * The audit's states as plain views, with no data loading (docs/DESIGN-V2.md 7, P5), so the page
 * and the dev-only design preview draw the same screens. One heading and one action per screen.
 * Every fixed sentence is a row in docs/claims.md; the running count is live data.
 */

export type AuditStep = "site" | "questions" | "report" | "customers";

const STEPS: [AuditStep, string][] = [
  ["site", "Your site"],
  ["questions", "Your questions"],
  ["report", "Your report"],
];

/** Where the visitor is: three steps, the current one marked for the eye and for screen readers. */
export function AuditSteps({
  current,
  customers = false,
}: {
  current: AuditStep;
  /** Adds the fourth step, the people asking, while the customers step is on (13 Dec 2026). */
  customers?: boolean;
}) {
  const steps = customers
    ? [...STEPS, ["customers", "Your customers"] as [AuditStep, string]]
    : STEPS;
  const at = steps.findIndex(([id]) => id === current);
  return (
    <nav aria-label="Audit steps">
      <ol className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm sm:gap-x-2">
        {steps.map(([id, label], i) => (
          <li
            key={id}
            aria-current={i === at ? "step" : undefined}
            className="flex items-center gap-2 text-muted aria-[current=step]:font-semibold aria-[current=step]:text-ink"
          >
            <span
              aria-hidden="true"
              data-reached={i <= at ? "true" : undefined}
              className="size-2 rounded-full border border-control data-[reached=true]:border-ink data-[reached=true]:bg-ink"
            />
            {label}
            {i < steps.length - 1 ? (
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

/** The audit is switched off: no form, and nothing here links to one. */
export function ClosedNote() {
  return (
    <p role="status" className="rounded-3xl border border-rule bg-panel p-6 text-lg">
      The audit is not open yet. Check back soon.
    </p>
  );
}

/**
 * The run is under way (someone reloaded mid-run, or opened the link from another tab). Honest
 * status only: the real number of questions it is asking, a plain wait, and when a run that
 * stopped will say so (`STALLED_AFTER_MS` in src/server/audit/service.ts). No bar, percentage or
 * timer; refreshing is the visitor's choice, with a plain link that reloads the page.
 */
export function AuditRunning({
  token,
  questions,
  stalledAfterMinutes,
  customers = false,
}: {
  token: string;
  questions: number;
  stalledAfterMinutes: number;
  /** The customers step is on: say the Reddit search is under way too (13 Dec 2026). */
  customers?: boolean;
}) {
  return (
    <article className="flex flex-col gap-8">
      <AuditSteps current="report" customers={customers} />
      <AuditHeader title="Your audit is running" />
      <div role="status">
        <RunningNote questions={questions} stalledAfterMinutes={stalledAfterMinutes} />
      </div>
      {customers ? (
        <p data-customers-running="" className="leading-relaxed text-muted">
          At the same time, we are searching Reddit for people asking for what you built. You will
          see them after your report.
        </p>
      ) : null}
      <a href={`/ai-audit/${token}`} {...SECONDARY_ACTION}>
        Refresh this page
      </a>
    </article>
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

/**
 * The audit says done but its report could not be read. Not "too few answers": we do not know why,
 * so the page says only what is true, and offers a new audit.
 */
export function AuditNoResult() {
  return (
    <article className="flex flex-col gap-8">
      <AuditHeader title="This report is not available">
        <p className="text-lg leading-relaxed text-muted">
          We could not load the report for this audit. Start a new audit to see a fresh one.
        </p>
      </AuditHeader>
      <StartAgain />
    </article>
  );
}
