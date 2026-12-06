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
const DEFAULT_DEADLINE_MS = 40_000;
const DEFAULT_CONCURRENCY = 4;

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
  deadlineMs?: number;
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
    const deadline = deps.deadlineMs ?? DEFAULT_DEADLINE_MS;
    const todo = row.questions.map((_, i) => i).filter((i) => !cached.has(hashes[i]!));
    let next = 0;
    const worker = async () => {
      for (;;) {
        const i = todo[next++];
        if (i === undefined || deps.nowMs() - start >= deadline) return;
        try {
          const answer = await deps.engine.ask(row.questions[i]!);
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

    const answered = cached.size + fresh.size;
    if (answered < MIN_ANSWERED) {
      await deps.store.fail(token);
      return "failed";
    }

    const ids = [...fresh.keys()];
    const brandsById = await extractBrands(
      deps.llm,
      ids.map((i) => ({ id: i, text: fresh.get(i)!.text })),
    );

    const items = row.questions.map((question, i) => {
      const hit: CachedAnswer | undefined = cached.get(hashes[i]!);
      const got = fresh.get(i);
      const answer: AnsweredQuestion | null = hit
        ? hit
        : got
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
    await deps.store.finish(token, report, now);

    if (deps.mailer) {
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
