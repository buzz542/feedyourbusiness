import { describe, expect, it, vi } from "vitest";
import { FakeJobStore } from "@/server/pipeline/fakes";
import type { Job, JobContext } from "@/server/pipeline/ports";
import type { DraftResult } from "./drafter";
import {
  createDraftJobHandler,
  createDraftQueue,
  enqueueCardDrafts,
  MIN_DRAFT_MS,
} from "./pregenerate";

/** Pre-generated suggested replies (the founder, 8 Dec 2026): one small job per new card. */

const yes = async () => true;
const NOW = new Date("2026-12-08T09:00:00Z");
const TEXT = "A suggestion with a sentence nobody else would write";

const job = (over: Partial<Job> = {}): Job => ({
  id: "job-1",
  kind: "draft_replies",
  productId: "p1",
  source: "reddit",
  status: "running",
  payload: { productPostId: "card-1" },
  attempts: 0,
  runAfter: NOW,
  ...over,
});

const ctx = (over: Partial<JobContext> = {}): JobContext => ({
  now: () => NOW,
  deadline: NOW.getTime() + 200_000,
  ...over,
});

describe("enqueueCardDrafts", () => {
  it("queues one job per draftable card, keyed by the card, and never for Hacker News", async () => {
    const store = new FakeJobStore();
    const queued = await enqueueCardDrafts({
      store,
      now: NOW,
      productId: "p1",
      cards: [
        { id: "card-1", source: "reddit" },
        { id: "card-2", source: "hackernews" },
        { id: "card-3", source: "x" },
        { id: "card-4", source: "bluesky" },
      ],
    });
    expect(queued).toBe(3);
    expect(store.jobs.map((j) => j.dedupeKey)).toEqual([
      "draft_replies:v2:card-1",
      "draft_replies:v2:card-3",
      "draft_replies:v2:card-4",
    ]);
    expect(store.jobs[0]).toMatchObject({
      kind: "draft_replies",
      productId: "p1",
      payload: { productPostId: "card-1" },
    });
  });

  it("queues nothing twice for the same card", async () => {
    const store = new FakeJobStore();
    const cards = [{ id: "card-1", source: "reddit" }];
    await enqueueCardDrafts({ store, now: NOW, productId: "p1", cards });
    expect(await enqueueCardDrafts({ store, now: NOW, productId: "p1", cards })).toBe(0);
    expect(store.jobs).toHaveLength(1);
  });
});

describe("createDraftJobHandler", () => {
  it("drafts nothing once the product's plan has no suggested replies (a downgrade to Starter)", async () => {
    const draft = vi.fn();
    const handler = createDraftJobHandler({ draft, allowed: async () => false });
    expect(await handler(job(), ctx())).toEqual({
      status: "done",
      payload: { result: "not_on_plan" },
    });
    expect(draft).not.toHaveBeenCalled();
  });

  it("drafts the card and stores no text in the job payload", async () => {
    const draft = vi.fn(async (): Promise<DraftResult> => ({
      kind: "drafted",
      id: "d1",
      text: TEXT,
      similar: false,
    }));
    const result = await createDraftJobHandler({ draft, allowed: yes })(job(), ctx());
    expect(draft).toHaveBeenCalledWith("card-1");
    expect(result).toEqual({ status: "done", payload: { result: "drafted" } });
    expect(JSON.stringify(result)).not.toContain(TEXT);
  });

  it("comes back in 6 hours when today's cap is reached, so the card still gets a suggestion", async () => {
    const draft = async (): Promise<DraftResult> => ({ kind: "cap", cap: 50 });
    expect(await createDraftJobHandler({ draft, allowed: yes })(job(), ctx())).toEqual({
      status: "waiting",
      runAfter: new Date(NOW.getTime() + 6 * 3_600_000),
    });
  });

  it("comes back in 30 minutes after a model outage or the global spend cap", async () => {
    for (const reason of ["unavailable", "spend_cap"] as const) {
      const draft = async (): Promise<DraftResult> => ({ kind: "failed", reason });
      expect(await createDraftJobHandler({ draft, allowed: yes })(job(), ctx())).toEqual({
        status: "waiting",
        runAfter: new Date(NOW.getTime() + 30 * 60_000),
      });
    }
  });

  it("finishes a refused or budget-stopped draft without retrying it", async () => {
    const draft = async (): Promise<DraftResult> => ({ kind: "failed", reason: "budget" });
    expect(await createDraftJobHandler({ draft, allowed: yes })(job(), ctx())).toEqual({
      status: "done",
      payload: { result: "budget" },
    });
  });

  it("lets a thrown error reach the runner, which retries it", async () => {
    const draft = async (): Promise<DraftResult> => {
      throw Object.assign(new Error("boom"), { name: "DraftInsertError" });
    };
    await expect(createDraftJobHandler({ draft, allowed: yes })(job(), ctx())).rejects.toThrow(
      "boom",
    );
  });

  it("waits for a later run when too little of the run budget is left, and drafts nothing", async () => {
    const draft = vi.fn(async (): Promise<DraftResult> => ({ kind: "cap", cap: 50 }));
    const result = await createDraftJobHandler({ draft, allowed: yes })(
      job(),
      ctx({ deadline: NOW.getTime() + MIN_DRAFT_MS - 1 }),
    );
    // Back in 5 minutes, never "now": the runner would claim it again at once and spin.
    expect(result).toEqual({ status: "waiting", runAfter: new Date(NOW.getTime() + 5 * 60_000) });
    expect(draft).not.toHaveBeenCalled();
  });

  it("finishes a job with no card id without calling the drafter", async () => {
    const draft = vi.fn(async (): Promise<DraftResult> => ({ kind: "not_found" }));
    expect(
      await createDraftJobHandler({ draft, allowed: yes })(job({ payload: {} }), ctx()),
    ).toEqual({
      status: "done",
      payload: { result: "invalid" },
    });
    expect(draft).not.toHaveBeenCalled();
  });
});

describe("createDraftQueue", () => {
  it("queues nothing for a plan without suggested replies (Starter)", async () => {
    const store = new FakeJobStore();
    const cards = vi.fn(async () => [{ id: "card-1", source: "reddit" }]);
    const allowed = vi.fn(async () => false);
    const queue = createDraftQueue({ store, enabled: () => true, allowed, cards });
    expect(await queue("p1", NOW)).toBe(0);
    expect(allowed).toHaveBeenCalledWith("p1");
    expect(cards).not.toHaveBeenCalled();
    expect(store.jobs).toHaveLength(0);
  });

  it("queues nothing and reads nothing while no model key is set", async () => {
    const store = new FakeJobStore();
    const cards = vi.fn(async () => [{ id: "card-1", source: "reddit" }]);
    const queue = createDraftQueue({ store, enabled: () => false, allowed: yes, cards });
    expect(await queue("p1", NOW)).toBe(0);
    expect(cards).not.toHaveBeenCalled();
    expect(store.jobs).toHaveLength(0);
  });

  it("queues the cards stored in the last day, for the product", async () => {
    const store = new FakeJobStore();
    const cards = vi.fn(async () => [
      { id: "card-1", source: "reddit" },
      { id: "card-2", source: "hackernews" },
    ]);
    const queue = createDraftQueue({ store, enabled: () => true, allowed: yes, cards });
    expect(await queue("p1", NOW)).toBe(1);
    expect(cards).toHaveBeenCalledWith("p1", new Date(NOW.getTime() - 7 * 24 * 3_600_000));
    expect(store.jobs.map((j) => j.dedupeKey)).toEqual(["draft_replies:v2:card-1"]);
  });
});
