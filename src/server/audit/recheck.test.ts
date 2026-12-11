import { describe, expect, it } from "vitest";
import { ENGINE_MODEL, ENGINE_SYSTEM, MAX_SEARCHES, engineRequest } from "./claude-engine";
import { FakeBatchClient, FakeLlmClient, FakeUsageStore } from "@/server/llm/fakes";
import { createLlm } from "@/server/llm/llm";
import { costUsd, searchCostUsd } from "@/server/llm/llm";
import type { LlmRequest } from "@/server/llm/ports";
import { WEB_SEARCH_USD } from "@/server/llm/prices";
import { MemoryRecheckStore } from "./recheck-fakes";
import {
  collectBatches,
  distinctIndexed,
  isDue,
  recheckTick,
  submitQueued,
  type RecheckCandidate,
  type RecheckDeps,
} from "./recheck";

/**
 * The weekly re-run of a claimed audit (docs/TASKS.md G5): who is due, the one daily batch, the
 * spend held and settled, and what a partial, expired or capped batch leaves behind. A fake batch
 * client, a fake store and a fake model; no test calls the API.
 */

const NOW = new Date("2026-12-14T06:00:00Z");
const DAY = 86_400_000;
const OWNER = "owner-1";
const CAPS = { productMonthlyUsd: 3, dailyUsd: 25 };
const CONFIG = { enabled: true, maxPerDay: 50, dailyShare: 0.4 };

/** An extraction model that reads brand names out of "A and B" answer texts. */
function extractionClient() {
  return new FakeLlmClient(
    Array.from({ length: 20 }, () => (request: LlmRequest) => {
      const input = JSON.parse(request.input) as { answers: { id: number; text: string }[] };
      return {
        stopReason: "end_turn",
        text: JSON.stringify({
          answers: input.answers.map((a) => ({
            id: a.id,
            brands: a.text.split(/ and |, /).filter(Boolean),
          })),
        }),
        usage: { inputTokens: 500, outputTokens: 50, cacheReadTokens: 0, cacheWriteTokens: 0 },
      };
    }),
  );
}

function setup(options: { batch?: FakeBatchClient; usage?: FakeUsageStore; now?: Date } = {}) {
  const store = new MemoryRecheckStore();
  const batch = options.batch ?? new FakeBatchClient();
  const usage = options.usage ?? new FakeUsageStore();
  let now = options.now ?? NOW;
  const clock = { now: () => now };
  const llm = createLlm({ client: extractionClient(), usage, clock, caps: CAPS });
  const deps: RecheckDeps = { store, batch, usage, llm, caps: CAPS, config: CONFIG, clock };
  return { store, batch, usage, deps, setNow: (d: Date) => (now = d) };
}

const candidate = (over: Partial<RecheckCandidate> = {}): RecheckCandidate => ({
  auditId: "audit-1",
  ownerId: OWNER,
  lastRunAt: new Date(NOW.getTime() - 8 * DAY),
  lastAttemptAt: null,
  failedStreak: 0,
  openItem: false,
  ...over,
});

describe("isDue", () => {
  it("is due after 3 days for a plan that checks twice a week (Growth and up, GR2)", () => {
    const at = (days: number) =>
      isDue(candidate({ lastRunAt: new Date(NOW.getTime() - days * DAY), everyDays: 3 }), NOW);
    expect(at(2)).toBe(false);
    expect(at(3)).toBe(true);
    // The 7-day plans are unchanged.
    expect(isDue(candidate({ lastRunAt: new Date(NOW.getTime() - 3 * DAY) }), NOW)).toBe(false);
  });

  it("is due when the last run is 7 or more days old, not before", () => {
    const at = (days: number) =>
      isDue(candidate({ lastRunAt: new Date(NOW.getTime() - days * DAY - 1000) }), NOW);
    expect(at(6)).toBe(false);
    expect(isDue(candidate({ lastRunAt: new Date(NOW.getTime() - 7 * DAY) }), NOW)).toBe(true);
    expect(at(8)).toBe(true);
  });

  it("is due when the last run is a few minutes short of 7 days (the stage times drift)", () => {
    const short = new Date(NOW.getTime() - 7 * DAY + 5 * 60_000);
    expect(isDue(candidate({ lastRunAt: short }), NOW)).toBe(true);
  });

  it("counts an attempt that failed as the week's try: due again 7 days after it, not before", () => {
    const failed = (days: number) =>
      candidate({
        lastRunAt: new Date(NOW.getTime() - 30 * DAY),
        lastAttemptAt: new Date(NOW.getTime() - days * DAY),
        failedStreak: 1,
      });
    expect(isDue(failed(1), NOW)).toBe(false);
    expect(isDue(failed(7), NOW)).toBe(true);
  });

  it("allows one retry only: after two failures in a row it waits 28 days", () => {
    const twice = (days: number) =>
      candidate({
        lastRunAt: new Date(NOW.getTime() - 60 * DAY),
        lastAttemptAt: new Date(NOW.getTime() - days * DAY),
        failedStreak: 2,
      });
    expect(isDue(twice(7), NOW)).toBe(false);
    expect(isDue(twice(27), NOW)).toBe(false);
    expect(isDue(twice(28), NOW)).toBe(true);
  });

  it("is never due while an item is already open, and is due for an audit never run", () => {
    expect(isDue(candidate({ openItem: true }), NOW)).toBe(false);
    expect(isDue(candidate({ lastRunAt: null, lastAttemptAt: null }), NOW)).toBe(true);
  });
});

describe("the daily tick", () => {
  it("does nothing at all while the kill switch is off", async () => {
    const { deps, store, batch } = setup();
    store.active.add(OWNER);
    store.candidateRows = [candidate()];
    store.add({ ownerId: "someone" });
    const out = await recheckTick({ ...deps, config: { ...CONFIG, enabled: false } });
    expect(out.disabled).toBe(true);
    expect(store.items.filter((i) => i.status === "queued")).toHaveLength(1);
    expect(batch.submitted).toHaveLength(0);
  });

  it("queues only the due owners, once a day, then submits them as one batch", async () => {
    const { deps, store, batch } = setup();
    store.active.add(OWNER);
    store.active.add("owner-2");
    store.candidateRows = [
      candidate(),
      candidate({
        ownerId: "owner-2",
        auditId: "audit-2",
        lastRunAt: new Date(NOW.getTime() - DAY),
      }),
    ];
    const first = await recheckTick(deps);
    expect(first.enqueued).toBe(1);
    expect(first.submitted).toBe(1);
    expect(batch.submitted).toHaveLength(1);
    // The same day again adds nothing: the item exists and is already submitted.
    store.candidateRows = [candidate({ openItem: true })];
    const second = await recheckTick(deps);
    expect(second.enqueued).toBe(0);
    expect(second.submitted).toBe(0);
    expect(batch.submitted).toHaveLength(1);
  });

  it("an owner whose subscription is not active is never queued", async () => {
    const { deps, store, batch } = setup();
    store.candidateRows = [candidate()];
    const out = await recheckTick(deps);
    expect(out.enqueued).toBe(0);
    expect(batch.submitted).toHaveLength(0);
  });

  it("keeps going when one stage fails, and says so", async () => {
    const batch = new FakeBatchClient();
    batch.submitError = new Error("secret detail");
    const { deps, store } = setup({ batch });
    store.active.add(OWNER);
    store.candidateRows = [candidate()];
    const out = await recheckTick(deps);
    expect(out.errors).toEqual(["Error"]);
    expect(JSON.stringify(out)).not.toContain("secret detail");
  });
});

describe("submitQueued", () => {
  it("asks every question once as a batch item, with the first audit's model and system text", async () => {
    const { deps, store, batch } = setup();
    store.add({ ownerId: OWNER });
    const out = await submitQueued(deps);
    expect(out).toMatchObject({ submitted: 1, capReached: false });
    const sent = batch.submitted[0]!;
    expect(sent.items).toHaveLength(10);
    for (const [i, item] of sent.items.entries()) {
      expect(item.request).toEqual(engineRequest(store.items[0]!.questions[i]!));
      expect(item.customId).toBe(`${store.items[0]!.queueId}_${i}`);
      expect(item.customId).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    }
    expect(sent.items[0]!.request.model).toBe(ENGINE_MODEL);
    expect(sent.items[0]!.request.system[0]!.text).toBe(ENGINE_SYSTEM);
    expect(sent.items[0]!.request.maxSearches).toBe(MAX_SEARCHES);
    expect(store.items[0]).toMatchObject({ status: "submitted", batchId: sent.id });
    expect(store.items[0]!.reservationId).not.toBeNull();
  });

  it("puts a first paid run before a weekly one, and respects the per-day limit", async () => {
    const { deps, store, batch } = setup();
    store.add({ ownerId: "weekly-1" });
    store.add({ ownerId: "paid-1", trigger: "first_paid" });
    store.add({ ownerId: "weekly-2" });
    const out = await submitQueued({ ...deps, config: { ...CONFIG, maxPerDay: 2 } });
    expect(out.submitted).toBe(2);
    const owners = batch.submitted[0]!.items.map((i) => i.customId.split("_")[0]);
    expect(new Set(owners).size).toBe(2);
    expect(store.items.find((i) => i.ownerId === "paid-1")!.status).toBe("submitted");
    expect(store.items.find((i) => i.ownerId === "weekly-2")!.status).toBe("queued");
  });

  it("holds the spend against a share of LLM_DAILY_USD_CAP, so a weekly batch cannot starve paying users", async () => {
    const usage = new FakeUsageStore();
    // 40% of 25 is 10 dollars. Seed 9.9 spent today: one run's hold passes, a second is refused.
    usage.seed({ productId: null, costUsd: 9.9, at: NOW });
    const { deps, store, batch } = setup({ usage });
    store.add({ ownerId: "a" });
    store.add({ ownerId: "b" });
    const out = await submitQueued(deps);
    expect(out).toMatchObject({ submitted: 1, capReached: true });
    expect(store.items.map((i) => i.status)).toEqual(["submitted", "queued"]);
    expect(batch.submitted[0]!.items).toHaveLength(10);
    // The other callers still have their full cap: the hold is the batch's, nothing else.
    expect(CAPS.dailyUsd).toBe(25);
  });

  it("submits nothing and says so when the cap share is already used", async () => {
    const usage = new FakeUsageStore();
    usage.seed({ productId: null, costUsd: 10, at: NOW });
    const { deps, store, batch } = setup({ usage });
    store.add({ ownerId: "a" });
    const out = await submitQueued(deps);
    expect(out).toMatchObject({ submitted: 0, capReached: true });
    expect(batch.submitted).toHaveLength(0);
    expect(store.items[0]!.status).toBe("queued");
  });

  it("when the batch cannot be created, gives the items and the held spend back and leaves history alone", async () => {
    const batch = new FakeBatchClient();
    batch.submitError = new Error("boom");
    const { deps, store, usage } = setup({ batch });
    store.add({ ownerId: "a" });
    await expect(submitQueued(deps)).rejects.toThrow("boom");
    expect(store.items[0]).toMatchObject({ status: "queued", reservationId: null });
    expect(usage.reservations.size).toBe(0);
    expect(store.runs).toHaveLength(0);
  });

  it("never reads the answer cache: every question of a re-run is asked", async () => {
    const { deps, store, batch } = setup();
    store.add({ ownerId: "a" });
    await submitQueued(deps);
    expect(batch.submitted[0]!.items).toHaveLength(store.items[0]!.questions.length);
    expect(Object.keys(deps)).not.toContain("cache");
  });
});

describe("collectBatches", () => {
  async function submitted(batch = new FakeBatchClient(), usage = new FakeUsageStore()) {
    const s = setup({ batch, usage });
    s.store.add({ ownerId: OWNER });
    await submitQueued(s.deps);
    return s;
  }

  it("leaves a batch that is still running alone", async () => {
    const batch = new FakeBatchClient();
    const s = await submitted(batch);
    batch.states.set("msgbatch_fake1", "in_progress");
    const out = await collectBatches(s.deps);
    expect(out).toMatchObject({ collected: 0, stillRunning: 1 });
    expect(s.store.items[0]!.status).toBe("submitted");
    expect(s.store.runs).toHaveLength(0);
  });

  it("writes one run with counts and brand names only, and settles the spend at the batch price", async () => {
    const s = await submitted();
    expect(s.usage.reservations.size).toBe(1);
    const out = await collectBatches(s.deps);
    expect(out).toMatchObject({ collected: 1, failed: 0 });
    const run = s.store.runs[0]!;
    expect(run).toMatchObject({ ownerId: OWNER, trigger: "weekly", questionsAsked: 10 });
    expect(run.questionsWhereNamed).toBe(10);
    expect(run.brands).toEqual(
      expect.arrayContaining([
        { name: "Xero", answers: 10, isYou: false },
        { name: "Ledgerly", answers: 10, isYou: true },
      ]),
    );
    expect(JSON.stringify(run)).not.toMatch(/Xero and Ledgerly/);
    // Per question: its place in the audit's list, whether you were named and where. No text.
    expect(run.questions.map((q) => q.i)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(run.questions.every((q) => q.named && q.position === 2)).toBe(true);
    expect(run.runAt).toEqual(NOW);
    expect(s.store.items[0]!.status).toBe("done");
    // One reservation settled into one usage row per... all ten answers in one row, at batch price.
    expect(s.usage.reservations.size).toBe(0);
    const row = s.usage.rows.find(
      (r) => r.model === ENGINE_MODEL && r.task === "audit" && r.costUsd > 0.1,
    )!;
    const tokens = {
      inputTokens: 400_000,
      outputTokens: 4_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    };
    expect(row.productId).toBeNull();
    expect(row.costUsd).toBeCloseTo(searchCostUsd(ENGINE_MODEL, tokens, 20, true), 6);
    // Searches are not halved: only the tokens are.
    expect(row.costUsd).toBeGreaterThan(20 * WEB_SEARCH_USD);
    expect(row.costUsd).toBeCloseTo(costUsd(ENGINE_MODEL, tokens, true) + 20 * WEB_SEARCH_USD, 6);
  });

  it("writes a run from the answers that came back when some failed, and counts only those", async () => {
    const batch = new FakeBatchClient((_item, i) =>
      i < 7
        ? {
            kind: "succeeded",
            reply: {
              stopReason: "end_turn",
              text: "Xero",
              citations: [],
              searches: 1,
              usage: {
                inputTokens: 1000,
                outputTokens: 100,
                cacheReadTokens: 0,
                cacheWriteTokens: 0,
              },
            },
          }
        : { kind: "errored" },
    );
    const s = await submitted(batch);
    const out = await collectBatches(s.deps);
    expect(out.collected).toBe(1);
    expect(s.store.runs[0]).toMatchObject({ questionsAsked: 7, questionsWhereNamed: 0 });
    expect(s.store.runs[0]!.brands).toContainEqual({ name: "Ledgerly", answers: 0, isYou: true });
    // Only the answered questions, keyed by their place in the audit's list.
    expect(s.store.runs[0]!.questions).toEqual(
      [0, 1, 2, 3, 4, 5, 6].map((i) => ({ i, named: false, position: null })),
    );
  });

  it("a batch with too few answers is a failed attempt: no run, history untouched, spend still settled", async () => {
    const batch = new FakeBatchClient((_item, i) =>
      i < 3
        ? {
            kind: "succeeded",
            reply: {
              stopReason: "end_turn",
              text: "Xero",
              citations: [],
              searches: 1,
              usage: {
                inputTokens: 1000,
                outputTokens: 100,
                cacheReadTokens: 0,
                cacheWriteTokens: 0,
              },
            },
          }
        : { kind: "errored" },
    );
    const s = await submitted(batch);
    s.store.runs.push({ queueId: "old" } as never);
    const out = await collectBatches(s.deps);
    expect(out).toMatchObject({ collected: 0, failed: 1 });
    expect(s.store.items[0]!.status).toBe("failed");
    expect(s.store.runs).toEqual([{ queueId: "old" }]);
    expect(s.usage.reservations.size).toBe(0);
    expect(s.usage.rows.some((r) => r.costUsd > 0)).toBe(true);
  });

  it("an expired batch is marked expired, costs nothing and leaves history untouched", async () => {
    const batch = new FakeBatchClient(() => ({ kind: "expired" }));
    const s = await submitted(batch);
    const out = await collectBatches(s.deps);
    expect(out).toMatchObject({ collected: 0, expired: 1 });
    expect(s.store.items[0]!.status).toBe("expired");
    expect(s.store.runs).toHaveLength(0);
    expect(s.usage.reservations.size).toBe(0);
    expect(s.usage.rows.reduce((t, r) => t + r.costUsd, 0)).toBe(0);
  });

  it("when reading the brands is held up by the spend cap, waits for the next tick and settles the spend once", async () => {
    const s = await submitted();
    // Fill the day's cap after the batch was submitted, so the brand-reading call is refused.
    s.usage.seed({ productId: null, costUsd: 30, at: NOW });
    const first = await collectBatches(s.deps);
    expect(first).toMatchObject({ collected: 0, waiting: 1 });
    expect(s.store.items[0]!.status).toBe("submitted");
    const spentOnce = s.usage.rows.filter((r) => r.costUsd > 0.1).length;
    expect(spentOnce).toBe(1);
    expect(s.store.items[0]!.reservationId).toBeNull();
    // Next day: a new UTC day has its own cap.
    s.setNow(new Date(NOW.getTime() + DAY));
    const second = await collectBatches(s.deps);
    expect(second.collected).toBe(1);
    expect(s.usage.rows.filter((r) => r.costUsd > 0.1)).toHaveLength(1);
    expect(s.store.runs).toHaveLength(1);
  });

  it("writes the run once even if the same batch is collected twice", async () => {
    const s = await submitted();
    await collectBatches(s.deps);
    s.store.items[0]!.status = "submitted";
    await collectBatches(s.deps);
    expect(s.store.runs).toHaveLength(1);
  });
});

describe("distinctIndexed", () => {
  it("keeps the first answer per question place and drops places outside 0 to 14", () => {
    const out = distinctIndexed([
      { index: 0, id: "a" },
      { index: 1, id: "b" },
      { index: 1, id: "dup" },
      { index: 15, id: "high" },
      { index: -1, id: "low" },
      { index: 14, id: "last" },
    ]);
    expect(out.map((x) => x.id)).toEqual(["a", "b", "last"]);
  });
});
