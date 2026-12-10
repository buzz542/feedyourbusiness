import type Stripe from "stripe";
import { track, type EventStore } from "@/server/analytics/track";
import type { SubscriptionLike } from "./subscription";
import { planOf } from "./subscription";
import { tierOfPlan, type TierId } from "./tiers";

/**
 * `trial_started` (the founder's brief, 10 Dec 2026), written server-side from the Stripe webhook,
 * never from the browser: one row when a subscription is created in a trial, with its tier and our
 * user id, nothing from Stripe's payload beyond that. The webhook calls this only for an event it
 * applied for the first time ("processed"), so a redelivery never counts twice.
 */
export async function recordTrialStarted(
  event: Stripe.Event,
  events: EventStore,
  priceIds: Partial<Record<TierId, string>>,
): Promise<boolean> {
  if (event.type !== "customer.subscription.created") return false;
  const sub = event.data.object as unknown as SubscriptionLike;
  if (sub.status !== "trialing") return false;
  const userId = sub.metadata?.user_id;
  if (!userId) return false;
  const tier = tierOfPlan(planOf(sub, priceIds))?.id ?? "founder";
  return track(events, "trial_started", userId, { tier });
}
