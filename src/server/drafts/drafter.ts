import { z } from "zod";
import {
  LlmCapError,
  LlmRefusalError,
  LlmSchemaError,
  LlmUnavailableError,
  type Llm,
} from "@/server/llm/llm";
import { quotes } from "@/server/classify/classifier";
import { REPLY_SYSTEM, replyInput } from "./prompt";
import {
  assemble,
  canDraft,
  checkDraft,
  openingOf,
  tooSimilar,
  trimToFit,
  wordCount,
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
  /** The user's sent texts, then drafts, since a date, newest first within each. */
  recentTexts(productId: string, since: Date): Promise<string[]>;
  /** Dollars this product's suggestions cost since a date (llm_usage, task reply). */
  replySpend(productId: string, since: Date): Promise<number>;
  /** insert_reply_draft: the new id, or null when the cap was reached meanwhile. */
  insert(productPostId: string, text: string, cap: number, now: Date): Promise<string | null>;
}

export type DraftResult =
  | { kind: "drafted"; id: string; text: string; similar: boolean }
  | { kind: "write_yourself" }
  | { kind: "cap"; cap: number }
  | { kind: "not_found" }
  | {
      kind: "failed";
      reason: "invalid" | "refusal" | "unavailable" | "spend_cap" | "budget";
    };

const Parts = z.object({ help: z.string(), product_line: z.string() });

const startOfUtcDay = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Tries for a draft that passes every rule: the first, then two more with the failed rule names. */
export const MAX_RULE_TRIES = 3;
/** Below this much of the deadline left, another model call is not started. */
const MIN_LEFT_MS = 10_000;

export function createReplyDrafter(deps: {
  llm: Llm;
  store: DrafterStore;
  clock: { now(): Date };
  cap: number;
  /** Dollars a product may spend on suggestions a month (REPLY_DRAFTS_MONTHLY_USD). */
  monthlyBudgetUsd: number;
}) {
  return async function draft(productPostId: string): Promise<DraftResult> {
    const card = await deps.store.loadCard(productPostId);
    if (!card) return { kind: "not_found" };
    if (!canDraft(card.source)) return { kind: "write_yourself" };
    const platform = card.source;
    const now = deps.clock.now();
    const started = now.getTime();

    if ((await deps.store.draftsToday(card.productId, platform, startOfUtcDay(now))) >= deps.cap)
      return { kind: "cap", cap: deps.cap };

    // Suggestions have their own share of the monthly spend, so they never starve the feed.
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    if ((await deps.store.replySpend(card.productId, monthStart)) >= deps.monthlyBudgetUsd)
      return { kind: "failed", reason: "budget" };

    const recent = await deps.store.recentTexts(
      card.productId,
      new Date(now.getTime() - RECENT_DAYS * 86_400_000),
    );

    /** Every rule the answer breaks, by name. A suggestion that repeats the post's own words would
     * keep a stranger's words past the 7 days a post is kept, in a sent draft. */
    const rulesBroken = (parts: DraftParts): string[] => {
      const problems: string[] = [...checkDraft(parts, platform, card.product.name)];
      if (quotes(assemble(parts), card.excerpt, 7)) problems.push("quotes_post");
      return problems;
    };

    const ask = (input: {
      previousTooSimilar?: string;
      rulesFailed?: readonly string[];
      previousWordCounts?: { help: number; product_line: number; total: number };
    }) => {
      const left = DEADLINE_MS - (deps.clock.now().getTime() - started);
      if (left < MIN_LEFT_MS) throw new LlmUnavailableError();
      return deps.llm.callStructured({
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
          previousTooSimilar: input.previousTooSimilar,
          rulesFailed: input.rulesFailed,
          previousWordCounts: input.previousWordCounts,
        }),
        schema: Parts,
        maxTokens: MAX_TOKENS,
        deadlineMs: left,
        // Three drafts a day per platform's cap, each at most MAX_RULE_TRIES tries plus a second
        // draft for different wording: a hard stop on what one product can spend a day.
        dailyCallLimit: deps.cap * 3 * MAX_RULE_TRIES * 2,
      });
    };

    /** One draft that passes every rule, or null after MAX_RULE_TRIES. Logs rule counts only. */
    const produce = async (previousTooSimilar?: string): Promise<string | null> => {
      const tally = new Map<string, number>();
      let rulesFailed: readonly string[] | undefined;
      let previousWordCounts: { help: number; product_line: number; total: number } | undefined;
      let passed: string | null = null;
      let last: DraftParts | null = null;
      for (let attempt = 0; attempt < MAX_RULE_TRIES && passed === null; attempt++) {
        const answer = await ask({ previousTooSimilar, rulesFailed, previousWordCounts });
        const problems = rulesBroken(answer);
        if (problems.length === 0) passed = assemble(answer);
        for (const problem of problems) tally.set(problem, (tally.get(problem) ?? 0) + 1);
        rulesFailed = problems;
        last = answer;
        previousWordCounts = {
          help: wordCount(answer.help),
          product_line: wordCount(answer.product_line),
          total: wordCount(assemble(answer)),
        };
      }
      // Too long and nothing else: cut it to fit rather than leave the card with no suggestion.
      if (
        passed === null &&
        last &&
        rulesFailed?.length &&
        rulesFailed.every((r) => r === "too_long")
      ) {
        const trimmed = trimToFit(last);
        if (rulesBroken(trimmed).length === 0) passed = assemble(trimmed);
      }
      if (tally.size > 0)
        console.error(
          `[reply] suggestion rules failed: ${[...tally].map(([rule, n]) => `${rule}=${n}`).join(" ")}`,
        );
      return passed;
    };

    let text: string | null;
    let similar = false;
    try {
      text = await produce();
      if (text === null) return { kind: "failed", reason: "invalid" };
      if (tooSimilar(text, recent)) {
        // The first draft is already good: if the second one fails, show it with the warning.
        similar = true;
        try {
          const second = await produce(text);
          if (second !== null) {
            text = second;
            similar = tooSimilar(second, recent);
          }
        } catch {
          /* keep the first draft */
        }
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
