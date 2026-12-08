import type { z } from "zod";
import type { LlmModel } from "./prices";

/**
 * Ports for the model wrapper. The wrapper depends on these, not on the Anthropic SDK or
 * Supabase, so it is tested with in-memory fakes (./fakes.ts) and never calls the API in tests.
 */

export type LlmTask = "draft" | "classify" | "synthesize" | "preview" | "reply" | "audit";

export interface SystemBlock {
  text: string;
  /** Stable text marked for prompt caching (`cache_control: { type: "ephemeral" }`). */
  cache?: boolean;
}

/** One plain request: our own system text and input, a JSON schema output, and no tools. */
export interface LlmRequest {
  model: LlmModel;
  system: readonly SystemBlock[];
  input: string;
  schema: z.ZodType;
  maxTokens: number;
  /** output_config.effort: how much the model thinks before answering (default: the model's). */
  effort?: "low" | "medium" | "high";
  /** For each try of this request; the SDK's retries each get this long again (maxRetries). */
  timeoutMs: number;
  /** The SDK's retries of 429 and 5xx: 2 normally, 0 when a deadline leaves no room. */
  maxRetries: number;
}

/**
 * The one server tool we allow (docs/PLAN.md 8.1, changed 6 Dec 2026 on the founder's say): Anthropic's
 * web search, for the free audit's answer engine only. A plain question in, an answer and the links
 * it cited out; no JSON schema, no other tool.
 */
export interface SearchRequest {
  model: LlmModel;
  system: readonly SystemBlock[];
  input: string;
  maxTokens: number;
  /** The most searches the model may run for this one question. */
  maxSearches: number;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface SearchReply {
  stopReason: string;
  text: string;
  /** Links the answer cited (or, when it cited none, the pages the search returned). */
  citations: string[];
  /** Searches the API ran and bills. */
  searches: number;
  usage: TokenUsage;
}

export interface SearchClient {
  search(request: SearchRequest): Promise<SearchReply>;
}

/** One question of a batch: the same request as a single search, under a custom id. */
export interface BatchItem {
  /** 1 to 64 letters, digits, hyphens and underscores; matches a result to its request. */
  customId: string;
  request: Pick<SearchRequest, "model" | "system" | "input" | "maxTokens" | "maxSearches">;
}

export type BatchItemResult =
  | { customId: string; kind: "succeeded"; reply: SearchReply }
  /** No answer: the request errored, was canceled or expired. Never carries the API's message. */
  | { customId: string; kind: "errored" | "canceled" | "expired" };

/**
 * Anthropic's Message Batches (docs/PLAN.md 8.1, G5): many web-search questions submitted at once,
 * answered within 24 hours at half the token price. Used for the scheduled audit re-runs alone.
 */
export interface BatchClient {
  /** Submit the items as one batch; the batch id. */
  submit(items: readonly BatchItem[]): Promise<{ id: string }>;
  /** "ended" once every request has a result; a batch being canceled is still in progress. */
  state(batchId: string): Promise<"in_progress" | "ended">;
  /** Every request's result, in any order, for an ended batch. */
  results(batchId: string): Promise<BatchItemResult[]>;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface LlmReply {
  /** The API's stop_reason: "end_turn", "max_tokens", "refusal" and the rest. */
  stopReason: string;
  /** The JSON text of the answer. */
  text: string;
  usage: TokenUsage;
}

export interface LlmClient {
  complete(request: LlmRequest): Promise<LlmReply>;
}

export interface UsageRow extends TokenUsage {
  productId: string | null;
  task: LlmTask;
  model: LlmModel;
  costUsd: number;
  at: Date;
}

export interface UsageSince {
  calls: number;
  costUsd: number;
}

export interface BeginCall {
  productId: string | null;
  task: LlmTask;
  at: Date;
  /** Calls of this task for this product per UTC day, or null for no such limit. */
  taskDailyCalls: number | null;
  productMonthlyUsd: number;
  dailyUsd: number;
  /** The most the call can cost, held against the caps until it ends. */
  reserveUsd: number;
  /** How long the reservation holds if the call never ends (a crash). */
  leaseSeconds: number;
}

export type BeginResult =
  | { kind: "ok"; reservationId: string }
  | { kind: "refused"; limit: "task_daily" | "product_monthly" | "global_daily" };

/**
 * llm_usage and its reservations (docs/PLAN.md 8.1). `begin` counts, checks and reserves under one
 * lock, so parallel calls cannot all pass a limit; `finish` writes the usage row and drops the
 * reservation together.
 */
export interface UsageStore {
  begin(call: BeginCall): Promise<BeginResult>;
  finish(reservationId: string, row: UsageRow): Promise<void>;
  /** Calls and dollars since `since`, for one product (or all when null), one task (or all). */
  usageSince(productId: string | null, since: Date, task?: LlmTask): Promise<UsageSince>;
}

export interface Clock {
  now(): Date;
}
