import type { JobHandler, JobStore, NewJob } from "@/server/pipeline/ports";
import { canDraft } from "./rules";
import type { DraftResult } from "./drafter";

/**
 * Pre-generated suggested replies (the founder, 8 Dec 2026): after a collect batch stores cards,
 * one small `draft_replies` job per new draftable card writes its suggestion, so the text is
 * already there when the user opens the Reply tab. One job per card, keyed by the card, so a card
 * is drafted once however many runs see it. Hacker News cards are never queued. A job runs in the
 * jobs runner, one at a time, inside the tick route's time budget; it never starts a draft when
 * less than MIN_DRAFT_MS of that budget is left, and a cap or budget stop ends the job cleanly.
 */

/** A draft may take up to 45 seconds (drafter.ts); this leaves room for the write after it. */
export const MIN_DRAFT_MS = 50_000;

/** A waiting draft job comes back after this, so the runner never claims it again at once. */
const WAIT_MS = 5 * 60_000;

export interface DraftCardRef {
  id: string;
  source: string;
}

/** Queues a draft job for each draftable card. Returns how many jobs were new. */
export async function enqueueCardDrafts(input: {
  store: JobStore;
  productId: string;
  cards: readonly DraftCardRef[];
  now: Date;
}): Promise<number> {
  const jobs: NewJob[] = input.cards
    .filter((card) => canDraft(card.source))
    .map((card) => ({
      kind: "draft_replies" as const,
      productId: input.productId,
      source: card.source,
      dedupeKey: `draft_replies:${card.id}`,
      runAfter: input.now,
      payload: { productPostId: card.id },
    }));
  return jobs.length > 0 ? input.store.enqueue(jobs) : 0;
}

/**
 * The job handler. The result payload keeps the outcome's name only, never a draft's text. Errors
 * propagate, so the runner retries the job (three tries, then it is marked failed).
 */
export function createDraftJobHandler(deps: {
  draft: (productPostId: string) => Promise<DraftResult>;
}): JobHandler {
  return async (job, ctx) => {
    const productPostId = job.payload.productPostId;
    if (typeof productPostId !== "string")
      return { status: "done", payload: { result: "invalid" } };
    if (ctx.deadline - ctx.now().getTime() < MIN_DRAFT_MS)
      return { status: "waiting", runAfter: new Date(ctx.now().getTime() + WAIT_MS) };
    const result = await deps.draft(productPostId);
    return {
      status: "done",
      payload: { result: result.kind === "failed" ? result.reason : result.kind },
    };
  };
}

const DAY_MS = 24 * 3_600_000;

/**
 * The collect job's hook: queue drafts for the cards a product stored in the last day. Nothing is
 * read or queued while `enabled` is false (no model key), so a missing key never piles up jobs
 * that would only fail.
 */
export function createDraftQueue(deps: {
  store: JobStore;
  enabled: () => boolean;
  cards: (productId: string, since: Date) => Promise<DraftCardRef[]>;
}) {
  return async (productId: string, now: Date): Promise<number> => {
    if (!deps.enabled()) return 0;
    const cards = await deps.cards(productId, new Date(now.getTime() - DAY_MS));
    return enqueueCardDrafts({ store: deps.store, productId, cards, now });
  };
}
