import Link from "next/link";
import type { ReactNode } from "react";
import { visibilityScore } from "@/server/audit/fixes";
import type { AuditReport } from "@/server/audit/rules";
import { formatRunDate } from "@/server/audit/rules";
import { ADVERTISED_PRICE, TRIAL_DAYS } from "@/server/billing/constants";
import { UNLOCK } from "./report-fixes";
import { UnlockLink } from "./unlock-link";
import { PRICE } from "../../_components/price";
import { AuditHeader, AuditSteps } from "./audit-states";
import { signupFromReport } from "./paywall";

/**
 * The finished report (the founder's brief, 10 Dec 2026: free and in full). The score out of 100
 * (the share of answers that named the brand), every buyer question with who was named, and the
 * brands as a ranked list. Then, for a report not in an account, the fix list (one fix in full,
 * the rest as titles, `fixes`), the conversations teaser (`waiting`), one trial button with the full
 * price beside it, the optional email form, and on a phone a bar that keeps the button in reach.
 * Brands and questions only, as our own labels: never an answer's text.
 *
 * A claimed report shows its signed-in owner the way to Get found instead, and anyone else no
 * action. Every bar is decoration: the words beside it carry the same number.
 */

/** The page, with room at the bottom for the phone bar when it shows (className keys: plumbing). */
const PAGE = {
  withBar: { className: "flex flex-col gap-14 pb-32 md:pb-0" },
  plain: { className: "flex flex-col gap-14" },
} as const;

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
  fixes,
  waiting,
  emailForm,
  nextHref = null,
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
  /** The fix list, streamed in while the site checks run (report-fixes.tsx). */
  fixes?: ReactNode;
  /** The conversations teaser (report-fixes.tsx). */
  waiting?: ReactNode;
  /** "Email me this report", only while the audit has no email. */
  emailForm?: ReactNode;
  /**
   * The customers step (13 Dec 2026): while it is on, Next leads to the people asking, and the
   * trial button waits for that page. Absent while the step is off.
   */
  nextHref?: string | null;
}) {
  const headline =
    report.answered === 0
      ? "The engine gave no usable answers."
      : `${report.brand} was named in ${report.brandNamedIn} of ${report.answered} answers.`;
  const missed = report.questionCount - report.answered;
  const top = Math.max(0, ...report.brands.map((b) => b.answers));
  const you = report.brands.find((b) => b.isYou);
  const counts = report.brands.map((b) => b.answers);
  const score = visibilityScore(report);
  const offer = !claimed;
  const unlockHref = signupFromReport(token);
  const unlockLabel =
    trialDays > 0 ? `Start ${trialDays}-day free trial` : "Start the Founder plan";
  const priceLine =
    trialDays > 0
      ? `The audit is free. Every fix is in the Founder plan: a free ${trialDays}-day trial, then ${PRICE} a ${ADVERTISED_PRICE.interval}, tax included where it applies. A card is required to start the trial.`
      : `The audit is free. Every fix is in the Founder plan: ${PRICE} a ${ADVERTISED_PRICE.interval}, tax included where it applies.`;

  // The bar stays on screen, so the full price travels with it (no drip pricing).
  const stickyPrice =
    trialDays > 0
      ? `Free for ${trialDays} days, then ${PRICE} a ${ADVERTISED_PRICE.interval}, tax included where it applies.`
      : `${PRICE} a ${ADVERTISED_PRICE.interval}, tax included where it applies.`;
  return (
    <div {...(offer ? PAGE.withBar : PAGE.plain)}>
      <section aria-labelledby="audit-result" className="flex flex-col gap-6">
        <AuditSteps current="report" customers={Boolean(nextHref)} />
        <AuditHeader
          eyebrow={domain ? `AI visibility score for ${domain}` : "AI visibility score"}
          title={
            <span id="audit-result" data-score="">
              <span className="text-negative">{score}</span>
              <span className="text-muted"> out of 100</span>
            </span>
          }
        />
        <p className="text-xl leading-snug tracking-tight">{headline}</p>
        {report.answered > 0 ? (
          // One mark per answer, filled where the answer named you. The sentence says the same.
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
          <p>The score is the share of answers that named you, out of 100. It is not a ranking.</p>
          {missed > 0 ? (
            <p>{`${missed} of your ${report.questionCount} questions got no answer.`}</p>
          ) : null}
          <p data-audit-note="">{report.note}</p>
          <p>{`Run on ${formatRunDate(report.runDate)} with ${report.engine}.`}</p>
        </div>
      </section>

      {offer ? (
        // Above the questions (the founder, 13 Dec 2026): one tap from the score to the fixes.
        <div data-audit-top-cta="" className="flex flex-col gap-3">
          <UnlockLink href={unlockHref} placement="top" className={UNLOCK.className}>
            See how we would fix this
          </UnlockLink>
          <p className="text-sm text-muted">{stickyPrice}</p>
        </div>
      ) : null}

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
                className="col-span-2 col-start-2 row-start-2 h-5 rounded-md bg-selected sm:col-span-1 sm:col-start-3 sm:row-start-1"
              >
                <span
                  className="block h-5 rounded-md bg-control group-data-you:bg-ink"
                  style={{ width: `${share(b.answers, top)}%` }}
                />
              </span>
              <span className="text-right text-sm text-muted tabular-nums sm:col-start-4">
                {ofAnswers(b.answers, report.answered)}
              </span>
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted">
          {`Each bar is how many of the ${report.answered} answers named that brand.`}
        </p>
        {you && you.answers === 0 ? (
          <p className="text-sm text-muted">None of the answers named {report.brand}.</p>
        ) : null}
      </section>

      <section aria-labelledby="audit-questions" className="flex flex-col gap-4">
        <h2 id="audit-questions" className="text-2xl tracking-tight sm:text-3xl">
          The buyer questions we asked
        </h2>
        <ol
          data-question-list=""
          className="flex flex-col divide-y divide-rule border-y border-rule"
        >
          {report.perQuestion.map((q, i) => {
            const others = q.brands.filter((b) => b !== report.brand);
            return (
              <li key={`${i}-${q.question}`} className="flex flex-col gap-1.5 py-4">
                <span className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <span className="font-medium">{q.question}</span>
                  <span
                    data-named={q.youNamed ? "" : undefined}
                    className="shrink-0 text-sm text-muted data-named:font-semibold data-named:text-ink"
                  >
                    {!q.answered ? "No answer" : q.youNamed ? "Named you" : "Not named"}
                  </span>
                </span>
                {q.answered ? (
                  <span className="text-sm text-muted">
                    {others.length === 0
                      ? q.youNamed
                        ? "No other brand named."
                        : "No brand named."
                      : `${q.youNamed ? "Also named" : "Named instead"}: ${others.join(", ")}`}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      {offer ? fixes : null}
      {offer ? waiting : null}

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
      ) : nextHref ? (
        <div data-audit-action="" data-audit-next="" className="flex flex-col gap-3">
          <Link href={nextHref} className={UNLOCK.className}>
            Next: see people asking for what you built
          </Link>
          <p className="text-sm text-muted">
            Public Reddit posts that fit your site. No account needed.
          </p>
        </div>
      ) : (
        <div data-audit-action="" className="flex flex-col gap-3">
          <UnlockLink href={unlockHref} placement="report" className={UNLOCK.className}>
            {unlockLabel}
          </UnlockLink>
          <p className="text-sm text-muted">{priceLine}</p>
        </div>
      )}

      {offer ? emailForm : null}

      {offer ? (
        // On a phone the trial button stays in reach at the bottom of the screen.
        <div
          data-sticky-cta=""
          className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-paper/95 px-4 py-3 backdrop-blur-sm md:hidden"
        >
          {nextHref ? (
            <Link
              href={nextHref}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink"
            >
              Next: see people asking for what you built
            </Link>
          ) : (
            <>
              <UnlockLink
                href={unlockHref}
                placement="sticky"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink"
              >
                {unlockLabel}
              </UnlockLink>
              <p className="mt-1.5 text-center text-xs text-muted">{stickyPrice}</p>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
