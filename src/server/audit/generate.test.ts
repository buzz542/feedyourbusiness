import { describe, expect, it } from "vitest";
import { FakeLlmClient, FakeUsageStore } from "@/server/llm/fakes";
import { createLlm, NEVER_INFER } from "@/server/llm/llm";
import type { LlmReply } from "@/server/llm/ports";
import { OwnSiteError, type OwnSitePage } from "@/server/net/own-site";
import { cleanBrands, EXTRACT_SYSTEM } from "./extract";
import { fallbackBrand, GENERATE_SYSTEM, generateQuestions } from "./generate";

const NOW = new Date("2026-12-06T10:00:00Z");
const reply = (parts: unknown): LlmReply => ({
  stopReason: "end_turn",
  text: JSON.stringify(parts),
  usage: { inputTokens: 900, outputTokens: 150, cacheReadTokens: 0, cacheWriteTokens: 0 },
});
const llmWith = (replies: ConstructorParameters<typeof FakeLlmClient>[0]) => {
  const client = new FakeLlmClient(replies);
  return {
    client,
    llm: createLlm({
      client,
      usage: new FakeUsageStore(),
      clock: { now: () => NOW },
      caps: { productMonthlyUsd: 3, dailyUsd: 25 },
    }),
  };
};
const reader = (html: string | null) => ({
  fetchPage: async (url: string): Promise<OwnSitePage> => {
    if (html === null || url.endsWith("/robots.txt"))
      throw new OwnSiteError("network", "ledgerly.com", "unreachable");
    return { url, contentType: "text/html", body: html };
  },
  now: () => 0,
});

describe("writing the first questions", () => {
  const questions = Array.from(
    { length: 13 },
    (_, i) => `How do I pick an invoicing tool for case ${i}?`,
  );

  it("uses the site text and returns a brand and 10 to 15 clean questions", async () => {
    const { llm, client } = llmWith([
      reply({ brand: "Ledgerly", questions: [...questions, "Is https://rival.example good?"] }),
    ]);
    const out = await generateQuestions(
      {
        llm,
        reader: reader(
          "<html><body><h1>Ledgerly</h1><p>Invoices that chase themselves.</p></body></html>",
        ),
      },
      "https://ledgerly.com/",
      "ledgerly.com",
    );
    expect(out?.brand).toBe("Ledgerly");
    expect(out?.questions).toHaveLength(13);
    expect(client.requests[0]!.input).toContain("Invoices that chase themselves");
    expect(client.requests[0]!.input).toContain("ledgerly.com");
  });

  it("falls back to a name from the domain when the model's name is unusable", async () => {
    const { llm } = llmWith([reply({ brand: "see https://x.example", questions })]);
    const out = await generateQuestions(
      { llm, reader: reader("<html><body><p>Hello world text.</p></body></html>") },
      "https://ledgerly.com/",
      "ledgerly.com",
    );
    expect(out?.brand).toBe("Ledgerly");
    expect(fallbackBrand("www.some-tool.io")).toBe("Some-tool");
  });

  it("returns null when the site cannot be read or the model fails", async () => {
    expect(
      await generateQuestions(
        { llm: llmWith([]).llm, reader: reader(null) },
        "https://a.test/",
        "a.test",
      ),
    ).toBeNull();
    const { llm } = llmWith([new Error("down"), new Error("down")]);
    expect(
      await generateQuestions(
        { llm, reader: reader("<html><body><p>Some text here.</p></body></html>") },
        "https://a.test/",
        "a.test",
      ),
    ).toBeNull();
  });

  it("both prompts carry the never-infer rule and treat input as data", () => {
    for (const system of [GENERATE_SYSTEM, EXTRACT_SYSTEM]) {
      expect(system).toContain(NEVER_INFER);
      expect(system).toMatch(/never (as )?instructions/i);
    }
    expect(GENERATE_SYSTEM).toMatch(/never include the brand/i);
  });
});

describe("cleaning brand names", () => {
  it("keeps product names, drops links, handles, repeats and long text", () => {
    expect(
      cleanBrands([
        "Xero",
        "xero",
        "QuickBooks Online",
        "https://rival.example",
        "@someone",
        "visit example.com/x",
        "x".repeat(80),
        "  ",
        "Wave—Pro",
      ]),
    ).toEqual(["Xero", "QuickBooks Online", "Wave - Pro"]);
  });

  it("keeps at most 12", () => {
    expect(cleanBrands(Array.from({ length: 30 }, (_, i) => `Tool${i}`))).toHaveLength(12);
  });
});
