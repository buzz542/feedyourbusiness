import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import type { EventRow, EventStore } from "@/server/analytics/track";
import { subscriptionEvent, subscriptionFixture } from "./fakes";
import { recordTrialStarted } from "./trial-event";

const USER = "00000000-0000-4000-8000-0000000000a1";
const IDS = { founder: "price_f1", starter: "price_s1" };

function store() {
  const rows: EventRow[] = [];
  const events: EventStore = { insert: async (row) => void rows.push(row) };
  return { rows, events };
}

describe("trial_started, from the Stripe webhook", () => {
  it("records one event for a subscription created in a trial, with the tier and the user", async () => {
    const { rows, events } = store();
    const sub = subscriptionFixture({
      metadata: { user_id: USER },
      items: { data: [{ current_period_end: 1, price: { id: "price_s1" } }] },
    });
    expect(await recordTrialStarted(subscriptionEvent("created", sub), events, IDS)).toBe(true);
    expect(rows).toEqual([{ name: "trial_started", userId: USER, props: { tier: "starter" } }]);
  });

  it("records nothing for a subscription that starts paid, an update or another event", async () => {
    const { rows, events } = store();
    const paid = subscriptionFixture({ status: "active", metadata: { user_id: USER } });
    expect(await recordTrialStarted(subscriptionEvent("created", paid), events, IDS)).toBe(false);
    const trial = subscriptionFixture({ metadata: { user_id: USER } });
    expect(await recordTrialStarted(subscriptionEvent("updated", trial), events, IDS)).toBe(false);
    expect(
      await recordTrialStarted({ type: "invoice.paid" } as unknown as Stripe.Event, events, IDS),
    ).toBe(false);
    expect(rows).toEqual([]);
  });

  it("records nothing for a subscription that is not ours (no user id)", async () => {
    const { rows, events } = store();
    const sub = subscriptionFixture({ metadata: {} });
    expect(await recordTrialStarted(subscriptionEvent("created", sub), events, IDS)).toBe(false);
    expect(rows).toEqual([]);
  });

  it("labels a price that is none of ours by its amount ($69 is Founder)", async () => {
    const { rows, events } = store();
    const sub = subscriptionFixture({ metadata: { user_id: USER } });
    await recordTrialStarted(subscriptionEvent("created", sub), events, IDS);
    expect(rows[0]!.props).toEqual({ tier: "founder" });
  });
});
