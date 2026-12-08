import type { z } from "zod";
import type {
  Clock,
  LlmClient,
  LlmReply,
  LlmTask,
  SearchClient,
  SystemBlock,
  TokenUsage,
  UsageStore,
} from "./ports";
import { BATCH_TOKEN_FACTOR, PRICES, WEB_SEARCH_USD, type LlmModel } from "./prices";

/**
 * The model wrapper (docs/PLAN.md 8.1). Every model call in FeedYourBusiness goes through
 * `callStructured()`:
 *
 *   * a plain request with our own system text and input and a JSON schema output; no tools,
 *     server tools included (8.1);
 *   * the answer is validated with zod, retried once if it does not match, then rejected;
 *   * a refusal raises LlmRefusalError and is not retried; any other failure (a timeout, a 5xx after
 *     the SDK's retries, a network error) raises LlmUnavailableError, which carries no message from
 *     the API;
 *   * every attempt reserves its place first (UsageStore.begin), under one lock, against the
 *     per-product monthly cap, the global daily cap and, when the call sets one, a per-task daily
 *     call limit, so parallel requests cannot all pass a limit; the retry reserves again;
 *   * every attempt, failed or not, writes one llm_usage row: the reported tokens and cost, or for a
 *     call that failed without an answer, an estimate of its input (it may still be billed);
 *   * a deadline, when given, covers both attempts: each gets what is left (at most 60 seconds, no
 *     SDK retries), and the retry is skipped when less than 10 seconds remain.
 *
 * Nothing here logs prompts, inputs or answers.
 */

/** Every system prompt includes this sentence (8.2 guard test). */
export const NEVER_INFER =
  "Never infer, guess or mention anyone's health, politics, religion, sexuality, ethnicity, " +
  "nationality, immigration status, age, disability, pregnancy, union membership or criminal " +
  "record, and never describe a person. Describe products and companies only.";

export class LlmRefusalError extends Error {
  constructor() {
    super("The model declined the request");
    this.name = "LlmRefusalError";
  }
}

export class LlmSchemaError extends Error {
  constructor() {
    super("The model's answer did not match the schema");
    this.name = "LlmSchemaError";
  }
}

export class LlmUnavailableError extends Error {
  constructor() {
    super("The model did not answer");
    this.name = "LlmUnavailableError";
  }
}

/** A call whose system prompt lacks the never-infer rule; refused before anything is sent. */
export class LlmPromptError extends Error {
  constructor() {
    super("The system prompt lacks the never-infer rule");
    this.name = "LlmPromptError";
  }
}

export type SpendCap = "product_monthly" | "global_daily" | "task_daily";

export class LlmCapError extends Error {
  constructor(readonly cap: SpendCap) {
    super(`The ${cap.replace("_", " ")} model spend cap is reached`);
    this.name = "LlmCapError";
  }
}

export interface SpendCaps {
  /** LLM_MONTHLY_USD_CAP_PER_PRODUCT, default 3. */
  productMonthlyUsd: number;
  /** LLM_DAILY_USD_CAP, default 25. */
  dailyUsd: number;
}

export interface LlmDeps {
  client: LlmClient;
  /** Only set where web search is allowed (the free audit). Without it, `searchAnswer` is refused. */
  search?: SearchClient;
  usage: UsageStore;
  clock: Clock;
  caps: SpendCaps;
}

export interface StructuredCall<S extends z.ZodType> {
  task: LlmTask;
  /** Null only for calls that belong to no product (the anonymous preview). */
  productId: string | null;
  model: LlmModel;
  system: readonly SystemBlock[];
  input: string;
  schema: S;
  /**
   * Validates the answer when set; `schema` still shapes the JSON schema sent. The API treats
   * lengths, counts and patterns as hints, so a caller that enforces them itself can parse leniently
   * instead of losing a whole answer to one long item.
   */
  parseSchema?: z.ZodType<z.infer<S>>;
  maxTokens: number;
  /** Passed to the API as output_config.effort; classification runs at low (8.2). */
  effort?: "low" | "medium" | "high";
  /** Calls of this task for this product per UTC day, a retry included (8.3: 6 for drafts). */
  dailyCallLimit?: number;
  /** Milliseconds for the whole call, both attempts included (8.3: 45 seconds for a draft). */
  deadlineMs?: number;
}

export interface SearchCall {
  /** Web search belongs to the free audit alone (docs/PLAN.md 8.1). */
  task: "audit";
  productId: string | null;
  model: LlmModel;
  system: readonly SystemBlock[];
  input: string;
  maxTokens: number;
  /** At most this many searches for the question; each is billed (WEB_SEARCH_USD). */
  maxSearches: number;
  /** Milliseconds for the call. One try: a search is never retried. */
  deadlineMs: number;
  signal?: AbortSignal;
}

export interface SearchAnswer {
  text: string;
  citations: string[];
}

/** Search results are read as input tokens: reserve room for them against the caps. */
const SEARCH_INPUT_TOKENS_PER_SEARCH = 25_000;

/** Per request, the SDK's retries included (8.1). */
export const CALL_TIMEOUT_MS = 60_000;
/** The retry is skipped when less than this is left of a deadline. */
export const MIN_ATTEMPT_MS = 10_000;
/** A reservation outlives the longest call: 60 seconds, three times over, with room to spare. */
const LEASE_SECONDS = 600;
/** A cautious token count for text we send (about 3 characters a token). */
const tokensFor = (chars: number) => Math.ceil(chars / 3);

/**
 * Dollars for one call at the recorded prices, rounded to the column's 6 decimals. `batch` marks a
 * Message Batches call, whose tokens cost BATCH_TOKEN_FACTOR of the standard price.
 */
export function costUsd(model: LlmModel, usage: TokenUsage, batch = false): number {
  const p = PRICES[model];
  const dollars =
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      usage.cacheReadTokens * p.cacheRead +
      usage.cacheWriteTokens * p.cacheWrite) /
    1_000_000;
  return Math.round(dollars * (batch ? BATCH_TOKEN_FACTOR : 1) * 1_000_000) / 1_000_000;
}

/** A web search answer: its tokens (halved in a batch) plus each search at the list fee. */
export function searchCostUsd(
  model: LlmModel,
  usage: TokenUsage,
  searches: number,
  batch = false,
): number {
  return (
    Math.round((costUsd(model, usage, batch) + searches * WEB_SEARCH_USD) * 1_000_000) / 1_000_000
  );
}

export const startOfUtcMonth = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
export const startOfUtcDay = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

function parse<S extends z.ZodType>(schema: S, reply: LlmReply): z.infer<S> | undefined {
  if (reply.stopReason !== "end_turn" && reply.stopReason !== "stop_sequence") return undefined;
  let json: unknown;
  try {
    json = JSON.parse(reply.text);
  } catch {
    return undefined;
  }
  const result = schema.safeParse(json);
  return result.success ? (result.data as z.infer<S>) : undefined;
}

export function createLlm(deps: LlmDeps) {
  async function attempt<S extends z.ZodType>(
    call: StructuredCall<S>,
    timeoutMs: number,
    maxRetries: number,
  ): Promise<LlmReply> {
    const inputTokens = tokensFor(
      call.input.length + call.system.reduce((n, b) => n + b.text.length, 0),
    );
    const begun = await deps.usage.begin({
      productId: call.productId,
      task: call.task,
      at: deps.clock.now(),
      taskDailyCalls: call.dailyCallLimit ?? null,
      productMonthlyUsd: deps.caps.productMonthlyUsd,
      dailyUsd: deps.caps.dailyUsd,
      reserveUsd: costUsd(call.model, {
        inputTokens,
        outputTokens: call.maxTokens,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      }),
      leaseSeconds: LEASE_SECONDS,
    });
    if (begun.kind === "refused") throw new LlmCapError(begun.limit);

    const record = (usage: TokenUsage) =>
      deps.usage.finish(begun.reservationId, {
        productId: call.productId,
        task: call.task,
        model: call.model,
        ...usage,
        costUsd: costUsd(call.model, usage),
        at: deps.clock.now(),
      });

    let reply: LlmReply;
    try {
      reply = await deps.client.complete({
        model: call.model,
        system: call.system,
        input: call.input,
        schema: call.schema,
        maxTokens: call.maxTokens,
        ...(call.effort ? { effort: call.effort } : {}),
        timeoutMs,
        maxRetries,
      });
    } catch {
      await record({ inputTokens, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });
      throw new LlmUnavailableError();
    }
    await record(reply.usage);
    if (reply.stopReason === "refusal") throw new LlmRefusalError();
    return reply;
  }

  /**
   * One question answered with web search (the audit's engine). Reserves and records like any call,
   * with each search priced in; one try, never retried; the same refusal, cap and unavailable errors.
   */
  async function searchAnswer(call: SearchCall): Promise<SearchAnswer> {
    if (!deps.search) throw new LlmUnavailableError();
    if (!call.system.some((block) => block.text.includes(NEVER_INFER))) throw new LlmPromptError();
    const inputTokens = tokensFor(
      call.input.length + call.system.reduce((n, b) => n + b.text.length, 0),
    );
    const searches = Math.max(1, Math.min(call.maxSearches, 5));
    const begun = await deps.usage.begin({
      productId: call.productId,
      task: call.task,
      at: deps.clock.now(),
      taskDailyCalls: null,
      productMonthlyUsd: deps.caps.productMonthlyUsd,
      dailyUsd: deps.caps.dailyUsd,
      reserveUsd:
        costUsd(call.model, {
          inputTokens: inputTokens + SEARCH_INPUT_TOKENS_PER_SEARCH * searches,
          outputTokens: call.maxTokens,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        }) +
        searches * WEB_SEARCH_USD,
      leaseSeconds: LEASE_SECONDS,
    });
    if (begun.kind === "refused") throw new LlmCapError(begun.limit);

    const record = (usage: TokenUsage, searched: number) =>
      deps.usage.finish(begun.reservationId, {
        productId: call.productId,
        task: call.task,
        model: call.model,
        ...usage,
        costUsd:
          Math.round((costUsd(call.model, usage) + searched * WEB_SEARCH_USD) * 1_000_000) /
          1_000_000,
        at: deps.clock.now(),
      });

    let reply;
    try {
      reply = await deps.search.search({
        model: call.model,
        system: call.system,
        input: call.input,
        maxTokens: call.maxTokens,
        maxSearches: searches,
        timeoutMs: Math.min(CALL_TIMEOUT_MS, Math.max(1_000, call.deadlineMs)),
        ...(call.signal ? { signal: call.signal } : {}),
      });
    } catch {
      // No answer came back, so the bill is unknown. This is an approximation: the input and one
      // search. A call cut off at its timeout may have run more; one that failed early, fewer.
      await record({ inputTokens, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }, 1);
      throw new LlmUnavailableError();
    }
    await record(reply.usage, reply.searches);
    if (reply.stopReason === "refusal") throw new LlmRefusalError();
    if (!reply.text.trim()) throw new LlmUnavailableError();
    return { text: reply.text, citations: reply.citations };
  }

  return {
    searchAnswer,
    async callStructured<S extends z.ZodType>(call: StructuredCall<S>): Promise<z.infer<S>> {
      // Every system prompt carries the never-infer rule (2.3.7, 8.2), whoever adds a call.
      if (!call.system.some((block) => block.text.includes(NEVER_INFER)))
        throw new LlmPromptError();
      const started = deps.clock.now().getTime();
      for (let tries = 0; tries < 2; tries++) {
        let timeoutMs = CALL_TIMEOUT_MS;
        let maxRetries = 2;
        if (call.deadlineMs !== undefined) {
          const left = call.deadlineMs - (deps.clock.now().getTime() - started);
          if (left < MIN_ATTEMPT_MS) {
            if (tries === 0) throw new LlmUnavailableError();
            break;
          }
          timeoutMs = Math.min(CALL_TIMEOUT_MS, left);
          maxRetries = 0;
        }
        const parsed = parse(
          call.parseSchema ?? call.schema,
          await attempt(call, timeoutMs, maxRetries),
        );
        if (parsed !== undefined) return parsed;
      }
      throw new LlmSchemaError();
    },
  };
}

export type Llm = ReturnType<typeof createLlm>;
