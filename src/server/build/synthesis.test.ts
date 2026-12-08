import { describe, expect, it } from "vitest";
import { FakeLlmClient, FakeUsageStore } from "@/server/llm/fakes";
import { createLlm, NEVER_INFER } from "@/server/llm/llm";
import type { LlmReply, LlmRequest } from "@/server/llm/ports";
import {
  BUILD_MODEL,
  type BuildPost,
  synthesizeBuild,
  trendOf,
  type PreviousTheme,
} from "./synthesis";

/**
 * The weekly Build synthesis (docs/PLAN.md 8.4) with a fake model: counts come from our labels and
 * the posts we sent, the trend from last week's count with the same key, at most 3 examples, and
 * no summary that quotes a post or names a person.
 */

const NOW = new Date("2026-12-13T21:00:00Z");
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// Invented posts (synthetic, no real person).
const posts: BuildPost[] = [
  {
    id: uuid(1),
    category: "looking_for_tool",
    excerpt: "Is there any tool that sends polite invoice reminders to clients who pay late?",
    rivalIssue: null,
  },
  {
    id: uuid(2),
    category: "looking_for_tool",
    excerpt: "Looking for something to chase unpaid invoices automatically.",
    rivalIssue: null,
  },
  {
    id: uuid(3),
    category: "wish",
    excerpt: "I wish my invoicing app worked offline on a plane.",
    rivalIssue: null,
  },
  {
    id: uuid(4),
    category: "pain_point",
    excerpt: "Late fees are a pain to calculate by hand every month.",
    rivalIssue: null,
  },
  {
    id: uuid(5),
    category: "mentions_competitor",
    excerpt: "Their sync breaks every week and support never answers.",
    rivalIssue: "reliability",
  },
];

const reply = (body: unknown): LlmReply => ({
  stopReason: "end_turn",
  text: JSON.stringify(body),
  usage: { inputTokens: 1_000, outputTokens: 300, cacheReadTokens: 0, cacheWriteTokens: 0 },
});

const themeItem = (over: Record<string, unknown> = {}) => ({
  theme_key: "invoice-reminders",
  kind: "ask",
  title: "Invoice reminders",
  summary: "People want a tool that follows up on unpaid invoices for them.",
  post_ids: ["p1", "p2"],
  ...over,
});

function setup(...replies: (LlmReply | ((r: LlmRequest) => LlmReply))[]) {
  const client = new FakeLlmClient(replies);
  const usage = new FakeUsageStore();
  const llm = createLlm({
    client,
    usage,
    clock: { now: () => NOW },
    caps: { productMonthlyUsd: 3, dailyUsd: 25 },
  });
  const run = (previous: PreviousTheme[] = [], sent = posts) =>
    synthesizeBuild(llm, {
      productId: "prod-1",
      product: { name: "Ledgerly", oneLiner: "Invoicing for freelancers" },
      posts: sent,
      previous,
    });
  return { client, usage, run };
}

describe("what the model is sent", () => {
  it("one synthesize call: short ids, our labels and the excerpts, last week's keys, never a uuid", async () => {
    const { client, usage, run } = setup(reply({ themes: [], opportunities: [] }));
    await run([{ kind: "ask", themeKey: "invoice-reminders", count: 4 }]);
    expect(client.requests).toHaveLength(1);
    const req = client.requests[0]!;
    expect(req.model).toBe(BUILD_MODEL);
    expect(req.system.map((b) => b.text).join(" ")).toContain(NEVER_INFER);
    const input = JSON.parse(req.input) as {
      posts: { id: string; label: string; excerpt: string; rival_issue: string | null }[];
      last_week: { theme_key: string; count: number }[];
    };
    expect(input.posts.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4", "p5"]);
    expect(input.posts[4]).toMatchObject({ label: "Mentions a rival", rival_issue: "reliability" });
    expect(input.last_week).toEqual([{ theme_key: "invoice-reminders", kind: "ask", count: 4 }]);
    expect(req.input).not.toContain(uuid(1));
    expect(usage.rows.map((r) => r.task)).toEqual(["synthesize"]);
  });

  it("makes no call for a week without posts", async () => {
    const { client, run } = setup();
    expect((await run([], [])).rows).toEqual([]);
    expect(client.requests).toHaveLength(0);
  });
});

describe("counts, examples and trends", () => {
  it("counts the valid post ids, never a number from the model, and keeps at most 3 examples", async () => {
    const { run } = setup(
      reply({
        themes: [
          themeItem({
            post_ids: ["p1", "p2", "p2", "p9", "p4", "p3", "x"],
            count: 99,
          }),
        ],
        opportunities: [],
      }),
    );
    const { rows } = await run();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "ask", themeKey: "invoice-reminders", count: 4 });
    expect(rows[0]!.examplePostIds).toEqual([uuid(1), uuid(2), uuid(4)]);
  });

  it("drops an item whose post ids were none of the ones we sent", async () => {
    const { run } = setup(
      reply({ themes: [themeItem({ post_ids: ["p42", "abc"] })], opportunities: [] }),
    );
    expect((await run()).rows).toEqual([]);
  });

  it("sets the trend from last week's count with the same key", async () => {
    const { run } = setup(
      reply({
        themes: [
          themeItem({ theme_key: "grew", title: "Grew", post_ids: ["p1", "p2", "p3"] }),
          themeItem({ theme_key: "fell", title: "Fell", post_ids: ["p1"] }),
          themeItem({ theme_key: "steady", title: "Steady", post_ids: ["p1", "p2"] }),
          themeItem({ theme_key: "fresh", title: "Fresh", kind: "wish", post_ids: ["p3"] }),
        ],
        opportunities: [
          {
            theme_key: "grew",
            title: "Reminder app",
            summary: "A small app that follows up on late invoices.",
            post_ids: ["p1", "p2"],
          },
        ],
      }),
    );
    const { rows } = await run([
      { kind: "ask", themeKey: "grew", count: 2 },
      { kind: "pain", themeKey: "fell", count: 2 },
      { kind: "ask", themeKey: "steady", count: 2 },
    ]);
    const trend = Object.fromEntries(rows.map((r) => [`${r.kind}:${r.themeKey}`, r.trend]));
    expect(trend).toEqual({
      "ask:grew": "up",
      "ask:fell": "down",
      "ask:steady": "flat",
      "wish:fresh": "new",
      // An opportunity is compared with last week's opportunities only.
      "opportunity:grew": "new",
    });
  });

  it("calls a change of 20 percent or more up or down, and less flat", () => {
    expect(trendOf(5, undefined)).toBe("new");
    expect(trendOf(12, 10)).toBe("up");
    expect(trendOf(11, 10)).toBe("flat");
    expect(trendOf(9, 10)).toBe("flat");
    expect(trendOf(8, 10)).toBe("down");
    expect(trendOf(3, 0)).toBe("up");
    expect(trendOf(0, 0)).toBe("flat");
  });

  it("keeps at most 8 themes and 3 opportunities, one per key and title", async () => {
    const themes = Array.from({ length: 10 }, (_, i) =>
      themeItem({ theme_key: `t-${i}`, title: `Theme ${i}`, post_ids: ["p1"] }),
    );
    themes.splice(1, 0, themeItem({ theme_key: "t-0", title: "Same key" }));
    themes.splice(2, 0, themeItem({ theme_key: "other", title: "theme 0" }));
    const opportunities = Array.from({ length: 5 }, (_, i) => ({
      theme_key: `o-${i}`,
      title: `Idea ${i}`,
      summary: "An idea in our own words.",
      post_ids: ["p2"],
    }));
    const { run } = setup(reply({ themes, opportunities }));
    const { rows } = await run();
    expect(rows.filter((r) => r.kind !== "opportunity").map((r) => r.title)).toEqual(
      Array.from({ length: 8 }, (_, i) => `Theme ${i}`),
    );
    expect(rows.filter((r) => r.kind === "opportunity")).toHaveLength(3);
  });

  it("drops a bad key or kind, and writes no em dash", async () => {
    const { run } = setup(
      reply({
        themes: [
          themeItem({ theme_key: "Bad Key", title: "A" }),
          themeItem({ kind: "rant", theme_key: "b", title: "B" }),
          themeItem({ theme_key: "c", title: "C", summary: "Reminders — sent on time." }),
          themeItem({ theme_key: "d", title: "D".repeat(121) }),
        ],
        opportunities: [],
      }),
    );
    const { rows } = await run();
    expect(rows.map((r) => r.themeKey)).toEqual(["c"]);
    expect(rows[0]!.summary).toBe("Reminders - sent on time.");
  });
});

describe("the quote and handle checks", () => {
  const quoting = themeItem({
    summary: "Users ask: is there any tool that sends polite invoice reminders to clients?",
  });

  it("regenerates once when a summary copies 8 or more words of an excerpt, and keeps the clean answer", async () => {
    const { client, run } = setup(
      reply({ themes: [quoting], opportunities: [] }),
      reply({ themes: [themeItem()], opportunities: [] }),
    );
    const { rows, regenerated } = await run();
    expect(regenerated).toBe(true);
    expect(client.requests).toHaveLength(2);
    expect(client.requests[1]!.input).toContain("own words");
    expect(rows.map((r) => r.summary)).toEqual([
      "People want a tool that follows up on unpaid invoices for them.",
    ]);
  });

  it("drops an item that still quotes after the second try, and keeps the rest", async () => {
    const clean = themeItem({ theme_key: "late-fees", title: "Late fees", post_ids: ["p4"] });
    const { client, run } = setup(
      reply({ themes: [quoting, clean], opportunities: [] }),
      reply({ themes: [quoting, clean], opportunities: [] }),
    );
    const { rows, dropped } = await run();
    expect(client.requests).toHaveLength(2);
    expect(rows.map((r) => r.themeKey)).toEqual(["late-fees"]);
    expect(dropped).toBe(1);
  });

  it("checks titles too, and lets 7 shared words through", async () => {
    const { client, run } = setup(
      reply({
        themes: [themeItem({ summary: "Some say: any tool that sends polite invoice reminders." })],
        opportunities: [],
      }),
    );
    expect((await run()).rows).toHaveLength(1);
    expect(client.requests).toHaveLength(1);

    const titled = setup(
      reply({
        themes: [
          themeItem({
            title:
              "Chase unpaid invoices automatically, said looking for something to chase unpaid invoices automatically",
          }),
        ],
        opportunities: [],
      }),
      reply({ themes: [], opportunities: [] }),
    );
    await titled.run();
    expect(titled.client.requests).toHaveLength(2);
  });

  it.each([
    "As @sam_writes said, reminders matter.",
    "One poster (u/freelance_dan) wants reminders.",
    "See https://example.com/thread for more.",
  ])("rejects a handle or link: %s", async (summary) => {
    const { client, run } = setup(
      reply({ themes: [themeItem({ summary })], opportunities: [] }),
      reply({ themes: [themeItem({ summary })], opportunities: [] }),
    );
    expect((await run()).rows).toEqual([]);
    expect(client.requests).toHaveLength(2);
  });

  it("applies the same checks to opportunities", async () => {
    const opp = {
      theme_key: "reminders",
      title: "Reminder app",
      summary: "For @someone who wants reminders.",
      post_ids: ["p1"],
    };
    const { run } = setup(
      reply({ themes: [], opportunities: [opp] }),
      reply({ themes: [], opportunities: [opp] }),
    );
    expect((await run()).rows).toEqual([]);
  });
});
