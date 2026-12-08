import { describe, expect, it } from "vitest";
import { FakeLlmClient, FakeUsageStore } from "@/server/llm/fakes";
import { createLlm, LlmCapError } from "@/server/llm/llm";
import type { LlmReply } from "@/server/llm/ports";
import type { Job } from "@/server/pipeline/ports";
import { MemoryBuildStore } from "./fakes";
import { buildSynthesisEnabled, createBuildSynthesisHandler } from "./handler";

/** The `synthesize` job for the Build tab (docs/PLAN.md 8.4), with a fake model and store. */

const NOW = new Date("2026-12-13T21:00:00Z");
const WEEK = "2026-12-07";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const reply = (body: unknown): LlmReply => ({
  stopReason: "end_turn",
  text: JSON.stringify(body),
  usage: { inputTokens: 1_000, outputTokens: 300, cacheReadTokens: 0, cacheWriteTokens: 0 },
});

const answer = (key: string, ids: string[]) =>
  reply({
    themes: [
      {
        theme_key: key,
        kind: "ask",
        title: "Invoice reminders",
        summary: "People want a tool that follows up on unpaid invoices for them.",
        post_ids: ids,
      },
    ],
    opportunities: [],
  });

function job(payload: Record<string, unknown> = { week: WEEK }): Job {
  return {
    id: "job-1",
    kind: "synthesize",
    productId: "prod-1",
    source: null,
    status: "running",
    payload,
    attempts: 0,
    runAfter: NOW,
  };
}

function setup(replies: (LlmReply | Error)[], enabled = true) {
  const store = new MemoryBuildStore();
  store.products.set("prod-1", { name: "Ledgerly", oneLiner: "Invoicing for freelancers" });
  for (let i = 1; i <= 4; i++)
    store.addPost("prod-1", {
      id: uuid(i),
      category: "looking_for_tool",
      excerpt: `Invented post number ${i} asking for a reminder tool.`,
      rivalIssue: null,
      createdAt: new Date(`2026-12-0${7 + (i % 3)}T12:00:00Z`),
    });
  // Outside the week: never sent.
  store.addPost("prod-1", {
    id: uuid(9),
    category: "wish",
    excerpt: "An older invented post.",
    rivalIssue: null,
    createdAt: new Date("2026-12-01T12:00:00Z"),
  });
  const client = new FakeLlmClient(replies);
  const llm = createLlm({
    client,
    usage: new FakeUsageStore(),
    clock: { now: () => NOW },
    caps: { productMonthlyUsd: 3, dailyUsd: 25 },
  });
  const handler = createBuildSynthesisHandler({ store, llm: () => llm, enabled: () => enabled });
  const run = (j = job()) => handler(j, { now: () => NOW, deadline: NOW.getTime() + 240_000 });
  return { store, client, run };
}

describe("the synthesize job", () => {
  it("does nothing while BUILD_SYNTHESIS_ENABLED is off (the default)", async () => {
    const { client, store, run } = setup([]);
    const off = setup([], false);
    expect(await off.run()).toEqual({ status: "done", payload: { result: "off" } });
    expect(off.client.requests).toHaveLength(0);
    expect(off.store.saved.size).toBe(0);
    expect(client.requests).toHaveLength(0);
    expect(store.saved.size).toBe(0);
    expect(buildSynthesisEnabled({})).toBe(false);
    expect(buildSynthesisEnabled({ BUILD_SYNTHESIS_ENABLED: "false" })).toBe(false);
    expect(buildSynthesisEnabled({ BUILD_SYNTHESIS_ENABLED: "true" })).toBe(true);
  });

  it("synthesizes the job's week from that week's posts and saves it", async () => {
    const { client, store, run } = setup([answer("invoice-reminders", ["p1", "p2"])]);
    expect(await run()).toEqual({
      status: "done",
      payload: { result: "saved", week: WEEK, themes: 1, regenerated: false, dropped: 0 },
    });
    const input = JSON.parse(client.requests[0]!.input) as { posts: unknown[] };
    expect(input.posts).toHaveLength(4);
    expect(store.saved.get(`prod-1:${WEEK}`)).toEqual([
      expect.objectContaining({ themeKey: "invoice-reminders", count: 2, trend: "new" }),
    ]);
  });

  it("regenerates weekly: a second week replaces nothing of the first, and trends against it", async () => {
    const { store, run } = setup([
      answer("invoice-reminders", ["p1", "p2"]),
      answer("invoice-reminders", ["p1", "p2"]),
      answer("invoice-reminders", ["p1", "p2", "p3"]),
    ]);
    await run(job({ week: "2026-11-30" }));
    // The posts of the week of Nov 30 are the one older post only: p1 counts, p2 was never sent.
    expect(store.saved.get("prod-1:2026-11-30")).toEqual([
      expect.objectContaining({ themeKey: "invoice-reminders", count: 1 }),
    ]);
    store.saved.set("prod-1:2026-11-30", [
      {
        kind: "ask",
        themeKey: "invoice-reminders",
        title: "Old",
        summary: "s",
        count: 2,
        trend: "new",
        examplePostIds: [],
      },
    ]);
    await run();
    expect(store.saved.get(`prod-1:${WEEK}`)?.[0]).toMatchObject({ count: 2, trend: "flat" });
    await run(); // the same week again: replaced, never added to
    expect(store.saved.get(`prod-1:${WEEK}`)).toHaveLength(1);
    expect(store.saved.get(`prod-1:${WEEK}`)?.[0]).toMatchObject({ count: 3, trend: "up" });
  });

  it("works out the week when the job carries none, and refuses a week that is not a Monday", async () => {
    const { store, run } = setup([answer("k", ["p1"])]);
    await run(job({}));
    expect([...store.saved.keys()]).toEqual([`prod-1:${WEEK}`]);
    const bad = setup([]);
    expect(await bad.run(job({ week: "2026-12-08" }))).toEqual({
      status: "done",
      payload: { result: "bad_week" },
    });
  });

  it("stops at a spend cap without failing, and leaves the week as it was", async () => {
    const { store, run } = setup([]);
    const capped = createBuildSynthesisHandler({
      store,
      llm: () =>
        ({
          callStructured: async () => {
            throw new LlmCapError("product_monthly");
          },
        }) as never,
      enabled: () => true,
    });
    expect(await capped(job(), { now: () => NOW, deadline: 0 })).toEqual({
      status: "done",
      payload: { result: "spend_cap", cap: "product_monthly" },
    });
    expect(store.saved.size).toBe(0);
    void run;
  });

  it("skips a product that is gone", async () => {
    const { run } = setup([]);
    expect(await run({ ...job(), productId: "gone" })).toEqual({
      status: "done",
      payload: { result: "no_product" },
    });
  });
});
