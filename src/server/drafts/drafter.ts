import { z } from "zod";
import {
  LlmCapError,
  LlmRefusalError,
  LlmSchemaError,
  LlmUnavailableError,
  type Llm,
} from "@/server/llm/llm";
import { REPLY_SYSTEM, replyInput } from "./prompt";
import {
  assemble,
  canDraft,
  checkDraft,
  openingOf,
  tooSimilar,
  type DraftParts,
  type DraftPlatform,
} from "./rules";

/**
 * Suggested replies (the founder, 6 Dec 2026). For one Reply card: refuse Hacker News, check the
 * daily cap, ask the model for help first and a disclosure line, check every rule in code (the
 * wrapper asks once more when an answer breaks one), try once more for new wording when the draft
 * repeats a recent reply, and store it under the cap. FeedYourBusiness never posts anything: the
 * user copies the draft, changes it into their own words and posts it themselves.
 */

export const REPLY_MODEL = "claude-sonnet-5-5" as const;
const MAX_TOKENS = 700;
const DEADLINE_MS = 45_000;
const RECENT_DAYS = 14;
const MAX_OPENINGS = 10;

export interface DraftCard {
  productPostId: string;
  productId: string;
  source: string;
  community: string | null;
  category: string;
  reason: string;
  excerpt: string;
  product: { name: string; oneLiner: string | null; description: string | null };
}

export interface DrafterStore {
  /** The card as the signed-in user may see it (RLS), or null. */
  loadCard(productPostId: string): Promise<DraftCard | null>;
  /** Drafts this product made for this platform since the start of the UTC day. */
  draftsToday(productId: string, platform: DraftPlatform, dayStart: Date): Promise<number>;
  /** The user's drafts and sent texts since a date, newest first. */
  recentTexts(productId: string, since: Date): Promise<string[]>;
  /** insert_reply_draft: the new id, or null when the cap was reached meanwhile. */
  insert(productPostId: string, text: string, cap: number, now: Date): Promise<string | null>;
}

export type DraftResult =
  | { kind: "drafted"; id: string; text: string; similar: boolean }
  | { kind: "write_yourself" }
  | { kind: "cap"; cap: number }
  | { kind: "not_found" }
  | { kind: "failed"; reason: "invalid" | "refusal" | "unavailable" | "spend_cap" };

const Parts = z.object({ help: z.string(), product_line: z.string() });

const startOfUtcDay = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

export function createReplyDrafter(deps: {
  llm: Llm;
  store: DrafterStore;
  clock: { now(): Date };
  cap: number;
}) {
  return async function draft(productPostId: string): Promise<DraftResult> {
    const card = await deps.store.loadCard(productPostId);
    if (!card) return { kind: "not_found" };
    if (!canDraft(card.source)) return { kind: "write_yourself" };
    const platform = card.source;
    const now = deps.clock.now();

    if ((await deps.store.draftsToday(card.productId, platform, startOfUtcDay(now))) >= deps.cap)
      return { kind: "cap", cap: deps.cap };

    const recent = await deps.store.recentTexts(
      card.productId,
      new Date(now.getTime() - RECENT_DAYS * 86_400_000),
    );
    const checked = Parts.superRefine((parts, ctx) => {
      for (const problem of checkDraft(parts, platform, card.product.name))
        ctx.addIssue({ code: "custom", message: problem });
    });

    const ask = (previousTooSimilar?: string) =>
      deps.llm.callStructured({
        task: "reply",
        productId: card.productId,
        model: REPLY_MODEL,
        system: [{ text: REPLY_SYSTEM, cache: true }],
        input: replyInput({
          platform,
          community: card.community,
          category: card.category,
          whyItMatched: card.reason,
          post: card.excerpt,
          product: card.product,
          recentOpenings: recent.slice(0, MAX_OPENINGS).map(openingOf),
          previousTooSimilar,
        }),
        schema: Parts,
        parseSchema: checked as z.ZodType<DraftParts>,
        maxTokens: MAX_TOKENS,
        // Two tries per draft, three platforms: the per-platform cap is the real limit.
        dailyCallLimit: deps.cap * 3 * 4,
        deadlineMs: DEADLINE_MS,
      });

    let text: string;
    let similar = false;
    try {
      text = assemble(await ask());
      if (tooSimilar(text, recent)) {
        const second = assemble(await ask(text));
        similar = tooSimilar(second, recent);
        text = second;
      }
    } catch (error) {
      if (error instanceof LlmSchemaError) return { kind: "failed", reason: "invalid" };
      if (error instanceof LlmRefusalError) return { kind: "failed", reason: "refusal" };
      if (error instanceof LlmCapError) return { kind: "failed", reason: "spend_cap" };
      if (error instanceof LlmUnavailableError) return { kind: "failed", reason: "unavailable" };
      throw error;
    }

    const id = await deps.store.insert(productPostId, text, deps.cap, now);
    if (!id) return { kind: "cap", cap: deps.cap };
    return { kind: "drafted", id, text, similar };
  };
}
