import { MAX_BRANDS_LISTED, PAGE_TYPES, type AuditReport, type PageType } from "./rules";
import type { AuditRun } from "./runs";

/**
 * What the Get found tab can read out of data it already stores (docs/research/peec-gap.md, G6 to
 * G9): a trend over the weekly runs, a ranking of the cited sites, where the brand sits in the
 * answers that name it, and the questions where rivals were named and you were not. Pure functions
 * over a report or stored runs. No model, no network, no migration, domains and brand names only.
 */

// ---------------------------------------------------------------------------------------- trend

export interface TrendPoint {
  runAt: Date;
  asked: number;
  named: number;
  /** Mean place among questions that had a listed place, one decimal. Null with none. */
  averagePosition: number | null;
  /** Share of answers that named you, whole percent. */
  namedPercent: number;
  /** Your mentions over all mentions, whole percent. Null when none or the brand list was capped. */
  shareOfVoice: number | null;
}

/** Runs oldest first. Counts as stored, never a score. */
export function trendPoints(runs: readonly AuditRun[]): TrendPoint[] {
  return [...runs]
    .sort((a, b) => a.runAt.getTime() - b.runAt.getTime())
    .map((r) => {
      // The stored brand list is capped, so a full list hides brands and the share is unknowable.
      const others = r.brands.filter((b) => !b.isYou).reduce((n, b) => n + b.answers, 0);
      const total = others + r.named;
      const capped = r.brands.length >= MAX_BRANDS_LISTED;
      const places = (r.questions ?? [])
        .map((q) => q.position)
        .filter((p): p is number => p !== null);
      return {
        averagePosition:
          places.length === 0
            ? null
            : Math.round((places.reduce((n, p) => n + p, 0) / places.length) * 10) / 10,
        runAt: r.runAt,
        asked: r.asked,
        named: r.named,
        namedPercent: Math.round((r.named / r.asked) * 100),
        shareOfVoice: capped || total === 0 ? null : Math.round((r.named / total) * 100),
      };
    });
}

// ------------------------------------------------------------------------------------ sources

export const MAX_SOURCE_ROWS = 10;

export interface SourceRow {
  domain: string;
  type: PageType;
  /** Answered questions whose answer cited this site. */
  questions: number;
  whenNamed: number;
  whenNotNamed: number;
  isYours: boolean;
}

export interface SourceBreakdown {
  rows: SourceRow[];
  /** Other people's sites cited where you were not named: where to get mentioned. */
  targets: SourceRow[];
  /** How many other sites of each page type were cited. */
  typeMix: { type: PageType; sites: number }[];
}

export function sourceBreakdown(report: AuditReport, ownDomain: string): SourceBreakdown {
  const own = ownDomain.replace(/^www\./, "").toLowerCase();
  const yours = new Set((report.sources ?? []).filter((s) => s.isYours).map((s) => s.domain));
  const isOwn = (d: string) => yours.has(d) || d === own || d.endsWith(`.${own}`);
  const by = new Map<string, SourceRow>();
  for (const q of report.perQuestion ?? []) {
    if (!q.answered) continue;
    for (const s of q.sources ?? []) {
      const row = by.get(s.domain) ?? {
        domain: s.domain,
        type: s.type,
        questions: 0,
        whenNamed: 0,
        whenNotNamed: 0,
        isYours: isOwn(s.domain),
      };
      row.questions += 1;
      if (q.youNamed) row.whenNamed += 1;
      else row.whenNotNamed += 1;
      if (PAGE_TYPES.indexOf(s.type) < PAGE_TYPES.indexOf(row.type)) row.type = s.type;
      by.set(s.domain, row);
    }
  }
  const all = [...by.values()].sort(
    (a, b) => b.questions - a.questions || a.domain.localeCompare(b.domain),
  );
  const others = all.filter((r) => !r.isYours);
  const mix = new Map<PageType, number>();
  for (const r of others) mix.set(r.type, (mix.get(r.type) ?? 0) + 1);
  return {
    rows: all.slice(0, MAX_SOURCE_ROWS),
    targets: others
      .filter((r) => r.whenNotNamed > 0)
      .sort((a, b) => b.whenNotNamed - a.whenNotNamed || a.domain.localeCompare(b.domain))
      .slice(0, MAX_SOURCE_ROWS),
    typeMix: PAGE_TYPES.filter((t) => mix.has(t)).map((t) => ({ type: t, sites: mix.get(t)! })),
  };
}

// ---------------------------------------------------------------------------------- position

export interface PositionSummary {
  /** Mean place among the brands an answer named, 1 is first. Null when you are never named. */
  average: number | null;
  best: number | null;
  questionsNamed: number;
  /** Answers that named you below the brands listed per question, so with no place to show. */
  unlisted: number;
  perQuestion: { question: string; position: number; of: number }[];
}

/** Answers list brands in the order they first name them, so the index is the place. */
export function positionSummary(report: AuditReport): PositionSummary {
  const perQuestion: PositionSummary["perQuestion"] = [];
  let unlisted = 0;
  for (const q of report.perQuestion ?? []) {
    if (!q.answered || !q.youNamed) continue;
    const i = q.brands.indexOf(report.brand);
    if (i < 0) {
      unlisted += 1;
      continue;
    }
    perQuestion.push({ question: q.question, position: i + 1, of: q.brands.length });
  }
  if (perQuestion.length === 0)
    return { average: null, best: null, questionsNamed: unlisted, unlisted, perQuestion };
  const sum = perQuestion.reduce((n, p) => n + p.position, 0);
  return {
    average: Math.round((sum / perQuestion.length) * 10) / 10,
    best: Math.min(...perQuestion.map((p) => p.position)),
    questionsNamed: perQuestion.length + unlisted,
    unlisted,
    perQuestion,
  };
}

// ------------------------------------------------------------------------------ competitor gap

export interface CompetitorGaps {
  questions: { question: string; rivals: string[] }[];
  rivals: { name: string; questions: number }[];
}

export function competitorGaps(report: AuditReport): CompetitorGaps {
  const questions = (report.perQuestion ?? [])
    .filter((q) => q.answered && !q.youNamed && q.brands.length > 0)
    .map((q) => ({ question: q.question, rivals: [...q.brands] }));
  const tally = new Map<string, number>();
  for (const q of questions) for (const r of q.rivals) tally.set(r, (tally.get(r) ?? 0) + 1);
  return {
    questions,
    rivals: [...tally.entries()]
      .map(([name, n]) => ({ name, questions: n }))
      .sort((a, b) => b.questions - a.questions || a.name.localeCompare(b.name)),
  };
}

// ------------------------------------------------------------------------- question history

export type QuestionCell =
  { state: "named"; position: number | null } | { state: "not_named" } | { state: "no_answer" };

export interface QuestionHistory {
  /** Run dates, oldest first: the columns. */
  runs: Date[];
  rows: { question: string; cells: QuestionCell[] }[];
}

export const HISTORY_RUNS = 8;

/**
 * One row per question, one cell per run that kept per-question data (the latest few, oldest
 * first). A question's place in the report is its index in every run. Null until two runs have it.
 */
export function questionHistory(
  report: AuditReport,
  runs: readonly AuditRun[],
): QuestionHistory | null {
  const withData = runs
    .filter((r) => (r.questions ?? []).length > 0)
    .sort((a, b) => b.runAt.getTime() - a.runAt.getTime())
    .slice(0, HISTORY_RUNS)
    .reverse();
  if (withData.length < 2) return null;
  return {
    runs: withData.map((r) => r.runAt),
    rows: (report.perQuestion ?? []).map((q, idx) => ({
      question: q.question,
      cells: withData.map((r): QuestionCell => {
        const e = (r.questions ?? []).find((x) => x.i === idx);
        if (!e) return { state: "no_answer" };
        return e.named ? { state: "named", position: e.position } : { state: "not_named" };
      }),
    })),
  };
}

// ------------------------------------------------------------------------------- rival trend

export interface RivalTrend {
  /** Run dates (UTC), oldest first. */
  dates: string[];
  /** Up to 3 rivals, most named in the latest run first; per run, their share of answers. */
  rivals: { name: string; percents: (number | null)[] }[];
}

/**
 * Rivals over time (Growth and up, docs/TASKS.md GR3): the 3 brands other than yours named most in
 * the latest run, and for every run the share of answered questions that named each, whole
 * percent. Null where a run did not list that brand (the stored list is capped). Brand names and
 * counts only, as stored; nothing here asks a model.
 */
export function rivalTrend(runs: readonly AuditRun[]): RivalTrend {
  const ordered = [...runs].sort((a, b) => a.runAt.getTime() - b.runAt.getTime());
  const latest = ordered[ordered.length - 1];
  if (ordered.length < 2 || !latest) return { dates: [], rivals: [] };
  const top = latest.brands
    .filter((b) => !b.isYou && b.answers > 0)
    .sort((a, b) => b.answers - a.answers || a.name.localeCompare(b.name))
    .slice(0, 3)
    .map((b) => b.name);
  return {
    dates: ordered.map((r) => r.runAt.toISOString().slice(0, 10)),
    rivals: top.map((name) => ({
      name,
      percents: ordered.map((r) => {
        const b = r.brands.find((x) => !x.isYou && x.name === name);
        if (b) return Math.round((b.answers / r.asked) * 100);
        // Missing from a full (capped) list is unknown; missing from a short list is zero.
        return r.brands.length >= MAX_BRANDS_LISTED ? null : 0;
      }),
    })),
  };
}

// ------------------------------------------------------------------------------------- bundle

export interface Insights {
  trend: TrendPoint[];
  sources: SourceBreakdown;
  position: PositionSummary;
  gaps: CompetitorGaps;
  history: QuestionHistory | null;
}

export function buildInsights(
  report: AuditReport,
  ownDomain: string,
  runs: readonly AuditRun[],
): Insights {
  return {
    trend: trendPoints(runs),
    sources: sourceBreakdown(report, ownDomain),
    position: positionSummary(report),
    gaps: competitorGaps(report),
    history: questionHistory(report, runs),
  };
}
