import type { AuditReport } from "@/server/audit/rules";
import { formatRunDate } from "@/server/audit/rules";
import { AuditHeader, AuditSteps } from "./audit-states";
import { PaywallCard } from "./paywall-card";

/**
 * The finished report (docs/DESIGN-V2.md 4.2, 7). Read top to bottom: the result as the headline,
 * the brands the answers named as a ranked list with bars, the pages cited grouped by site, and the
 * question-by-question detail folded away. Brands and cited links only, as our own labels: never an
 * answer's text. Cited links are shown and never fetched by us. Every bar is decoration: the words
 * beside it carry the same number. The whole result is free; the paywall card follows it.
 */

/** "6 of 9 answers": the text every bar repeats. */
const ofAnswers = (n: number, answered: number) => `${n} of ${answered} answers`;

/** A bar's width as a share of the longest, never zero wide when the count is above zero. */
const share = (n: number, max: number) => (max > 0 ? Math.max(n > 0 ? 4 : 0, (n / max) * 100) : 0);

const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/**
 * The path of a cited link, with its query, shown under its site's name (the full link stays the
 * href). A site's home page reads as its host.
 */
export function pathOf(url: string): string {
  const u = new URL(url);
  const path = `${u.pathname}${u.search}`;
  return path === "/" ? hostOf(url) : path;
}

/** Competition ranking: ties share a rank and the next rank skips (1, 2, 2, 4). No answers, no rank. */
export function rankOf(answers: number, all: number[]): number | null {
  return answers > 0 ? 1 + all.filter((n) => n > answers).length : null;
}

export function ReportView({
  report,
  domain,
  token,
  claimed = false,
}: {
  report: AuditReport;
  domain?: string;
  /** The report's token, carried through sign-up so the new account can claim it (PAID-FIX F1). */
  token?: string;
  /** Already in an account: no sign-up offer. */
  claimed?: boolean;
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

      <section aria-labelledby="audit-sources" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="audit-sources" className="text-2xl tracking-tight sm:text-3xl">
            Pages the engine cited
          </h2>
          <p className="text-sm text-muted">
            We do not open these pages ourselves. Open them in your own browser.
          </p>
        </div>
        {report.sources.length === 0 ? (
          <p className="text-muted">The engine cited no pages.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {report.sources.map((s) => (
              <li
                key={s.domain}
                data-source=""
                data-yours={s.isYours ? "" : undefined}
                className="flex min-w-0 flex-col gap-2 rounded-2xl border border-rule p-4 data-yours:border-ink"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="min-w-0 font-semibold break-all">
                    {s.domain}
                    {s.isYours ? (
                      <span className="ml-2 rounded-full bg-highlight px-2 py-0.5 text-xs font-semibold text-ink">
                        your site
                      </span>
                    ) : null}
                  </span>
                  <span className="text-sm text-muted tabular-nums">
                    cited in {s.answers} {s.answers === 1 ? "answer" : "answers"}
                  </span>
                </div>
                <ul className="flex flex-col text-sm">
                  {s.urls.map((u) => (
                    <li key={u} className="min-w-0">
                      <a
                        href={u}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex min-h-11 max-w-full items-center break-all text-muted underline underline-offset-4 hover:text-ink sm:min-h-8"
                      >
                        <span className="sr-only">{`${hostOf(u)} `}</span>
                        {pathOf(u)}
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="group rounded-2xl border border-rule">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 font-medium [&::-webkit-details-marker]:hidden">
          <span>
            Question by question{" "}
            <span className="font-normal text-muted">({report.perQuestion.length})</span>
          </span>
          <span
            aria-hidden="true"
            className="text-xl leading-none text-muted transition-transform duration-150 group-open:rotate-45"
          >
            +
          </span>
        </summary>
        <ol className="flex flex-col divide-y divide-rule border-t border-rule">
          {report.perQuestion.map((q) => (
            <li key={q.question} className="flex flex-col gap-1 px-5 py-4 text-sm">
              <span className="font-medium">{q.question}</span>
              {q.answered ? (
                <span className="text-muted">
                  <span className={q.youNamed ? "font-semibold text-ink" : ""}>
                    {q.youNamed ? `Named ${report.brand}.` : `Did not name ${report.brand}.`}
                  </span>{" "}
                  {q.brands.length ? `Named: ${q.brands.join(", ")}.` : "Named no brands."}
                </span>
              ) : (
                <span className="text-muted">No answer for this question.</span>
              )}
            </li>
          ))}
        </ol>
      </details>

      {claimed ? null : <PaywallCard token={token} />}
    </div>
  );
}
