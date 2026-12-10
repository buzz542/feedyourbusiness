import Link from "next/link";
import { TYPE_LABELS } from "@/server/audit/get-found";
import type { Insights, QuestionCell } from "@/server/audit/insights";
import { formatRunDate } from "@/server/audit/rules";
import { topicFeedHref } from "./topic-feed-href";

/**
 * Get found insights (docs/research/peec-gap.md): the trend over weekly checks, the sites answers
 * cite, where you came in the answers that name you, and the questions where rivals were named and
 * you were not. Fixed sentences live in FOUND_INSIGHTS_COPY (each is in docs/claims.md); every
 * figure is a count from stored data, shown in spans, never a score. Plain CSS, tokens only.
 */

export const FOUND_INSIGHTS_COPY = {
  trend: "Each row is one weekly check of the same questions.",
  trendShare:
    "Share of voice is your mentions out of all brand mentions in the answers, when we list every brand.",
  sources:
    "Sites the answers cited, and how many of your questions cited each. We do not open these pages ourselves.",
  targets: "Sites cited in answers that did not name you are places to get mentioned.",
  position: "Where you came in the answers that named you. 1 means first.",
  rivals: "Questions where other brands were named and you were not.",
  questions: "Each row is one question and each column one weekly check.",
} as const;

const ordinal = (n: number) => {
  const mod = n % 100;
  if (mod >= 11 && mod <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]}`;
};

const cellText = (c: QuestionCell) =>
  c.state === "named"
    ? c.position === null
      ? "named, lower down"
      : `named, ${ordinal(c.position)}`
    : c.state === "not_named"
      ? "not named"
      : "no answer";

const day = (d: Date) => formatRunDate(d.toISOString().slice(0, 10));

export function FoundInsights({ insights }: { insights: Insights }) {
  const { trend, sources, position, gaps, history } = insights;
  return (
    <div className="flex flex-col gap-10">
      {trend.length >= 2 && (
        <section data-found-trend="" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Over time</h2>
          <p className="text-sm text-muted">{FOUND_INSIGHTS_COPY.trend}</p>
          <ul className="flex flex-col gap-2 text-sm">
            {trend.map((p, i) => (
              <li key={`${p.runAt.toISOString()}-${i}`} className="flex flex-wrap gap-x-4 gap-y-1">
                <span className="font-medium">{day(p.runAt)}</span>
                <span>{`named in ${p.named} of ${p.asked}`}</span>
                {p.averagePosition !== null && (
                  <span>{`average place ${p.averagePosition} where listed`}</span>
                )}
                {p.shareOfVoice !== null && <span>{`share of voice ${p.shareOfVoice}%`}</span>}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">{FOUND_INSIGHTS_COPY.trendShare}</p>
        </section>
      )}

      {history && (
        <section data-found-questions="" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Question by question</h2>
          <p className="text-sm text-muted">{FOUND_INSIGHTS_COPY.questions}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="py-1 pr-4 font-medium">
                    Question
                  </th>
                  {history.runs.map((r) => (
                    <th key={r.toISOString()} scope="col" className="px-2 py-1 font-medium">
                      {day(r)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.rows.map((row, n) => (
                  <tr key={`${n}-${row.question}`} className="border-t border-rule align-top">
                    <th scope="row" className="max-w-xs py-2 pr-4 text-left font-normal">
                      {row.question}
                    </th>
                    {row.cells.map((c, i) => (
                      <td key={i} className="px-2 py-2">
                        {cellText(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {sources.rows.length > 0 && (
        <section data-found-sources="" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Where answers looked</h2>
          <p className="text-sm text-muted">{FOUND_INSIGHTS_COPY.sources}</p>
          <ul className="flex flex-col gap-2 text-sm">
            {sources.rows.map((r) => (
              <li key={r.domain} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="min-w-0 break-all font-medium">{r.domain}</span>
                <span className="text-xs text-muted">{TYPE_LABELS[r.type]}</span>
                <span>{`${r.questions} ${r.questions === 1 ? "question" : "questions"}`}</span>
                {r.isYours && <span className="text-xs text-muted">your site</span>}
              </li>
            ))}
          </ul>
          {sources.targets.length > 0 && (
            <>
              <p className="text-sm text-muted">{FOUND_INSIGHTS_COPY.targets}</p>
              <div role="list" className="flex flex-wrap gap-2">
                {sources.targets.map((t) => (
                  <span
                    role="listitem"
                    key={t.domain}
                    className="inline-flex min-w-0 items-baseline gap-2 rounded-full border border-rule px-3 py-1 text-sm"
                  >
                    <span className="min-w-0 break-all">{t.domain}</span>
                    <span className="text-xs text-muted">{`${t.whenNotNamed} not naming you`}</span>
                  </span>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {position.questionsNamed > 0 && (
        <section data-found-position="" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Where you came</h2>
          <p className="text-sm text-muted">{FOUND_INSIGHTS_COPY.position}</p>
          <ul className="flex flex-col gap-2 text-sm">
            {position.perQuestion.map((p) => (
              <li key={p.question} className="flex flex-wrap gap-x-4 gap-y-1">
                <span className="min-w-0 break-words">{p.question}</span>
                <span className="font-medium">{`${p.position} of ${p.of}`}</span>
              </li>
            ))}
          </ul>
          {position.unlisted > 0 && (
            <span className="text-sm text-muted">{`Named lower than the brands listed in ${position.unlisted} ${position.unlisted === 1 ? "answer" : "answers"}.`}</span>
          )}
        </section>
      )}

      {gaps.questions.length > 0 && (
        <section data-found-rivals="" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Where others were named</h2>
          <p className="text-sm text-muted">{FOUND_INSIGHTS_COPY.rivals}</p>
          <ul className="flex flex-col gap-4 text-sm">
            {gaps.questions.map((g) => (
              <li key={g.question} className="flex flex-col gap-1">
                <span className="font-medium">{g.question}</span>
                <span className="text-muted">{`Named instead: ${g.rivals.join(", ")}`}</span>
                <Link
                  href={topicFeedHref(g.question)}
                  className="inline-flex min-h-11 w-fit items-center underline underline-offset-4"
                >
                  Find people asking about this
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
