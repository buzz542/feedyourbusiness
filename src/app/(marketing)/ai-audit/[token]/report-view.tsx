import Link from "next/link";
import type { AuditReport } from "@/server/audit/rules";
import { formatRunDate } from "@/server/audit/rules";

/**
 * The finished report. Brands and cited links only, as our own labels: never an answer's text.
 * Cited links are shown, and are never fetched by us. Open them in your own browser.
 */
export function ReportView({ report }: { report: AuditReport }) {
  const you = report.brands.find((b) => b.isYou);
  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h2 className="font-serif text-2xl tracking-tight">Your result</h2>
        <p>
          {report.answered === 0
            ? "The engine gave no usable answers."
            : `${report.brand} was named in ${report.brandNamedIn} of ${report.answered} answers.`}
          {report.answered < report.questionCount
            ? ` ${report.questionCount - report.answered} of your ${report.questionCount} questions got no answer.`
            : ""}
        </p>
        <p className="text-sm text-muted" data-audit-note>
          {report.note}
        </p>
        <p className="text-sm text-muted">
          Run on {formatRunDate(report.runDate)} with {report.engine}.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl tracking-tight">Brands the answers named</h2>
        <ol className="divide-y divide-rule rounded-xl border border-rule">
          {report.brands.map((b) => (
            <li
              key={`${b.name}-${b.isYou}`}
              className={`flex items-baseline justify-between gap-3 px-3 py-2 ${b.isYou ? "bg-wash font-medium" : ""}`}
            >
              <span>
                {b.name}
                {b.isYou ? " (you)" : ""}
              </span>
              <span className="text-sm text-muted">
                {b.answers} of {report.answered} answers
              </span>
            </li>
          ))}
        </ol>
        {you && you.answers === 0 ? (
          <p className="text-sm text-muted">None of the answers named {report.brand}.</p>
        ) : null}
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl tracking-tight">Pages the engine cited</h2>
        <p className="text-sm text-muted">
          We do not open these pages ourselves. Open them in your own browser.
        </p>
        {report.sources.length === 0 ? (
          <p className="text-muted">The engine cited no pages.</p>
        ) : (
          <ul className="space-y-3">
            {report.sources.map((s) => (
              <li key={s.domain} className="rounded-xl border border-rule p-3">
                <p className="font-medium">
                  {s.domain}
                  {s.isYours ? " (your site)" : ""}{" "}
                  <span className="text-sm font-normal text-muted">
                    cited in {s.answers} {s.answers === 1 ? "answer" : "answers"}
                  </span>
                </p>
                <ul className="mt-1 space-y-1 text-sm">
                  {s.urls.map((u) => (
                    <li key={u} className="break-all">
                      <a
                        href={u}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="underline"
                      >
                        {u}
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl tracking-tight">Question by question</h2>
        <ul className="space-y-3">
          {report.perQuestion.map((q) => (
            <li key={q.question} className="rounded-xl border border-rule p-3 text-sm">
              <p className="font-medium">{q.question}</p>
              {q.answered ? (
                <p className="mt-1 text-muted">
                  {q.youNamed ? `Named ${report.brand}. ` : `Did not name ${report.brand}. `}
                  {q.brands.length ? `Named: ${q.brands.join(", ")}.` : "Named no brands."}
                </p>
              ) : (
                <p className="mt-1 text-muted">No answer for this question.</p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2 rounded-xl border border-rule p-4" data-audit-signup>
        <h2 className="font-serif text-2xl tracking-tight">Find the people asking for this</h2>
        <p className="text-muted">
          FeedYourBusiness finds public posts from people asking for a product like yours and
          suggests a reply. You edit it and post it yourself.
        </p>
        <p>
          <Link
            href="/signup?utm_source=ai-audit&utm_medium=report"
            className="underline underline-offset-4"
          >
            Create an account
          </Link>
        </p>
      </section>
    </div>
  );
}
