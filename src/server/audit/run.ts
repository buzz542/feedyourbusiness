import { renderAuditReport } from "../../../emails/audit-report";
import type { Mailer } from "@/server/billing/trial-reminders";
import type { Llm } from "@/server/llm/llm";
import type { Clock } from "@/server/llm/ports";
import { extractBrands } from "./extract";
import type { AnswerEngine, AuditStore, CachedAnswer } from "./ports";
import {
  formatRunDate,
  buildReport,
  cleanCitations,
  questionHash,
  type AnsweredQuestion,
} from "./rules";

/**
 * Running one audit. The visitor's questions go to the engine exactly as written; what comes back is
 * read for brand names and cited links, and only those are kept. Nothing in here can fetch a page:
 * there is no fetch in its dependencies, so a cited link, Reddit included, is only ever shown.
 */

export const CACHE_DAYS = 7;
/** Fewer answers than this is not a report: the audit fails and says so. */
export const MIN_ANSWERED = 5;
/** The page may run 60 seconds: asking stops at 35, which leaves 20 for reading answers and saving. */
const DEFAULT_TOTAL_MS = 55_000;
const RESERVE_MS = 20_000;
const DEFAULT_ASK_TIMEOUT_MS = 20_000;
const DEFAULT_CONCURRENCY = 5;
const MIN_READ_MS = 5_000;
const MAX_READ_MS = 15_000;

/** Stop waiting for a call that ignores its abort signal. */
async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      const error = new Error("The engine took too long");
      error.name = "AskTimeoutError";
      reject(error);
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}

export interface RunDeps {
  engine: AnswerEngine;
  llm: Llm;
  store: AuditStore;
  /** Null when email is not configured: the report is still saved and shown. */
  mailer: Mailer | null;
  clock: Clock;
  /** Milliseconds, injected so a test can spend the deadline. */
  nowMs: () => number;
  appUrl: string;
  /** False when the audit's own daily spend is used up; checked before a run starts. */
  maySpend: () => Promise<boolean>;
  /** Whole run, milliseconds. Asking stops 20 seconds before it. */
  totalMs?: number;
  /** One engine call, milliseconds. */
  askTimeoutMs?: number;
  concurrency?: number;
}

export type RunOutcome = "done" | "failed" | "not_running";

const errorName = (e: unknown) => (e instanceof Error ? e.name : "UnknownError");

/** The audit must already be claimed (running). Returns what happened; never throws. */
export async function runAudit(deps: RunDeps, token: string): Promise<RunOutcome> {
  const row = await deps.store.load(token).catch(() => null);
  if (!row || row.status !== "running" || !row.brand) return "not_running";

  try {
    const now = deps.clock.now();
    const hashes = row.questions.map(questionHash);
    const since = new Date(now.getTime() - CACHE_DAYS * 86_400_000);
    const cached = await deps.store.cacheGet(hashes, deps.engine.id, since);

    // Ask what the cache does not hold, a few at a time, until the time budget is spent.
    const fresh = new Map<number, { text: string; citations: string[] }>();
    const start = deps.nowMs();
    const total = deps.totalMs ?? DEFAULT_TOTAL_MS;
    const askUntil = Math.max(0, total - RESERVE_MS);
    const askTimeout = deps.askTimeoutMs ?? DEFAULT_ASK_TIMEOUT_MS;
    const todo = row.questions.map((_, i) => i).filter((i) => !cached.has(hashes[i]!));
    let next = 0;
    const worker = async () => {
      for (;;) {
        const i = todo[next++];
        if (i === undefined) return;
        const left = askUntil - (deps.nowMs() - start);
        if (left <= 0) return;
        try {
          const answer = await withTimeout(Math.min(askTimeout, left), (signal) =>
            deps.engine.ask(row.questions[i]!, signal),
          );
          const citations = cleanCitations(answer.citations);
          if (answer.text.trim() || citations.length)
            fresh.set(i, { text: answer.text, citations });
        } catch (error) {
          console.error(`[audit] engine failed: ${errorName(error)}`);
        }
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(deps.concurrency ?? DEFAULT_CONCURRENCY, todo.length) },
        worker,
      ),
    );

    if (cached.size + fresh.size < MIN_ANSWERED) {
      await deps.store.fail(token);
      return "failed";
    }

    // Answers the model did not read are unanswered: shown as such, never cached as "named no one".
    const readMs = Math.max(
      MIN_READ_MS,
      Math.min(MAX_READ_MS, total - (deps.nowMs() - start) - 5_000),
    );
    const brandsById = await extractBrands(
      deps.llm,
      [...fresh.keys()].map((i) => ({ id: i, text: fresh.get(i)!.text })),
      readMs,
    );
    const ids = [...fresh.keys()].filter((i) => brandsById.has(i));
    if (cached.size + ids.length < MIN_ANSWERED) {
      await deps.store.fail(token);
      return "failed";
    }

    const items = row.questions.map((question, i) => {
      const hit: CachedAnswer | undefined = cached.get(hashes[i]!);
      const got = fresh.get(i);
      // A cached answer is cleaned again: rows written before a tighter rule may hold a link it drops.
      const answer: AnsweredQuestion | null = hit
        ? { ...hit, citations: cleanCitations(hit.citations) }
        : got && brandsById.has(i)
          ? { brands: brandsById.get(i) ?? [], citations: got.citations, askedAt: now }
          : null;
      return { question, answer };
    });

    await deps.store.cachePut(
      deps.engine.id,
      ids.map((i) => ({
        hash: hashes[i]!,
        brands: brandsById.get(i) ?? [],
        citations: fresh.get(i)!.citations,
        askedAt: now,
      })),
    );

    const report = buildReport({
      engine: deps.engine.id,
      brand: row.brand,
      domain: row.domain,
      items,
      now,
    });
    // A visitor who deleted the audit mid-run gets nothing: no row, no report, no email.
    const saved = await deps.store.finish(token, report, now);
    if (!saved) return "not_running";

    if (deps.mailer && row.email) {
      const email = renderAuditReport({
        brand: report.brand,
        reportUrl: `${deps.appUrl.replace(/\/$/, "")}/ai-audit/${token}`,
        runDateText: formatRunDate(report.runDate),
        named: report.brandNamedIn,
        answered: report.answered,
      });
      await deps.mailer
        .send({ to: row.email, ...email, idempotencyKey: `ai-audit:${token.slice(0, 32)}` })
        .catch((error) => console.error(`[audit] email failed: ${errorName(error)}`));
    }
    return "done";
  } catch (error) {
    console.error(`[audit] run failed: ${errorName(error)}`);
    await deps.store.fail(token).catch(() => undefined);
    return "failed";
  }
}
