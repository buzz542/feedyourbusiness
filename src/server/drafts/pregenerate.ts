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
const RETRY_WAIT_MS = 30 * 60_000;
const CAP_WAIT_MS = 6 * 3_600_000;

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
      // v2 (13 Dec 2026): the first version's drafts nearly all failed the length rule, so those cards
      // are queued again. A card that already has a draft is skipped by newDraftableCards.
      dedupeKey: `draft_replies:v2:${card.id}`,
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
  /** Whether the product owner's plan includes suggested replies (not Starter). */
  allowed: (productId: string) => Promise<boolean>;
}): JobHandler {
  return async (job, ctx) => {
    const productPostId = job.payload.productPostId;
    if (typeof productPostId !== "string")
      return { status: "done", payload: { result: "invalid" } };
    // A job queued before a downgrade to Starter is dropped, not drafted.
    if (!(job.productId && (await deps.allowed(job.productId))))
      return { status: "done", payload: { result: "not_on_plan" } };
    if (ctx.deadline - ctx.now().getTime() < MIN_DRAFT_MS)
      return { status: "waiting", runAfter: new Date(ctx.now().getTime() + WAIT_MS) };
    const result = await deps.draft(productPostId);
    // A model outage, the global spend cap or today's per-platform cap are not the card's fault:
    // try again later instead of leaving the card without a suggestion.
    if (result.kind === "cap")
      return { status: "waiting", runAfter: new Date(ctx.now().getTime() + CAP_WAIT_MS) };
    if (
      result.kind === "failed" &&
      (result.reason === "unavailable" || result.reason === "spend_cap")
    )
      return { status: "waiting", runAfter: new Date(ctx.now().getTime() + RETRY_WAIT_MS) };
    return {
      status: "done",
      payload: { result: result.kind === "failed" ? result.reason : result.kind },
    };
  };
}

// Seven days, the Reddit and X retention window: cards stored before suggestions were written
// ahead of time get one too, and a card already queued is skipped by its dedupe key.
const WINDOW_MS = 7 * 24 * 3_600_000;

/**
 * The collect job's hook: queue drafts for the cards a product stored in the last day. Nothing is
 * read or queued while `enabled` is false (no model key), so a missing key never piles up jobs
 * that would only fail.
 */
export function createDraftQueue(deps: {
  store: JobStore;
  enabled: () => boolean;
  /** Whether the product owner's plan includes suggested replies (not Starter). */
  allowed: (productId: string) => Promise<boolean>;
  cards: (productId: string, since: Date) => Promise<DraftCardRef[]>;
}) {
  return async (productId: string, now: Date): Promise<number> => {
    if (!deps.enabled()) return 0;
    if (!(await deps.allowed(productId))) return 0;
    const cards = await deps.cards(productId, new Date(now.getTime() - WINDOW_MS));
    return enqueueCardDrafts({ store: deps.store, productId, cards, now });
  };
}
