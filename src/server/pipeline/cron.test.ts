import { describe, expect, it, vi } from "vitest";
import {
  createPurgeHandler,
  runDailyCron,
  runTickCron,
  runWeeklyCron,
  type CronDeps,
} from "./cron";
import { FakeJobStore } from "./fakes";

/** The job cron routes' logic (docs/PLAN.md 7.2, 13), with fakes. */

const NOW = new Date("2026-10-17T06:00:00Z");

function deps(over: Partial<CronDeps> = {}): CronDeps & { store: FakeJobStore } {
  const store = new FakeJobStore();
  return {
    store,
    handlers: { purge: createPurgeHandler(async () => ({ posts_expired: 2 })) },
    products: async () => ["p1"],
    sources: [],
    clock: () => NOW,
    ...over,
  } as CronDeps & { store: FakeJobStore };
}

describe("runDailyCron", () => {
  it("enqueues the day's jobs once and runs them", async () => {
    const d = deps();
    expect(await runDailyCron(d)).toEqual({
      status: 200,
      body: { enqueued: 1, claimed: 1, done: 1, waiting: 0, retried: 0, failed: 0, released: 0 },
    });
    expect(d.store.jobs[0]).toMatchObject({
      kind: "purge",
      status: "done",
      payload: { result: { posts_expired: 2 } },
    });
    // Idempotent: a second run the same day enqueues nothing.
    expect((await runDailyCron(d)).body.enqueued).toBe(0);
  });

  it("answers 500 when a job failed for good", async () => {
    const d = deps({
      handlers: {
        purge: async () => {
          throw new TypeError("boom");
        },
      },
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    d.store.jobs.push({
      id: "x",
      kind: "purge",
      productId: null,
      source: null,
      status: "queued",
      payload: { failures: 2 },
      attempts: 2,
      runAfter: new Date(0),
      lockedUntil: null,
      dedupeKey: "purge:old",
    });
    expect((await runDailyCron(d)).status).toBe(500);
  });
});

describe("runDailyCron and the weekly Get found re-run", () => {
  const summary = (over: Record<string, unknown> = {}) => ({
    tidied: 0,
    enqueued: 0,
    submitted: 0,
    capReached: false,
    collected: 0,
    failed: 0,
    expired: 0,
    stillRunning: 0,
    waiting: 0,
    errors: [] as string[],
    ...over,
  });

  it("runs it once, after the day's jobs, and reports its counts", async () => {
    const order: string[] = [];
    const d = deps({
      handlers: {
        purge: async () => {
          order.push("jobs");
          return { status: "done" };
        },
      },
      recheck: async () => {
        order.push("recheck");
        return summary({ submitted: 3 });
      },
    });
    const result = await runDailyCron(d);
    expect(order).toEqual(["jobs", "recheck"]);
    expect(result.status).toBe(200);
    expect(result.body.recheck).toMatchObject({ submitted: 3 });
  });

  it("is not part of the run when it is not wired", async () => {
    expect((await runDailyCron(deps())).body).not.toHaveProperty("recheck");
  });

  it("answers 500 when a stage failed, or when it threw, and never stops the jobs", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = deps({ recheck: async () => summary({ errors: ["SomeError"] }) });
    expect((await runDailyCron(failed)).status).toBe(500);
    const threw = deps({
      recheck: async () => {
        throw new TypeError("boom");
      },
    });
    const result = await runDailyCron(threw);
    expect(result.status).toBe(500);
    expect(result.body.recheck).toEqual({ errors: ["TypeError"] });
    expect(threw.store.jobs[0]).toMatchObject({ status: "done" });
  });

  it("does not count a disabled re-run as a failure", async () => {
    const d = deps({ recheck: async () => ({ ...summary(), disabled: true as const }) });
    expect((await runDailyCron(d)).status).toBe(200);
  });
});

describe("runTickCron", () => {
  it("purges every tick on Pro (one per 10-minute slot) and runs the due jobs", async () => {
    let now = NOW;
    const d = deps({ clock: () => now });
    expect((await runTickCron(d)).body).toMatchObject({ enqueued: 1, claimed: 1, done: 1 });
    expect(d.store.jobs.map((j) => j.dedupeKey)).toEqual(["purge:2026-10-17T06:0"]);
    // A second call inside the same slot (a retry of the same tick) adds nothing.
    now = new Date("2026-10-17T06:09:00Z");
    expect((await runTickCron(d)).body).toMatchObject({ enqueued: 0, claimed: 0 });
    // The next tick purges again.
    now = new Date("2026-10-17T06:10:00Z");
    expect((await runTickCron(d)).body).toMatchObject({ enqueued: 1 });
  });

  it("enqueues no purge without a purge handler", async () => {
    const d = deps({ handlers: {} });
    expect((await runTickCron(d)).body).toMatchObject({ enqueued: 0, claimed: 0 });
    expect(d.store.jobs).toHaveLength(0);
  });
});

describe("runWeeklyCron", () => {
  it("enqueues nothing until the synthesis handler exists", async () => {
    expect(await runWeeklyCron(deps())).toEqual({ status: 200, body: { enqueued: 0 } });
  });

  it("enqueues one synthesis per product per week when it does", async () => {
    const d = deps({ handlers: { synthesize: async () => ({ status: "done" }) } });
    expect((await runWeeklyCron(d)).body.enqueued).toBe(1);
    expect((await runWeeklyCron(d)).body.enqueued).toBe(0);
  });
});
