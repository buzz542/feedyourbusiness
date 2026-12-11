import type { RivalTrend } from "@/server/audit/insights";

/**
 * Rivals over time (Growth and up, docs/TASKS.md GR3): a plain table of the share of answers that
 * named each of the top rivals, per check. Numbers from the user's own stored runs.
 */
export function RivalTrendView({ trend }: { trend: RivalTrend }) {
  if (trend.rivals.length === 0) return null;
  const shown = trend.dates.slice(-8);
  const from = trend.dates.length - shown.length;
  return (
    <section aria-labelledby="rival-trend" className="flex flex-col gap-3">
      <h2 id="rival-trend" className="font-serif text-xl tracking-tight">
        Rivals over time
      </h2>
      <p className="text-sm text-muted">
        The share of answers that named each rival, at each check. Answers vary from run to run.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="border-b border-rule text-left text-muted">
              <th scope="col" className="py-2 pr-3 font-medium">
                Rival
              </th>
              {shown.map((d) => (
                <th key={d} scope="col" className="py-2 pr-3 text-right font-medium tabular-nums">
                  {d.slice(5)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {trend.rivals.map((r) => (
              <tr key={r.name} className="border-b border-rule">
                <th scope="row" className="py-2 pr-3 text-left font-medium">
                  {r.name}
                </th>
                {r.percents.slice(from).map((p, i) => (
                  <td key={shown[i]} className="py-2 pr-3 text-right tabular-nums">
                    {p === null ? "not listed" : `${p}%`}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
