import type Stripe from "stripe";
import { beforeEach, describe, expect, it } from "vitest";
import {
  checkoutCompletedEvent,
  FakeProfileStore,
  subscriptionEvent,
  subscriptionFixture,
} from "@/server/billing/fakes";
import type { NewJob } from "@/server/pipeline/ports";
import { MemoryRecheckStore } from "./recheck-fakes";
import {
  createAuditRecheckHandler,
  enqueueFirstPaidRecheck,
  type RecheckTriggerDeps,
} from "./recheck-trigger";

/**
 * The first paid run (docs/TASKS.md G5): the moment a subscription moves from trialing to active,
 * the webhook enqueues a job and returns; the job (not the webhook) asks for the run. Never for
 * anything else: not a renewal, not a canceled or past_due account.
 */

const withPrevious = (event: Stripe.Event, status: string): Stripe.Event => {
  const plain = event as unknown as { data: Record<string, unknown> };
  return {
    ...plain,
    data: { ...plain.data, previous_attributes: { status } },
  } as unknown as Stripe.Event;
};
const trialEnded = (status = "active") =>
  withPrevious(subscriptionEvent("updated", subscriptionFixture({ status })), "trialing");

let store: FakeProfileStore;
let jobs: NewJob[];
const NOW = new Date("2026-12-11T09:30:00Z");
const deps = (over: Partial<RecheckTriggerDeps> = {}): RecheckTriggerDeps => ({
  store,
  enqueueJob: async (job) => {
    jobs.push(job);
  },
  enabled: () => true,
  now: () => NOW,
  ...over,
});

beforeEach(() => {
  store = new FakeProfileStore();
  store.addUser("user-1", { subscription_status: "active", stripe_customer_id: "cus_1" });
  jobs = [];
});

describe("enqueueFirstPaidRecheck", () => {
  it("enqueues one job for the owner when a subscription moves from trialing to active", async () => {
    expect(await enqueueFirstPaidRecheck(trialEnded(), deps())).toBe("queued");
    expect(jobs).toEqual([
      {
        kind: "audit_recheck",
        productId: null,
        source: null,
        dedupeKey: "audit_recheck:first_paid:user-1:2026-12-11",
        payload: { ownerId: "user-1", trigger: "first_paid", day: "2026-12-11" },
      },
    ]);
  });

  it("finds the owner by customer when the metadata is missing", async () => {
    const event = withPrevious(
      subscriptionEvent("updated", subscriptionFixture({ status: "active", metadata: {} })),
      "trialing",
    );
    expect(await enqueueFirstPaidRecheck(event, deps())).toBe("queued");
    expect(jobs[0]!.payload).toMatchObject({ ownerId: "user-1" });
  });

  it("ignores everything else: a renewal, other statuses, other events, no previous status", async () => {
    const renewal = withPrevious(
      subscriptionEvent("updated", subscriptionFixture({ status: "active" })),
      "active",
    );
    const cases: Stripe.Event[] = [
      renewal,
      trialEnded("past_due"),
      trialEnded("canceled"),
      trialEnded("trialing"),
      withPrevious(
        subscriptionEvent("updated", subscriptionFixture({ status: "active" })),
        "past_due",
      ),
      withPrevious(
        subscriptionEvent("updated", subscriptionFixture({ status: "active" })),
        "incomplete",
      ),
      subscriptionEvent("updated", subscriptionFixture({ status: "active" })),
      subscriptionEvent("created", subscriptionFixture({ status: "active" })),
      checkoutCompletedEvent(),
    ];
    for (const event of cases) expect(await enqueueFirstPaidRecheck(event, deps())).toBe("skipped");
    expect(jobs).toEqual([]);
  });

  it("does nothing while the kill switch is off", async () => {
    expect(await enqueueFirstPaidRecheck(trialEnded(), deps({ enabled: () => false }))).toBe(
      "skipped",
    );
    expect(jobs).toEqual([]);
  });

  it("skips an owner it cannot find", async () => {
    const event = withPrevious(
      subscriptionEvent(
        "updated",
        subscriptionFixture({ status: "active", metadata: {}, customer: "cus_unknown" }),
      ),
      "trialing",
    );
    expect(await enqueueFirstPaidRecheck(event, deps())).toBe("skipped");
  });
});

describe("the audit_recheck job", () => {
  const job = (payload: Record<string, unknown>) => ({
    id: "j1",
    kind: "audit_recheck" as const,
    productId: null,
    source: null,
    status: "running" as const,
    payload,
    attempts: 1,
    runAfter: NOW,
  });
  const ctx = { now: () => NOW, deadline: NOW.getTime() + 60_000 };

  it("asks for the owner's run, once a day, only while the subscription is active", async () => {
    const memory = new MemoryRecheckStore();
    memory.active.add("user-1");
    const handler = createAuditRecheckHandler({ store: memory, enabled: () => true });
    const payload = { ownerId: "user-1", trigger: "first_paid", day: "2026-12-11" };
    expect(await handler(job(payload), ctx)).toEqual({
      status: "done",
      payload: { result: "queued" },
    });
    expect(memory.items).toHaveLength(1);
    expect(memory.items[0]).toMatchObject({ trigger: "first_paid", dueDay: "2026-12-11" });
    expect(await handler(job(payload), ctx)).toEqual({
      status: "done",
      payload: { result: "exists" },
    });
    expect(memory.items).toHaveLength(1);
    memory.active.clear();
    expect(await handler(job({ ...payload, day: "2026-12-12" }), ctx)).toEqual({
      status: "done",
      payload: { result: "not_active" },
    });
  });

  it("finishes without asking while the kill switch is off, and refuses a malformed payload", async () => {
    const memory = new MemoryRecheckStore();
    memory.active.add("user-1");
    const off = createAuditRecheckHandler({ store: memory, enabled: () => false });
    expect(
      await off(job({ ownerId: "user-1", trigger: "first_paid", day: "2026-12-11" }), ctx),
    ).toEqual({
      status: "done",
      payload: { result: "disabled" },
    });
    expect(memory.items).toHaveLength(0);
    const on = createAuditRecheckHandler({ store: memory, enabled: () => true });
    for (const bad of [
      {},
      { ownerId: 5 },
      { ownerId: "u", trigger: "claim", day: "2026-12-11" },
      { ownerId: "u", trigger: "weekly", day: "tomorrow" },
    ])
      await expect(on(job(bad), ctx), JSON.stringify(bad)).rejects.toThrow();
  });
});
