import { ENTITLED_STATUSES, LIVE_SUBSCRIPTION_STATUSES } from "./constants";
import type { BillingPatch, SubscriptionStatus } from "./ports";
import { priceIdsFromEnv, tierForPriceId, TIERS, type TierId } from "./tiers";

/** The parts of a Stripe subscription we read. stripe.Subscription satisfies this structurally. */
export interface SubscriptionLike {
  id: string;
  customer: string | { id: string };
  status: string;
  trial_end: number | null;
  cancel_at_period_end: boolean;
  metadata: Record<string, string>;
  items: {
    data: Array<{
      current_period_end: number;
      price?: { id: string; unit_amount?: number | null; currency?: string } | null;
    }>;
  };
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
 * of ours by ID (a replaced price, or an env var removed) is matched by its amount, and anything
 * still unknown gets the lowest tier: an unknown price must never unlock more than was paid for.
 * Subscriptions from before tiers are on the Founder price, so they keep 'pro'.
 */
export function planOf(
  sub: SubscriptionLike,
  priceIds: Partial<Record<TierId, string>> = priceIdsFromEnv(),
): "starter" | "pro" | "growth" | "agency" {
  const price = sub.items.data[0]?.price;
  const byId = tierForPriceId(price?.id, priceIds);
  if (byId) return byId.plan;
  const byAmount =
    price?.currency === undefined || price.currency === "usd"
      ? TIERS.filter((t) => t.built).find((t) => t.unitAmount === price?.unit_amount)
      : undefined;
  if (byAmount) return byAmount.plan;
  console.error("[billing] UnknownPrice: subscription price matches no tier, given Starter");
  return "starter";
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
