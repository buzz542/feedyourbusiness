import { formatRunDate } from "./rules";

/**
 * The Get found chart's data and rules (docs/TASKS.md G5d). A run is what one asking of the
 * claimed audit's questions produced: how many were answered, in how many the brand was named, and
 * per brand how many answers named it. Brand names and counts only, the same shape as the report.
 * Pure functions: the chart is one honest bar chart, never a score and never a ranking.
 */

export const MAX_BARS = 8;

export type RunTrigger = "claim" | "first_paid" | "weekly";

export interface RunBrand {
  name: string;
  answers: number;
  isYou: boolean;
}

/** One question in one run: its place in the audit's list, whether you were named, and where. */
export interface RunQuestion {
  i: number;
  named: boolean;
  /** 1 to 6 when named and listed, otherwise null. */
  position: number | null;
}

export interface AuditRun {
  runAt: Date;
  trigger: RunTrigger;
  /** Questions that were answered. */
  asked: number;
  /** Of those, the ones whose answer named the user's brand. */
  named: number;
  brands: RunBrand[];
  /** Per question, from the migration `ai_audit_run_questions` on. Absent or empty before. */
  questions?: RunQuestion[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function toBrand(raw: unknown): RunBrand | null {
  if (!isRecord(raw)) return null;
  const { name, answers, isYou } = raw;
  if (typeof name !== "string" || name === "" || !isCount(answers) || typeof isYou !== "boolean")
    return null;
  return { name, answers, isYou };
}

function toQuestion(raw: unknown): RunQuestion | null {
  if (!isRecord(raw)) return null;
  const { i, named, position } = raw;
  if (!isCount(i) || i > 14 || typeof named !== "boolean") return null;
  if (position === null) return { i, named, position: null };
  if (!isCount(position) || position < 1 || position > 6 || !named) return null;
  return { i, named, position };
}

/** One stored row, or null when it cannot be read. A brand entry of the wrong shape is skipped. */
export function toAuditRun(row: Record<string, unknown>): AuditRun | null {
  const { run_at, trigger, questions_asked, questions_where_named, brand_counts, per_question } =
    row;
  if (typeof run_at !== "string" || Number.isNaN(Date.parse(run_at))) return null;
  if (trigger !== "claim" && trigger !== "first_paid" && trigger !== "weekly") return null;
  if (!isCount(questions_asked) || questions_asked < 1 || !isCount(questions_where_named))
    return null;
  if (!Array.isArray(brand_counts)) return null;
  return {
    runAt: new Date(run_at),
    trigger,
    asked: questions_asked,
    named: questions_where_named,
    brands: brand_counts.map(toBrand).filter((b): b is RunBrand => b !== null),
    questions: Array.isArray(per_question)
      ? per_question.map(toQuestion).filter((q): q is RunQuestion => q !== null)
      : [],
  };
}

/**
 * The bars: brands by how many answers named them, most first (ties: you, then by name), at most
 * MAX_BARS. Your brand is always there, highlighted, even at zero or below the others.
 */
export function chartBars(run: AuditRun, youName: string): RunBrand[] {
  const rows = run.brands.map((b) => ({ ...b }));
  if (!rows.some((b) => b.isYou)) rows.push({ name: youName, answers: run.named, isYou: true });
  rows.sort(
    (a, b) =>
      b.answers - a.answers || Number(b.isYou) - Number(a.isYou) || a.name.localeCompare(b.name),
  );
  if (rows.length <= MAX_BARS) return rows;
  const top = rows.slice(0, MAX_BARS);
  if (top.some((b) => b.isYou)) return top;
  return [...top.slice(0, MAX_BARS - 1), rows.find((b) => b.isYou)!];
}

const dayOf = (d: Date) => formatRunDate(d.toISOString().slice(0, 10));

/** The one quiet line against the run before: both counts, no verdict. */
export function compareLine(latest: AuditRun, previous: AuditRun | null): string | null {
  if (!previous) return null;
  return (
    `Named in ${latest.named} of ${latest.asked} answers this run, and in ` +
    `${previous.named} of ${previous.asked} on ${dayOf(previous.runAt)}.`
  );
}

// ------------------------------------------------------------------------------- the topic link

/**
 * Words that frame a question without being its topic. The topic of a question is its first word
 * outside this list that is at least 4 letters (a question names its topic before its audience):
 * a plain keyword for the Find clients search box, with no model involved.
 */
const FRAME = new Set(
  (
    "best top good great better which what whats who whom whose where when how why does do did " +
    "can could should would will is are was were the and for with from that this these those " +
    "your you our any some there their they them have has had been being into about over under " +
    "than then also just very more most much many such like want need looking recommend " +
    "recommended recommendations suggest tool tools app apps software service services platform " +
    "platforms solution solutions product products option options alternative alternatives " +
    "use used using work works working help helps fits fit send sends small simple easy cheap " +
    "free popular right people businesses business teams team"
  ).split(" "),
);

export function topicQuery(question: string): string | undefined {
  const words = question
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4 && !FRAME.has(w));
  return words[0];
}
