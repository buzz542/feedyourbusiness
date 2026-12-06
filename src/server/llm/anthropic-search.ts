import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { createAnthropicSdk, type MessagesApi } from "./anthropic-client";
import type { SearchClient, SearchReply, SearchRequest } from "./ports";

/**
 * The only file that gives a model a tool (docs/PLAN.md 8.1, changed 6 Dec 2026 on the founder's
 * say): Anthropic's web search, used by the free audit's answer engine and by nothing else. It sends
 * one plain question and maps the answer back to text, the links it cited and what was billed. The
 * compliance scan allows exactly this tool type in exactly this file and flags it everywhere else.
 */

export function toSearchParams(request: SearchRequest): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model: request.model,
    max_tokens: request.maxTokens,
    system: request.system.map((block) => ({
      type: "text" as const,
      text: block.text,
      ...(block.cache ? { cache_control: { type: "ephemeral" as const } } : {}),
    })),
    messages: [{ role: "user", content: request.input }],
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: request.maxSearches }],
  };
}

const isUrl = (value: unknown): value is string => typeof value === "string" && value.length > 0;

export function fromSearchMessage(message: Anthropic.Message): SearchReply {
  const text: string[] = [];
  const cited: string[] = [];
  const found: string[] = [];
  let ran = 0;
  for (const block of message.content) {
    if (block.type === "text") {
      text.push(block.text);
      for (const c of block.citations ?? [])
        if (c.type === "web_search_result_location" && isUrl(c.url)) cited.push(c.url);
    } else if (block.type === "server_tool_use" && block.name === "web_search") {
      ran += 1;
    } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
      for (const r of block.content) if (isUrl(r.url)) found.push(r.url);
    }
  }
  const billed = message.usage.server_tool_use?.web_search_requests;
  return {
    stopReason: message.stop_reason === "pause_turn" ? "end_turn" : (message.stop_reason ?? ""),
    text: text.join(""),
    // Pages the answer cited; when it cited none, the pages the search returned.
    citations: [...new Set(cited.length ? cited : found)],
    searches: billed ?? ran,
    usage: {
      inputTokens: message.usage.input_tokens ?? 0,
      outputTokens: message.usage.output_tokens,
      cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
    },
  };
}

export function createAnthropicSearchClient(messages: MessagesApi): SearchClient {
  return {
    async search(request) {
      return fromSearchMessage(
        await messages.create(toSearchParams(request), {
          timeout: request.timeoutMs,
          maxRetries: 0,
          ...(request.signal ? { signal: request.signal } : {}),
        }),
      );
    },
  };
}

/** The wired search client. Needs ANTHROPIC_API_KEY; the session's tests never call it. */
export function createAnthropicSearchClientFromEnv(
  env: Record<string, string | undefined> = process.env,
): SearchClient {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  return createAnthropicSearchClient(createAnthropicSdk(apiKey).messages);
}
