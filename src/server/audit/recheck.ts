import type { Llm } from "@/server/llm/llm";
import { LlmCapError, LlmRefusalError, LlmSchemaError, searchCostUsd } from "@/server/llm/llm";
import type { SpendCaps } from "@/server/llm/llm";
import type { BatchClient, BatchItemResult, Clock, UsageStore } from "@/server/llm/ports";
import {
  ENGINE_ID,
  ENGINE_MODEL,
  MAX_ANSWER_TOKENS,
  MAX_SEARCHES,
  engineRequest,
} from "./claude-engine";
import { extractBrands } from "./extract";
import { MIN_ANSWERED } from "./run";
import { buildReport } from "./rules";

/**
 * The weekly re-run of a claimed audit (docs/TASKS.md G5; docs/PAID-FIX.md section 3). Three steps,
 * all driven from the existing daily cron route:
 *
 *   1. Who is due: an owner whose subscription is active (the database says so) and whose last run
 *      or attempt is 7 or more days old. A failed or expired attempt is that week's try, with one
 *      retry the next week; after two in a row it waits 28 days. One item per owner and UTC day.
 *   2. Submit: the day's queued runs go to Anthropic's Message Batches API as one batch, each
 *      question asked once with exactly the first audit's model, system text and limits. Each run
 *      first holds its estimated spend against a share of LLM_DAILY_USD_CAP (so a weekly batch can
 *      never starve paying users) and stops cleanly when the share is used.
 *   3. Collect: on a later tick, the ended batch's answers are settled into llm_usage at the batch
 *      price (tokens halved, searches at list price), the brands are read, and one run row is
 *      written. A batch with too few answers, or an expired one, writes nothing: history is
 *      untouched.
 *
 * The first free audit and the claim path stay on the synchronous engine. The answer cache is not
 * used: a re-run asks every question again. A run stores counts and brand names, never an answer.
 */

export const RECHECK_AFTER_DAYS = 7;
/** After two failed attempts in a row, the next try waits this long. */
export const FAILURE_COOLDOWN_DAYS = 28;
const DUE_SLACK_MS = 12 * 3_600_000;
/** The batch holds its spend this long: batches end within 24 hours, with room for a late tick. */
const LEASE_SECONDS = 3 * 86_400;
const DAY_MS = 86_400_000;
/** The same cautious estimate the single search uses: search results are read as input tokens. */
const SEARCH_INPUT_TOKENS_PER_SEARCH = 25_000;

export type RecheckTrigger = "first_paid" | "weekly";

export interface RecheckCandidate {
  auditId: string;
  ownerId: string;
  lastRunAt: Date | null;
  lastAttemptAt: Date | null;
  /** Failed or expired attempts since the last success. */
  failedStreak: number;
  /** An item is already queued or submitted. */
  openItem: boolean;
  /** Days between checks for the owner's plan: 7, or 3 for Growth and up (GR2). Absent means 7. */
  everyDays?: number;
}

export interface QueuedRun {
  queueId: string;
  auditId: string;
  ownerId: string;
  trigger: RecheckTrigger;
  brand: string;
  domain: string;
  questions: string[];
}

export interface SubmittedItem {
  queueId: string;
  auditId: string;
  ownerId: string;
  trigger: RecheckTrigger;
  brand: string;
  domain: string;
  batchId: string;
  /** Null once the spend is settled (or if none was held). */
  reservationId: string | null;
  submittedAt: Date;
}

export interface NewRun {
  auditId: string;
  ownerId: string;
  queueId: string;
  runAt: Date;
  trigger: RecheckTrigger;
  questionsAsked: number;
  questionsWhereNamed: number;
  /** Brand names and how many answers named each. Never answer text. */
  brands: { name: string; answers: number; isYou: boolean }[];
  /** Per answered question: its place in the audit's list, named or not, and the place. */
  questions: { i: number; named: boolean; position: number | null }[];
}

export type EnqueueResult = "queued" | "exists" | "not_active" | "no_audit";

/** The queue and the history (tables ai_audit_run_queue and ai_audit_runs). Adapter: supabase-recheck.ts. */
export interface RecheckStore {
  candidates(): Promise<RecheckCandidate[]>;
  enqueue(ownerId: string, trigger: RecheckTrigger, day: string): Promise<EnqueueResult>;
  tidy(now: Date): Promise<number>;
  /** Queued items of owners whose subscription is still active, a first paid run first. */
  ready(now: Date, limit: number): Promise<QueuedRun[]>;
  markSubmitted(items: { queueId: string; reservationId: string }[], now: Date): Promise<void>;
  setBatch(queueIds: string[], batchId: string): Promise<void>;
  /** Back to queued: only for items submitted with no batch id yet. */
  release(queueIds: string[]): Promise<void>;
  submitted(): Promise<SubmittedItem[]>;
  /** The held spend has been settled: forget the reservation. */
  settled(queueId: string): Promise<void>;
  finish(queueId: string, status: "done" | "failed" | "expired", now: Date): Promise<void>;
  /** Idempotent per queue item: false when that item already has its run. */
  insertRun(run: NewRun): Promise<boolean>;
}

export interface RecheckConfig {
  enabled: boolean;
  /** Most owners' runs in one daily batch. */
  maxPerDay: number;
  /** The share of LLM_DAILY_USD_CAP the batch may hold, 0 to 1. */
  dailyShare: number;
}

export interface RecheckDeps {
  store: RecheckStore;
  batch: BatchClient;
  usage: UsageStore;
  /** The model wrapper, for reading brand names out of the answers (task "audit"). */
  llm: Llm;
  caps: SpendCaps;
  config: RecheckConfig;
  clock: Clock;
}

export interface RecheckSummary {
  disabled?: true;
  tidied: number;
  enqueued: number;
  submitted: number;
  capReached: boolean;
  collected: number;
  failed: number;
  expired: number;
  stillRunning: number;
  /** Settled but waiting for a later tick (the spend cap, or the model, was unavailable). */
  waiting: number;
  /** Error class names only. */
  errors: string[];
}

const emptySummary = (): RecheckSummary => ({
  tidied: 0,
  enqueued: 0,
  submitted: 0,
  capReached: false,
  collected: 0,
  failed: 0,
  expired: 0,
  stillRunning: 0,
  waiting: 0,
  errors: [],
});

const errorName = (e: unknown) => (e instanceof Error ? e.name : "UnknownError");
const utcDay = (d: Date) => d.toISOString().slice(0, 10);

// ------------------------------------------------------------------------------------- who is due

/**
 * Whether an owner's claimed audit is due its run: every 7 days (3 for Growth and up), one retry,
 * then 28 days after two failures in a row.
 */
export function isDue(c: RecheckCandidate, now: Date): boolean {
  if (c.openItem) return false;
  const last = Math.max(
    c.lastRunAt?.getTime() ?? -Infinity,
    c.lastAttemptAt?.getTime() ?? -Infinity,
  );
  if (last === -Infinity) return true;
  const waitDays =
    c.failedStreak >= 2 ? FAILURE_COOLDOWN_DAYS : (c.everyDays ?? RECHECK_AFTER_DAYS);
  // 12 hours of slack: the stage that records a run's time drifts by minutes from week to week,
  // and a run a few minutes short of 7 days would otherwise wait another whole day.
  return now.getTime() - last >= waitDays * DAY_MS - DUE_SLACK_MS;
}

async function enqueueDue(deps: RecheckDeps, summary: RecheckSummary): Promise<void> {
  const now = deps.clock.now();
  for (const c of await deps.store.candidates()) {
    if (!isDue(c, now)) continue;
    // One item per owner and UTC day, in the database; a second tick today adds nothing.
    if ((await deps.store.enqueue(c.ownerId, "weekly", utcDay(now))) === "queued")
      summary.enqueued++;
  }
}

// -------------------------------------------------------------------------------------- submit

/** The most a run can cost, held until its results are read: tokens at the batch price, searches at list. */
function reserveFor(questions: readonly string[]): number {
  return questions.reduce(
    (total, question) =>
      total +
      searchCostUsd(
        ENGINE_MODEL,
        {
          inputTokens:
            Math.ceil((question.length + 600) / 3) + SEARCH_INPUT_TOKENS_PER_SEARCH * MAX_SEARCHES,
          outputTokens: MAX_ANSWER_TOKENS,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
        MAX_SEARCHES,
        true,
      ),
    0,
  );
}

const zeroUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

async function giveBack(deps: RecheckDeps, reservationId: string, now: Date): Promise<void> {
  await deps.usage.finish(reservationId, {
    productId: null,
    task: "audit",
    model: ENGINE_MODEL,
    ...zeroUsage,
    costUsd: 0,
    at: now,
  });
}

export async function submitQueued(
  deps: RecheckDeps,
  summary: RecheckSummary = emptySummary(),
): Promise<RecheckSummary> {
  const now = deps.clock.now();
  const ready = await deps.store.ready(now, deps.config.maxPerDay);
  const accepted: { run: QueuedRun; reservationId: string }[] = [];

  for (const run of ready) {
    const questions = run.questions.filter((q) => typeof q === "string" && q.trim() !== "");
    if (questions.length === 0) {
      await deps.store.finish(run.queueId, "failed", now);
      summary.failed++;
      continue;
    }
    // A share of the day's cap, not all of it: other callers keep the full LLM_DAILY_USD_CAP, so
    // once the whole day's spend reaches this share, the batch stops and the rest wait.
    const begun = await deps.usage.begin({
      productId: null,
      task: "audit",
      at: now,
      taskDailyCalls: null,
      productMonthlyUsd: deps.caps.productMonthlyUsd,
      dailyUsd: deps.caps.dailyUsd * deps.config.dailyShare,
      reserveUsd: reserveFor(questions),
      leaseSeconds: LEASE_SECONDS,
    });
    if (begun.kind === "refused") {
      summary.capReached = true;
      break;
    }
    accepted.push({ run: { ...run, questions }, reservationId: begun.reservationId });
  }
  if (accepted.length === 0) return summary;

  const ids = accepted.map((a) => a.run.queueId);
  // Claimed first, so a crash after the batch exists never submits the same items twice.
  await deps.store.markSubmitted(
    accepted.map((a) => ({ queueId: a.run.queueId, reservationId: a.reservationId })),
    now,
  );
  try {
    const batch = await deps.batch.submit(
      accepted.flatMap(({ run }) =>
        run.questions.map((question, i) => ({
          customId: `${run.queueId}_${i}`,
          request: engineRequest(question),
        })),
      ),
    );
    await deps.store.setBatch(ids, batch.id);
    summary.submitted += accepted.length;
  } catch (error) {
    // Nothing was submitted: the items go back to the queue and the held spend is given back.
    await deps.store.release(ids).catch(() => undefined);
    for (const a of accepted) await giveBack(deps, a.reservationId, now).catch(() => undefined);
    throw error;
  }
  return summary;
}

// ------------------------------------------------------------------------------------- collect

const answered = (r: BatchItemResult) =>
  r.kind === "succeeded" && r.reply.text.trim() !== "" && r.reply.stopReason !== "refusal";

/** Settle one run's results into llm_usage at the batch price; the reservation is dropped. */
async function settleSpend(
  deps: RecheckDeps,
  item: SubmittedItem,
  results: readonly BatchItemResult[],
  now: Date,
): Promise<void> {
  if (!item.reservationId) return;
  const total = { ...zeroUsage };
  let searches = 0;
  for (const r of results) {
    if (r.kind !== "succeeded") continue;
    total.inputTokens += r.reply.usage.inputTokens;
    total.outputTokens += r.reply.usage.outputTokens;
    total.cacheReadTokens += r.reply.usage.cacheReadTokens;
    total.cacheWriteTokens += r.reply.usage.cacheWriteTokens;
    searches += r.reply.searches;
  }
  await deps.usage.finish(item.reservationId, {
    productId: null,
    task: "audit",
    model: ENGINE_MODEL,
    ...total,
    costUsd: searchCostUsd(ENGINE_MODEL, total, searches, true),
    at: now,
  });
  await deps.store.settled(item.queueId);
}

type Outcome = "collected" | "failed" | "expired" | "waiting";

/**
 * One answer per question place, places 0 to 14 only: a second answer with the same place (a custom
 * id that did not parse falls back to its position, which can collide) is dropped, so the stored
 * per-question list always passes its database check and a run is never lost to it.
 */
export function distinctIndexed<T extends { index: number }>(items: readonly T[]): T[] {
  const seen = new Set<number>();
  return items.filter(({ index }) => {
    if (index < 0 || index > 14 || seen.has(index)) return false;
    seen.add(index);
    return true;
  });
}

async function collectOne(
  deps: RecheckDeps,
  item: SubmittedItem,
  results: readonly BatchItemResult[],
): Promise<Outcome> {
  const now = deps.clock.now();
  await settleSpend(deps, item, results, now);

  const indexed = results
    .map((r, i) => {
      const n = Number(r.customId.slice(r.customId.lastIndexOf("_") + 1));
      return { r, index: Number.isInteger(n) ? n : i };
    })
    .filter(({ r }) => answered(r));
  const good = distinctIndexed(indexed);
  if (good.length < MIN_ANSWERED) {
    const allExpired = results.length > 0 && results.every((r) => r.kind === "expired");
    await deps.store.finish(item.queueId, allExpired ? "expired" : "failed", now);
    return allExpired ? "expired" : "failed";
  }

  let brands: Map<number, string[]>;
  try {
    brands = await extractBrands(
      deps.llm,
      good.map(({ r, index }) => ({
        id: index,
        text: r.kind === "succeeded" ? r.reply.text : "",
      })),
    );
  } catch (error) {
    // The spend is settled. A cap or an outage waits for a later tick; a model that cannot read
    // the answers fails the attempt.
    if (error instanceof LlmSchemaError || error instanceof LlmRefusalError) {
      await deps.store.finish(item.queueId, "failed", now);
      return "failed";
    }
    if (error instanceof LlmCapError) return "waiting";
    throw error;
  }

  // The report builder counts brands the way the first audit does, and nothing else is kept.
  const answeredItems = good.filter(({ index }) => brands.has(index));
  const report = buildReport({
    engine: ENGINE_ID,
    brand: item.brand,
    domain: item.domain,
    now: item.submittedAt,
    items: answeredItems.map(({ index }) => ({
      question: `Question ${index + 1}`,
      answer: { brands: brands.get(index) ?? [], citations: [], askedAt: item.submittedAt },
    })),
  });
  if (report.answered < MIN_ANSWERED) {
    await deps.store.finish(item.queueId, "failed", now);
    return "failed";
  }
  await deps.store.insertRun({
    auditId: item.auditId,
    ownerId: item.ownerId,
    queueId: item.queueId,
    runAt: item.submittedAt,
    trigger: item.trigger,
    questionsAsked: report.answered,
    questionsWhereNamed: report.brandNamedIn,
    brands: report.brands,
    // report.perQuestion follows answeredItems, so its place gives the question's index.
    questions: report.perQuestion
      .map((q, j) => ({ q, index: answeredItems[j]!.index }))
      .filter(({ q, index }) => q.answered && index >= 0 && index <= 14)
      .map(({ q, index }) => {
        const place = q.brands.indexOf(item.brand) + 1;
        return {
          i: index,
          named: q.youNamed,
          position: q.youNamed && place >= 1 && place <= 6 ? place : null,
        };
      }),
  });
  await deps.store.finish(item.queueId, "done", now);
  return "collected";
}

const queueIdOf = (customId: string) => customId.slice(0, customId.lastIndexOf("_"));

export async function collectBatches(
  deps: RecheckDeps,
  summary: RecheckSummary = emptySummary(),
): Promise<RecheckSummary> {
  const items = await deps.store.submitted();
  const byBatch = new Map<string, SubmittedItem[]>();
  for (const item of items) byBatch.set(item.batchId, [...(byBatch.get(item.batchId) ?? []), item]);

  for (const [batchId, batchItems] of byBatch) {
    try {
      if ((await deps.batch.state(batchId)) !== "ended") {
        summary.stillRunning += batchItems.length;
        continue;
      }
      const results = await deps.batch.results(batchId);
      for (const item of batchItems) {
        try {
          const own = results.filter((r) => queueIdOf(r.customId) === item.queueId);
          const outcome = await collectOne(deps, item, own);
          if (outcome === "collected") summary.collected++;
          else if (outcome === "failed") summary.failed++;
          else if (outcome === "expired") summary.expired++;
          else summary.waiting++;
        } catch (error) {
          summary.errors.push(errorName(error));
        }
      }
    } catch (error) {
      summary.errors.push(errorName(error));
    }
  }
  return summary;
}

// ---------------------------------------------------------------------------------------- tick

/**
 * What the daily cron does for the weekly check, in order: tidy stuck items, collect finished
 * batches (which frees their held spend), queue the owners who are due, submit the day's batch.
 * A stage that fails is counted by error class and the next stage still runs. Off unless
 * AUDIT_RECHECK_ENABLED is on.
 */
export async function recheckTick(deps: RecheckDeps): Promise<RecheckSummary> {
  const summary = emptySummary();
  if (!deps.config.enabled) return { ...summary, disabled: true };
  const stage = async (run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (error) {
      summary.errors.push(errorName(error));
    }
  };
  await stage(async () => {
    summary.tidied = await deps.store.tidy(deps.clock.now());
  });
  await stage(() => collectBatches(deps, summary));
  await stage(() => enqueueDue(deps, summary));
  await stage(() => submitQueued(deps, summary));
  return summary;
}
