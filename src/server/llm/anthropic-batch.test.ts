import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { BLOCKED_DOMAINS, toSearchParams } from "./anthropic-search";

vi.mock("server-only", () => ({}));

const { createAnthropicBatchClient } = await import("./anthropic-batch");

/** The Message Batches adapter behind the BatchClient port. A fake SDK; no test calls the API. */

const item = (customId: string, input = "Which invoicing tool fits freelancers?") => ({
  customId,
  request: {
    model: "claude-haiku-5-5" as const,
    system: [{ text: "System", cache: true }],
    input,
    maxTokens: 900,
    maxSearches: 2,
  },
});

const message = (text: string) =>
  ({
    id: "msg_fake",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    stop_reason: "end_turn",
    stop_sequence: null,
    content: [{ type: "text", text, citations: null }],
    usage: {
      input_tokens: 4000,
      output_tokens: 300,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
      server_tool_use: { web_search_requests: 2, web_fetch_requests: 0 },
    },
  }) as unknown as Anthropic.Message;

async function* lines<T>(items: T[]) {
  for (const i of items) yield i;
}

function fakeApi(over: Record<string, unknown> = {}) {
  const calls: { create: unknown[]; retrieve: unknown[]; results: unknown[] } = {
    create: [],
    retrieve: [],
    results: [],
  };
  const api = {
    async create(params: unknown) {
      calls.create.push(params);
      return { id: "msgbatch_01Fake" };
    },
    async retrieve(id: string) {
      calls.retrieve.push(id);
      return { processing_status: "ended" };
    },
    async results(id: string) {
      calls.results.push(id);
      return lines([
        { custom_id: "a_0", result: { type: "succeeded", message: message("Xero is popular.") } },
        {
          custom_id: "a_1",
          result: {
            type: "errored",
            error: { type: "error", error: { type: "api_error", message: "private" } },
          },
        },
        { custom_id: "a_2", result: { type: "canceled" } },
        { custom_id: "a_3", result: { type: "expired" } },
      ]);
    },
    ...over,
  };
  return { api: api as unknown as Anthropic.Messages.Batches, calls };
}

describe("the batch client", () => {
  it("submits one request per item with the same params as a single search, and returns the batch id", async () => {
    const { api, calls } = fakeApi();
    const out = await createAnthropicBatchClient(api).submit([item("a_0"), item("a_1", "Second?")]);
    expect(out).toEqual({ id: "msgbatch_01Fake" });
    const sent = calls.create[0] as { requests: { custom_id: string; params: unknown }[] };
    expect(sent.requests.map((r) => r.custom_id)).toEqual(["a_0", "a_1"]);
    expect(sent.requests[0]!.params).toEqual(toSearchParams({ ...item("a_0").request }));
    // The same blocked domains and the same single tool as the first audit.
    expect(JSON.stringify(sent.requests[1]!.params)).toContain(BLOCKED_DOMAINS[0]);
    expect(Object.keys(sent)).toEqual(["requests"]);
  });

  it("refuses an empty batch before any call", async () => {
    const { api, calls } = fakeApi();
    await expect(createAnthropicBatchClient(api).submit([])).rejects.toThrow();
    expect(calls.create).toHaveLength(0);
  });

  it("reports ended only when the batch has ended; canceling counts as still running", async () => {
    for (const [status, state] of [
      ["in_progress", "in_progress"],
      ["canceling", "in_progress"],
      ["ended", "ended"],
    ] as const) {
      const { api } = fakeApi({ retrieve: async () => ({ processing_status: status }) });
      expect(await createAnthropicBatchClient(api).state("msgbatch_01Fake")).toBe(state);
    }
  });

  it("maps each result by custom id: an answer, or why there is none, never the error text", async () => {
    const { api } = fakeApi();
    const results = await createAnthropicBatchClient(api).results("msgbatch_01Fake");
    expect(results.map((r) => [r.customId, r.kind])).toEqual([
      ["a_0", "succeeded"],
      ["a_1", "errored"],
      ["a_2", "canceled"],
      ["a_3", "expired"],
    ]);
    const first = results[0]!;
    expect(first.kind === "succeeded" && first.reply.text).toBe("Xero is popular.");
    expect(first.kind === "succeeded" && first.reply.searches).toBe(2);
    expect(JSON.stringify(results)).not.toContain("private");
  });
});
