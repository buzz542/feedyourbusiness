import { describe, expect, it } from "vitest";
import { FakeSearchClient, FakeUsageStore, FakeLlmClient } from "@/server/llm/fakes";
import { createLlm, NEVER_INFER } from "@/server/llm/llm";
import {
  createClaudeEngine,
  ENGINE_ID,
  ENGINE_MODEL,
  ENGINE_SYSTEM,
  engineRequest,
  MAX_SEARCHES,
} from "./claude-engine";

const NOW = new Date("2026-12-06T10:00:00Z");
const usage = { inputTokens: 5000, outputTokens: 300, cacheReadTokens: 0, cacheWriteTokens: 0 };

function setup(replies: ConstructorParameters<typeof FakeSearchClient>[0]) {
  const search = new FakeSearchClient(replies);
  const store = new FakeUsageStore();
  const llm = createLlm({
    client: new FakeLlmClient([]),
    search,
    usage: store,
    clock: { now: () => NOW },
    caps: { productMonthlyUsd: 3, dailyUsd: 25 },
  });
  return { engine: createClaudeEngine(llm), search, store };
}

describe("the engine request, shared by the first audit and the batched re-runs", () => {
  it("is the same model, system text and limits for both, so the points are comparable", async () => {
    const request = engineRequest("Which invoicing tool fits freelancers?");
    expect(request.model).toBe(ENGINE_MODEL);
    expect(request.model).toBe("claude-haiku-5-5");
    expect(request.system).toEqual([{ text: ENGINE_SYSTEM, cache: true }]);
    expect(request.maxSearches).toBe(MAX_SEARCHES);
    expect(request.input).toBe("Which invoicing tool fits freelancers?");
    const { engine, search } = setup([
      { stopReason: "end_turn", text: "Try Xero.", citations: [], searches: 1, usage },
    ]);
    await engine.ask("Which invoicing tool fits freelancers?");
    const sent = search.requests[0]!;
    expect({
      model: sent.model,
      system: sent.system,
      input: sent.input,
      maxTokens: sent.maxTokens,
      maxSearches: sent.maxSearches,
    }).toEqual(request);
  });
});

describe("the Claude web search engine", () => {
  it("asks the question as written, with the cap, and returns the text and cited links", async () => {
    const { engine, search } = setup([
      {
        stopReason: "end_turn",
        text: "Try Xero.",
        citations: ["https://a.example/x"],
        searches: 2,
        usage,
      },
    ]);
    const answer = await engine.ask("What is the best invoicing tool for freelancers?");
    expect(answer).toEqual({ text: "Try Xero.", citations: ["https://a.example/x"] });
    const sent = search.requests[0]!;
    expect(sent.input).toBe("What is the best invoicing tool for freelancers?");
    expect(sent.maxSearches).toBe(MAX_SEARCHES);
    expect(sent.model).toBe(ENGINE_MODEL);
    expect(sent.system[0]!.text).toContain(NEVER_INFER);
    expect(ENGINE_SYSTEM).not.toMatch(/—/);
    expect(ENGINE_ID).toBe("Claude web search");
  });

  it("logs the call under the audit task with no product, pricing every search in", async () => {
    const { engine, store } = setup([
      { stopReason: "end_turn", text: "Try Xero.", citations: [], searches: 2, usage },
    ]);
    await engine.ask("What is the best invoicing tool for freelancers?");
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]).toMatchObject({ task: "audit", productId: null, model: ENGINE_MODEL });
    // 5000 input at $0.10/M + 300 output at $0.50/M + 2 searches at $0.01 each.
    expect(store.rows[0]!.costUsd).toBeCloseTo(0.00065 + 0.02, 6);
  });

  it("passes the abort signal through", async () => {
    const { engine, search } = setup([
      { stopReason: "end_turn", text: "x", citations: [], searches: 1, usage },
    ]);
    const controller = new AbortController();
    await engine.ask("Which tool should I use for case notes?", controller.signal);
    expect(search.requests[0]!.signal).toBe(controller.signal);
  });

  it("throws, and records one search, when the API fails", async () => {
    const { engine, store } = setup([new Error("503")]);
    await expect(engine.ask("Which tool should I use for case notes?")).rejects.toThrow();
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]!.costUsd).toBeGreaterThanOrEqual(0.01);
  });

  it("throws on a refusal and on an empty answer", async () => {
    const refusal = setup([{ stopReason: "refusal", text: "", citations: [], searches: 0, usage }]);
    await expect(refusal.engine.ask("Which tool should I use for case notes?")).rejects.toThrow();
    const empty = setup([
      { stopReason: "end_turn", text: "  ", citations: [], searches: 1, usage },
    ]);
    await expect(empty.engine.ask("Which tool should I use for case notes?")).rejects.toThrow();
  });

  it("is refused when the daily spend cap is reached, before anything is sent", async () => {
    const { engine, search, store } = setup([
      { stopReason: "end_turn", text: "x", citations: [], searches: 1, usage },
    ]);
    store.seed({ productId: null, costUsd: 25, at: NOW, task: "audit" });
    await expect(engine.ask("Which tool should I use for case notes?")).rejects.toThrow(/cap/i);
    expect(search.requests).toHaveLength(0);
  });

  it("is refused by a wrapper with no search client", async () => {
    const llm = createLlm({
      client: new FakeLlmClient([]),
      usage: new FakeUsageStore(),
      clock: { now: () => NOW },
      caps: { productMonthlyUsd: 3, dailyUsd: 25 },
    });
    await expect(
      createClaudeEngine(llm).ask("Which tool should I use for case notes?"),
    ).rejects.toThrow();
  });
});
