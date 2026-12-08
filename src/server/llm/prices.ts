/**
 * Model prices in US dollars per million tokens (docs/PLAN.md 8.1), recorded 6 Oct 2026 and
 * checked against Anthropic's pricing on 29 Oct 2026. Cache reads are 0.1x input and 5-minute cache
 * writes 1.25x. Haiku 5.5 doubles past 100,000 input tokens; no call here comes near that.
 */
export const PRICES = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
} as const;

/** Anthropic's web search tool, per search, on top of tokens (list price, to be checked on the invoice). */
export const WEB_SEARCH_USD = 0.01;

/**
 * Message Batches bill tokens at half the standard price (Anthropic's batch pricing, checked
 * 8 Dec 2026). Only tokens: the per-search fee is not assumed to be halved, so a batch result's
 * searches are still priced at WEB_SEARCH_USD. Used for the scheduled audit re-runs alone.
 */
export const BATCH_TOKEN_FACTOR = 0.5;

export type LlmModel = keyof typeof PRICES;
