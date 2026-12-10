import { ENTITLED_STATUSES, LIVE_SUBSCRIPTION_STATUSES } from "./constants";
import type { BillingPatch, SubscriptionStatus } from "./ports";
import { priceIdsFromEnv, tierForPriceId, type TierId } from "./tiers";

/** The parts of a Stripe subscription we read. stripe.Subscription satisfies this structurally. */
export interface SubscriptionLike {
  id: string;
  customer: string | { id: string };
  status: string;
  trial_end: number | null;
  cancel_at_period_end: boolean;
  metadata: Record<string, string>;
  items: { data: Array<{ current_period_end: number; price?: { id: string } | null }> };
}

const KNOWN_STATUSES: readonly SubscriptionStatus[] = [
  "incomplete",
  "incomplete_expired",
  "trialing",
  "active",
  "past_due",
  "canceled",
  "unpaid",
  "paused",
];

/** Unknown future statuses become null, which grants no access, instead of failing the webhook. */
export function normalizeStatus(status: string): SubscriptionStatus | null {
  return (KNOWN_STATUSES as readonly string[]).includes(status)
    ? (status as SubscriptionStatus)
    : null;
}

export function isEntitled(status: string | null | undefined): boolean {
  return status != null && (ENTITLED_STATUSES as readonly string[]).includes(status);
}

export function hasLiveSubscription(status: string | null | undefined): boolean {
  return status != null && (LIVE_SUBSCRIPTION_STATUSES as readonly string[]).includes(status);
}

export const customerIdOf = (customer: string | { id: string }): string =>
  typeof customer === "string" ? customer : customer.id;

const iso = (unixSeconds: number | null | undefined): string | null =>
  unixSeconds == null ? null : new Date(unixSeconds * 1000).toISOString();

/**
 * The plan a subscription buys: its price's tier (src/server/billing/tiers.ts). A price that is none
 * of ours (one made by hand in the Dashboard, or a tier whose env var was removed) keeps the Founder
 * plan, 'pro', which is what every subscription was before tiers.
 */
export function planOf(
  sub: SubscriptionLike,
  priceIds: Partial<Record<TierId, string>> = priceIdsFromEnv(),
): "starter" | "pro" | "growth" | "agency" {
  return tierForPriceId(sub.items.data[0]?.price?.id, priceIds)?.plan ?? "pro";
}

export function profilePatchFromSubscription(
  sub: SubscriptionLike,
  priceIds: Partial<Record<TierId, string>> = priceIdsFromEnv(),
): BillingPatch {
  const status = normalizeStatus(sub.status);
  return {
    plan: isEntitled(status) ? planOf(sub, priceIds) : "none",
    subscription_status: status,
    stripe_customer_id: customerIdOf(sub.customer),
    stripe_subscription_id: sub.id,
    trial_end: iso(sub.trial_end),
    current_period_end: iso(sub.items.data[0]?.current_period_end),
    cancel_at_period_end: sub.cancel_at_period_end,
  };
}
