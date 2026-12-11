import { toAuditRun } from "@/server/audit/runs";

/**
 * CSV downloads for Growth and Agency (docs/TASKS.md GR1). Links, dates, counts and our own labels
 * only: never a post's excerpt or highlight (PLAN 2.3.14), and never an answer's text (none is
 * stored). A cell that a spreadsheet would run as a formula is prefixed with a quote.
 */

const FORMULA = /^[=+\-@\t\r]/;

function cell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (FORMULA.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: readonly (readonly unknown[])[]): string {
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

const PLATFORM: Readonly<Record<string, string>> = {
  hackernews: "Hacker News",
  bluesky: "Bluesky",
  reddit: "Reddit",
  x: "X",
};

const day = (v: unknown) =>
  typeof v === "string" && !Number.isNaN(Date.parse(v))
    ? new Date(v).toISOString().slice(0, 10)
    : "";

/** The Reply feed: one row per post, as the account export's feed rows hold it. */
export function feedCsv(rows: readonly Record<string, unknown>[]): string {
  return toCsv([
    ["link", "platform", "community", "posted", "status", "relevance", "label", "reason"],
    ...rows.map((r) => [
      r.url,
      PLATFORM[String(r.source)] ?? r.source,
      r.community,
      day(r.posted_at),
      r.state,
      r.relevance,
      r.category,
      r.reason,
    ]),
  ]);
}

/** The Get found history: one row per brand per run, oldest run first. */
export function runsCsv(rows: readonly Record<string, unknown>[]): string {
  const runs = rows
    .map(toAuditRun)
    .filter((r) => r !== null)
    .sort((a, b) => a.runAt.getTime() - b.runAt.getTime());
  return toCsv([
    [
      "run_date",
      "why",
      "questions_answered",
      "questions_naming_you",
      "brand",
      "is_you",
      "answers_naming_brand",
    ],
    ...runs.flatMap((run) =>
      run.brands.map((b) => [
        run.runAt.toISOString().slice(0, 10),
        run.trigger,
        run.asked,
        run.named,
        b.name,
        b.isYou ? "yes" : "no",
        b.answers,
      ]),
    ),
  ]);
}
