import { answersVaryNote } from "@/server/audit/rules";
import { chartBars, compareLine, type AuditRun } from "@/server/audit/runs";

/**
 * The Get found chart (docs/TASKS.md G5d): one horizontal bar chart of the latest run. Brands by
 * how many answers named them, your own always shown and highlighted, at most eight. Plain CSS (no
 * dependency); the colors are the theme's tokens, so dark mode follows. The drawing is hidden from
 * assistive technology and a text list carries the same numbers. One honest line says answers vary
 * and this is not a ranking, and at most one quiet line sets this run's count beside the last.
 */

export const FOUND_CHART_COPY = {
  heading: "Who the answers named",
  how: "Each bar counts the answers that named that brand.",
  empty: "No check has run yet. Once your free audit is in your account, its first run shows here.",
} as const;

const label = (answers: number, asked: number) => `named in ${answers} of ${asked} answers`;

export function FoundChart({ runs, brand }: { runs: readonly AuditRun[]; brand: string }) {
  const latest = runs[0];
  if (!latest) {
    return (
      <section data-found-chart="" className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{FOUND_CHART_COPY.heading}</h2>
        <p className="text-sm text-muted">{FOUND_CHART_COPY.empty}</p>
      </section>
    );
  }
  const bars = chartBars(latest, brand);
  const runDate = latest.runAt.toISOString().slice(0, 10);
  const line = compareLine(latest, runs[1] ?? null);
  return (
    <section data-found-chart="" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{FOUND_CHART_COPY.heading}</h2>
      <div aria-hidden="true" className="flex flex-col gap-3">
        {bars.map((b) => (
          <div
            key={`${b.name}:${b.isYou}`}
            data-bar={b.name}
            {...(b.isYou ? { "data-you": "" } : {})}
            className="flex flex-col gap-1"
          >
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className={`min-w-0 break-words ${b.isYou ? "font-semibold" : ""}`}>
                {b.name}
              </span>
              <span className="shrink-0 text-xs text-muted">{label(b.answers, latest.asked)}</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-selected">
              <div
                className={`h-full rounded-full ${b.isYou ? "bg-accent-fill" : "bg-control"}`}
                style={{ width: `${Math.round((b.answers / latest.asked) * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <ul className="sr-only">
        {bars.map((b) => (
          <li key={`${b.name}:${b.isYou}:text`}>
            {`${b.name}${b.isYou ? " (you)" : ""}: ${label(b.answers, latest.asked)}`}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1 text-sm text-muted">
        <p>{FOUND_CHART_COPY.how}</p>
        <p>{answersVaryNote(runDate)}</p>
        {line ? <p>{line}</p> : null}
      </div>
    </section>
  );
}
