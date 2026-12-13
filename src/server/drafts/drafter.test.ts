import { describe, expect, it, vi } from "vitest";
import { FakeLlmClient, FakeUsageStore } from "@/server/llm/fakes";
import { createLlm, NEVER_INFER } from "@/server/llm/llm";
import type { LlmReply } from "@/server/llm/ports";
import { createReplyDrafter, type DraftCard, type DrafterStore } from "./drafter";
import { REPLY_SYSTEM } from "./prompt";
import { checkDraft, hasDisclosure } from "./rules";

const NOW = new Date("2026-12-06T10:00:00Z");

const answer = (parts: unknown): LlmReply => ({
  stopReason: "end_turn",
  text: JSON.stringify(parts),
  usage: { inputTokens: 900, outputTokens: 150, cacheReadTokens: 0, cacheWriteTokens: 0 },
});

const GOOD = {
  help: "Send the first reminder 7 days after the due date and a firmer one at 14.",
  product_line: "I'm the founder of Ledgerly, which sends those reminders on a schedule.",
};

const card = (over: Partial<DraftCard> = {}): DraftCard => ({
  productPostId: "pp-1",
  productId: "prod-1",
  source: "reddit",
  community: "r/freelance",
  category: "looking_for_tool",
  reason: "Asks for software that chases late invoices.",
  excerpt: "Any tool that chases late invoices for me? (sample)",
  product: { name: "Ledgerly", oneLiner: "Invoices that chase themselves", description: null },
  ...over,
});

class FakeStore implements DrafterStore {
  inserted: { productPostId: string; text: string; cap: number }[] = [];
  constructor(
    private readonly c: DraftCard | null = card(),
    private readonly today = 0,
    private readonly recent: string[] = [],
  ) {}
  async loadCard() {
    return this.c;
  }
  async draftsToday() {
    return this.today;
  }
  async recentTexts() {
    return this.recent;
  }
  spent = 0;
  async replySpend() {
    return this.spent;
  }
  async insert(productPostId: string, text: string, cap: number) {
    if (this.today + this.inserted.length >= cap) return null;
    this.inserted.push({ productPostId, text, cap });
    return `draft-${this.inserted.length}`;
  }
}

function setup(replies: ConstructorParameters<typeof FakeLlmClient>[0], store = new FakeStore()) {
  const client = new FakeLlmClient(replies);
  const clock = { now: () => NOW };
  const llm = createLlm({
    client,
    usage: new FakeUsageStore(),
    clock,
    caps: { productMonthlyUsd: 3, dailyUsd: 25 },
  });
  const draft = createReplyDrafter({ llm, store, clock, cap: 10, monthlyBudgetUsd: 1.5 });
  return { draft, client, store };
}

describe("createReplyDrafter", () => {
  it("drafts a reply that leads with help and says who the writer is", async () => {
    const { draft, store, client } = setup([answer(GOOD)]);
    const result = await draft("pp-1");
    expect(result.kind).toBe("drafted");
    if (result.kind !== "drafted") return;
    expect(result.text).toBe(`${GOOD.help}\n\n${GOOD.product_line}`);
    expect(result.similar).toBe(false);
    expect(store.inserted).toHaveLength(1);
    expect(client.requests[0]!.model).toBe("claude-sonnet-5-5");
    expect(client.requests[0]!.system.map((b) => b.text).join("")).toContain(NEVER_INFER);
  });

  it("never drafts for Hacker News and never calls the model for it", async () => {
    const { draft, client, store } = setup([], new FakeStore(card({ source: "hackernews" })));
    expect(await draft("pp-1")).toEqual({ kind: "write_yourself" });
    expect(client.requests).toHaveLength(0);
    expect(store.inserted).toHaveLength(0);
  });

  it("stops at the daily cap before calling the model", async () => {
    const { draft, client } = setup([], new FakeStore(card(), 10));
    expect(await draft("pp-1")).toEqual({ kind: "cap", cap: 10 });
    expect(client.requests).toHaveLength(0);
  });

  it("returns not_found for a card the user cannot see", async () => {
    const { draft } = setup([], new FakeStore(null));
    expect(await draft("pp-1")).toEqual({ kind: "not_found" });
  });

  it("asks again when the first answer breaks a rule, and never shows a draft without disclosure", async () => {
    const noDisclosure = { ...GOOD, product_line: "Ledgerly sends those reminders on a schedule." };
    const { draft, client } = setup([answer(noDisclosure), answer(GOOD)]);
    const result = await draft("pp-1");
    expect(client.requests).toHaveLength(2);
    expect(result.kind).toBe("drafted");

    const twice = setup([answer(noDisclosure), answer(noDisclosure), answer(noDisclosure)]);
    expect(await twice.draft("pp-1")).toEqual({ kind: "failed", reason: "invalid" });
    expect(twice.store.inserted).toHaveLength(0);
  });

  it("refuses a link and a writer posing as a customer", async () => {
    for (const bad of [
      { ...GOOD, help: `${GOOD.help} More at ledgerly.app.` },
      { ...GOOD, product_line: `${GOOD.product_line} Not affiliated, just a fan.` },
    ]) {
      const { draft, store } = setup([answer(bad), answer(bad), answer(bad)]);
      expect(await draft("pp-1")).toEqual({ kind: "failed", reason: "invalid" });
      expect(store.inserted).toHaveLength(0);
    }
  });

  it("retries a rule failure with only the failed rule names, then drafts (fail, then pass)", async () => {
    const noDisclosure = { ...GOOD, product_line: "Ledgerly sends those reminders on a schedule." };
    const { draft, client } = setup([answer(noDisclosure), answer(GOOD)]);
    expect(await draft("pp-1")).toMatchObject({ kind: "drafted" });
    expect(client.requests).toHaveLength(2);
    const retry = client.requests[1]!.input;
    expect(retry).toContain("no_disclosure");
    // Feedback carries rule names only, never the text that broke them.
    expect(retry).not.toContain("sends those reminders on a schedule");
  });

  it("fails after three rule failures, and logs rule counts but no text", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const noDisclosure = {
        ...GOOD,
        product_line: "Ledgerly sends those reminders on a schedule.",
      };
      const { draft, client, store } = setup([
        answer(noDisclosure),
        answer(noDisclosure),
        answer(noDisclosure),
      ]);
      expect(await draft("pp-1")).toEqual({ kind: "failed", reason: "invalid" });
      expect(client.requests).toHaveLength(3);
      expect(store.inserted).toHaveLength(0);
      const logged = log.mock.calls.map((c) => c.join(" ")).join("\n");
      expect(logged).toContain("no_disclosure=3");
      expect(logged).not.toContain("sends those reminders");
    } finally {
      log.mockRestore();
    }
  });

  it("drafts on the third try after two rule failures", async () => {
    const bad = { ...GOOD, help: `${GOOD.help} See ledgerly.app for more.` };
    const { draft, client } = setup([answer(bad), answer(bad), answer(GOOD)]);
    expect(await draft("pp-1")).toMatchObject({ kind: "drafted" });
    expect(client.requests).toHaveLength(3);
  });

  it("tells the model its word counts when a draft is too long, then trims as a last resort", async () => {
    // The model keeps writing too much (production, 13 Dec 2026: too_long on every try, so no card
    // had a suggestion). After three tries the longest-but-honest draft is cut to fit.
    const wordy = {
      help: "Send the first reminder 7 days after the due date, then a firmer one at 14 days, and keep both short and polite so clients do not feel pushed.",
      product_line:
        "I'm the founder of Ledgerly, which sends those reminders on a schedule. It also tracks who paid.",
    };
    const { draft, client, store } = setup([answer(wordy), answer(wordy), answer(wordy)]);
    const result = await draft("pp-1");
    expect(result).toMatchObject({ kind: "drafted" });
    expect(client.requests).toHaveLength(3);
    expect(client.requests[1]!.input).toContain("previous_word_counts");
    const text = (result as { text: string }).text;
    expect(text.split(/\s+/).length).toBeLessThanOrEqual(30);
    expect(hasDisclosure(text.split("\n\n")[1]!, "Ledgerly")).toBe(true);
    expect(store.inserted).toHaveLength(1);
  });

  it("does not trim its way past a real rule: a link is still refused", async () => {
    const linked = {
      ...GOOD,
      help: `${GOOD.help} See ledgerly.app for more and then some extra words here.`,
    };
    const { draft } = setup([answer(linked), answer(linked), answer(linked)]);
    expect(await draft("pp-1")).toMatchObject({ kind: "failed", reason: "invalid" });
  });

  it("tries once more for different wording when a draft repeats a recent reply, then warns", async () => {
    const recent = [`${GOOD.help}\n\n${GOOD.product_line}`];
    const fresh = {
      help: "Ask new clients for a deposit up front. It filters out slow payers.",
      product_line: "I'm the founder of Ledgerly, which handles the follow-ups too.",
    };
    const varied = setup([answer(GOOD), answer(fresh)], new FakeStore(card(), 0, recent));
    const ok = await varied.draft("pp-1");
    expect(varied.client.requests).toHaveLength(2);
    expect(varied.client.requests[1]!.input).toContain("last_suggestion");
    expect(ok).toMatchObject({ kind: "drafted", similar: false });

    const stuck = setup([answer(GOOD), answer(GOOD)], new FakeStore(card(), 0, recent));
    expect(await stuck.draft("pp-1")).toMatchObject({ kind: "drafted", similar: true });
  });

  it("shows the model the openings of recent replies, not their full text", async () => {
    const recent = ["One two three four five six seven eight nine ten eleven twelve."];
    const { draft, client } = setup([answer(GOOD)], new FakeStore(card(), 0, recent));
    await draft("pp-1");
    const input = JSON.parse(client.requests[0]!.input) as { recent_openings: string[] };
    expect(input.recent_openings).toEqual(["One two three four five six seven eight"]);
  });

  it("stops once the product has used its monthly share of spend, before calling the model", async () => {
    const store = new FakeStore();
    store.spent = 1.5;
    const { draft, client } = setup([answer(GOOD)], store);
    expect(await draft("pp-1")).toEqual({ kind: "failed", reason: "budget" });
    expect(client.requests).toHaveLength(0);
    store.spent = 1.49;
    expect((await draft("pp-1")).kind).toBe("drafted");
  });

  it("refuses a suggestion that repeats the post's own words", async () => {
    const excerpt =
      "Any tool that chases late invoices for me and also sends a monthly summary to my accountant?";
    const copied = {
      ...GOOD,
      help: "Any tool that chases late invoices for me and also sends a monthly summary, try a spreadsheet first.",
    };
    const { draft, store } = setup(
      [answer(copied), answer(copied), answer(copied)],
      new FakeStore(card({ excerpt })),
    );
    expect(await draft("pp-1")).toEqual({ kind: "failed", reason: "invalid" });
    expect(store.inserted).toHaveLength(0);
  });

  it("keeps a good first draft when the second try fails", async () => {
    const recent = [`${GOOD.help}\n\n${GOOD.product_line}`];
    const noDisclosure = { ...GOOD, product_line: "Ledgerly sends those reminders." };
    const { draft } = setup(
      [answer(GOOD), answer(noDisclosure), answer(noDisclosure), answer(noDisclosure)],
      new FakeStore(card(), 0, recent),
    );
    expect(await draft("pp-1")).toMatchObject({ kind: "drafted", similar: true });
  });

  it("keeps X drafts inside 280 characters", async () => {
    const long = { ...GOOD, help: "A".repeat(250) };
    const { draft } = setup(
      [answer(long), answer(long), answer(long)],
      new FakeStore(card({ source: "x" })),
    );
    expect(await draft("pp-1")).toEqual({ kind: "failed", reason: "invalid" });
  });
});

describe("REPLY_SYSTEM", () => {
  it("asks for disclosure and help first, and forbids links and posing as a customer", () => {
    expect(REPLY_SYSTEM).toContain("say plainly the writer built the product");
    expect(REPLY_SYSTEM).toContain("Do not name the founder's product in this part");
    expect(REPLY_SYSTEM).toContain("No links");
    expect(REPLY_SYSTEM).toContain("Never pretend to be a customer");
    expect(REPLY_SYSTEM).toContain("posts it themselves");
    expect(REPLY_SYSTEM).toContain(NEVER_INFER);
  });

  it("asks for a humane voice: warm, plain, short sentences, first person, honest about limits", () => {
    expect(REPLY_SYSTEM).toContain("a decent founder talking to a stranger");
    expect(REPLY_SYSTEM).toContain("Short sentences");
    expect(REPLY_SYSTEM).toContain("First person");
    expect(REPLY_SYSTEM).toContain("honest about what the product does not do");
    expect(REPLY_SYSTEM).toContain("No sales language");
    expect(REPLY_SYSTEM).not.toMatch(/\bguarantee|game[- ]changer|revolutionary/i);
  });

  it("keeps every rule the voice change must not weaken", () => {
    for (const phrase of [
      "Answer in two parts.",
      "Do not name the founder's product in this part",
      "say plainly the writer built the product",
      "Never pretend to be a customer",
      "No links, URLs, addresses or domain names anywhere.",
      "Do not quote the post back",
      "Open differently from every line in recent_openings",
      "Stay inside the character limits given for the platform, and 30 words at most in total.",
      "Never run a competitor down.",
      "posts it themselves",
    ])
      expect(REPLY_SYSTEM).toContain(phrase);
  });

  it("its example product line would pass the disclosure check", () => {
    expect(
      hasDisclosure("Full disclosure, I'm the founder of Ledgerly, which helps.", "Ledgerly"),
    ).toBe(true);
    expect(checkDraft(GOOD, "reddit", "Ledgerly")).toEqual([]);
  });
});
