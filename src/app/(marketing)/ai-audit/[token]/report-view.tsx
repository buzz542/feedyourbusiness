import Link from "next/link";
import type { AuditReport } from "@/server/audit/rules";
import { formatRunDate } from "@/server/audit/rules";
import { ADVERTISED_PRICE, TRIAL_DAYS } from "@/server/billing/constants";
import { PRICE } from "../../_components/price";
import { AuditHeader, AuditSteps } from "./audit-states";
import { signupFromReport } from "./paywall";

/**
 * The finished report (founder, 8 Dec 2026): only the headline result, then one action. The result
 * is the headline (named in X of N answers), one mark per answer, the honest one-assistant,
 * one-day note with the run date, and the brands the answers named as a ranked list with bars. Brands
 * only, as our own labels: never an answer's text, and no cited pages or question-by-question detail
 * here (those live in the app's Get found tab once the audit is in an account).
 *
 * The one action is "Fix this", which goes to sign-up carrying the claim step, with the full price
 * beside it (no drip pricing). A claimed report shows its signed-in owner the way to Get found
 * instead, and anyone else no action. Every bar is decoration: the words beside it carry the same
 * number.
 */

/** "6 of 9 answers": the text every bar repeats. */
const ofAnswers = (n: number, answered: number) => `${n} of ${answered} answers`;

/** A bar's width as a share of the longest, never zero wide when the count is above zero. */
const share = (n: number, max: number) => (max > 0 ? Math.max(n > 0 ? 4 : 0, (n / max) * 100) : 0);

/** Competition ranking: ties share a rank and the next rank skips (1, 2, 2, 4). No answers, no rank. */
export function rankOf(answers: number, all: number[]): number | null {
  return answers > 0 ? 1 + all.filter((n) => n > answers).length : null;
}

export function ReportView({
  report,
  domain,
  token,
  claimed = false,
  owner = false,
  trialDays = TRIAL_DAYS,
}: {
  report: AuditReport;
  domain?: string;
  /** The report's token, carried through sign-up so the new account can claim it (PAID-FIX F1). */
  token?: string;
  /** Already in an account: no sign-up offer. */
  claimed?: boolean;
  /** The signed-in owner of a claimed report: a link to Get found. */
  owner?: boolean;
  /** From the billing constants; a prop so the no-trial wording is tested. */
  trialDays?: number;
}) {
  const headline =
    report.answered === 0
      ? "The engine gave no usable answers."
      : `${report.brand} was named in ${report.brandNamedIn} of ${report.answered} answers.`;
  const missed = report.questionCount - report.answered;
  const top = Math.max(0, ...report.brands.map((b) => b.answers));
  const you = report.brands.find((b) => b.isYou);
  const counts = report.brands.map((b) => b.answers);

  return (
    <div className="flex flex-col gap-14">
      <section aria-labelledby="audit-result" className="flex flex-col gap-6">
        <AuditSteps current="report" />
        <AuditHeader
          eyebrow={domain ? `Audit for ${domain}` : "Your result"}
          title={<span id="audit-result">{headline}</span>}
        />
        {report.answered > 0 ? (
          // One mark per answer, filled where the answer named you. The headline says the same.
          <div aria-hidden="true" data-answer-marks="" className="flex flex-wrap gap-1.5">
            {Array.from({ length: report.answered }, (_, i) => (
              <span
                key={i}
                data-named={i < report.brandNamedIn ? "" : undefined}
                className="h-3 w-6 rounded-full border border-control data-named:border-ink data-named:bg-ink"
              />
            ))}
          </div>
        ) : null}
        <div className="flex flex-col gap-1 text-sm text-muted">
          {missed > 0 ? (
            <p>{`${missed} of your ${report.questionCount} questions got no answer.`}</p>
          ) : null}
          <p data-audit-note="">{report.note}</p>
          <p>{`Run on ${formatRunDate(report.runDate)} with ${report.engine}.`}</p>
        </div>
      </section>

      <section aria-labelledby="audit-brands" className="flex flex-col gap-4">
        <h2 id="audit-brands" className="text-2xl tracking-tight sm:text-3xl">
          Brands the answers named
        </h2>
        <ol data-brand-list="" className="flex flex-col divide-y divide-rule border-y border-rule">
          {report.brands.map((b) => (
            <li
              key={`${b.name}-${b.isYou}`}
              data-you={b.isYou ? "" : undefined}
              className="group grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3.5 data-you:font-semibold sm:grid-cols-[1.75rem_minmax(0,14rem)_minmax(0,1fr)_7.5rem]"
            >
              <span className="text-sm text-muted tabular-nums">{rankOf(b.answers, counts)}</span>
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate">{b.name}</span>
                {b.isYou ? (
                  <span className="shrink-0 rounded-full bg-highlight px-2 py-0.5 text-xs font-semibold text-ink">
                    you
                  </span>
                ) : null}
              </span>
              <span
                aria-hidden="true"
                className="col-span-2 col-start-2 row-start-2 h-2 rounded-full bg-selected sm:col-span-1 sm:col-start-3 sm:row-start-1"
              >
                <span
                  className="block h-2 rounded-full bg-control group-data-you:bg-ink"
                  style={{ width: `${share(b.answers, top)}%` }}
                />
              </span>
              <span className="text-right text-sm text-muted tabular-nums sm:col-start-4">
                {ofAnswers(b.answers, report.answered)}
              </span>
            </li>
          ))}
        </ol>
        {you && you.answers === 0 ? (
          <p className="text-sm text-muted">None of the answers named {report.brand}.</p>
        ) : null}
      </section>

      {claimed ? (
        owner ? (
          <div data-audit-action="" className="flex flex-col gap-3">
            <Link
              href="/app/get-found"
              className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink hover:opacity-90 sm:w-fit"
            >
              Open Get found
            </Link>
          </div>
        ) : null
      ) : (
        <div data-audit-action="" className="flex flex-col gap-3">
          <Link
            href={signupFromReport(token)}
            data-audit-fix=""
            className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink hover:opacity-90 sm:w-fit"
          >
            Fix this
          </Link>
          <p className="text-sm text-muted">
            {trialDays > 0
              ? `The audit is free. The product has a free ${trialDays}-day trial, then ${PRICE} a ${ADVERTISED_PRICE.interval}, tax included where it applies.`
              : `The audit is free. The product is ${PRICE} a ${ADVERTISED_PRICE.interval}, tax included where it applies.`}
          </p>
        </div>
      )}
    </div>
  );
}
