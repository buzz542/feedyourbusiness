import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { BLOCKED_DOMAINS, createAnthropicSearchClient, fromSearchMessage, toSearchParams } =
  await import("./anthropic-search");

const request = {
  model: "claude-haiku-5-5" as const,
  system: [{ text: "System", cache: true }],
  input: "What is the best invoicing tool for freelancers?",
  maxTokens: 900,
  maxSearches: 2,
  timeoutMs: 20_000,
};

const message = (content: unknown[], extra: Record<string, unknown> = {}) =>
  ({
    id: "msg_fake",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    stop_reason: "end_turn",
    stop_sequence: null,
    content,
    usage: {
      input_tokens: 4000,
      output_tokens: 300,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
      server_tool_use: { web_search_requests: 2, web_fetch_requests: 0 },
      ...extra,
    },
  }) as unknown as Anthropic.Message;

describe("the search request", () => {
  const params = toSearchParams(request);

  it("sends one plain question with only the web search tool, capped", () => {
    expect(params.messages).toEqual([{ role: "user", content: request.input }]);
    expect(params.tools).toEqual([
      {
        type: "web_search_20250305",
        name: "web_search",
        max_uses: 2,
        blocked_domains: BLOCKED_DOMAINS,
      },
    ]);
    expect(BLOCKED_DOMAINS).toEqual(
      expect.arrayContaining(["reddit.com", "linkedin.com", "producthunt.com"]),
    );
    expect(Object.keys(params).sort()).toEqual([
      "max_tokens",
      "messages",
      "model",
      "system",
      "tools",
    ]);
  });
});

describe("the search reply", () => {
  it("joins the text, takes the cited links and the billed searches", () => {
    const reply = fromSearchMessage(
      message([
        { type: "server_tool_use", id: "s1", name: "web_search", input: {} },
        {
          type: "web_search_tool_result",
          tool_use_id: "s1",
          content: [{ type: "web_search_result", url: "https://found.example/a", title: "A" }],
        },
        {
          type: "text",
          text: "Xero is popular. ",
          citations: [
            {
              type: "web_search_result_location",
              url: "https://cited.example/x",
              title: "X",
              cited_text: "the page's own words",
              encrypted_index: "e",
            },
          ],
        },
        { type: "text", text: "So is Ledgerly.", citations: null },
      ]),
    );
    expect(reply.text).toBe("Xero is popular. So is Ledgerly.");
    expect(reply.citations).toEqual(["https://cited.example/x"]);
    expect(reply.searches).toBe(2);
    expect(reply.usage).toMatchObject({ inputTokens: 4000, outputTokens: 300 });
    expect(JSON.stringify(reply)).not.toContain("the page's own words");
  });

  it("reports no citations when the answer cited nothing, whatever the search returned", () => {
    const reply = fromSearchMessage(
      message([
        {
          type: "web_search_tool_result",
          tool_use_id: "s1",
          content: [{ type: "web_search_result", url: "https://found.example/a", title: "A" }],
        },
        { type: "text", text: "Answer.", citations: null },
      ]),
    );
    expect(reply.citations).toEqual([]);
  });

  it("counts server tool uses when the usage block has no count, and treats pause_turn as an answer", () => {
    const reply = fromSearchMessage(
      message(
        [
          { type: "server_tool_use", id: "s1", name: "web_search", input: {} },
          {
            type: "web_search_tool_result",
            tool_use_id: "s1",
            content: { type: "web_search_tool_result_error", error_code: "unavailable" },
          },
          { type: "text", text: "Partial.", citations: null },
        ],
        { server_tool_use: undefined },
      ),
    );
    expect(reply.searches).toBe(1);
    expect(reply.citations).toEqual([]);
    const paused = fromSearchMessage({
      ...message([{ type: "text", text: "x", citations: null }]),
      stop_reason: "pause_turn",
    } as Anthropic.Message);
    expect(paused.stopReason).toBe("end_turn");
  });
});

describe("the search client", () => {
  it("passes the timeout and the abort signal, and never retries", async () => {
    const seen: unknown[] = [];
    const controller = new AbortController();
    const client = createAnthropicSearchClient({
      async create(_params, options) {
        seen.push(options);
        return message([{ type: "text", text: "Hi", citations: null }]);
      },
    });
    await client.search({ ...request, signal: controller.signal });
    expect(seen).toEqual([{ timeout: 20_000, maxRetries: 0, signal: controller.signal }]);
  });
});
