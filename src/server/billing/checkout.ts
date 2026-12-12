import type Stripe from "stripe";
import type { BillingConfig } from "./config";
import { BILLING_PATHS, TRIAL_DAYS } from "./constants";
import type { BillingStripe } from "./ports";
import { renewalTerms } from "./terms";
import { DEFAULT_TIER, isSellable, tierById, type TierId } from "./tiers";

export class BillingError extends Error {
  constructor(
    readonly code:
      | "price_unavailable"
      | "price_not_tax_inclusive"
      | "price_not_advertised"
      | "no_checkout_url"
      | "tier_unavailable",
    message: string,
  ) {
    super(message);
    this.name = "BillingError";
  }
}

export interface CheckoutUser {
  id: string;
  email: string | null;
}

/**
 * Build and create a Stripe Checkout Session for one tier (the Founder plan unless another is given).
 *
 * Defaults (D7): 3-day trial for a one-off fee, card required, renewal terms shown before payment,
 * merchant of record on. If the trial ends without a payment method the subscription cancels
 * instead of charging or lingering.
 */
export async function createCheckoutSession(args: {
  stripe: BillingStripe;
  config: BillingConfig;
  user: CheckoutUser;
  customerId: string | null;
  /** When the customer ticked the consent box (10.2); travels in the subscription's metadata. */
  consentAt: Date;
  /** "trial" (the default): a free 3-day trial first. "now": the plan starts and is charged today. */
  start?: "trial" | "now";
  /** The tier being bought (src/server/billing/tiers.ts); the Founder plan when not given. */
  tier?: TierId;
}): Promise<{ url: string }> {
  const { stripe, config, user, customerId } = args;
  const tier = tierById(args.tier ?? DEFAULT_TIER);
  // A tier is sold only when its features are built and its price exists (never "coming soon").
  const priceIds = config.priceIds ?? { founder: config.priceId };
  const priceId = priceIds[tier.id];
  if (!priceId || !isSellable(tier, priceIds)) {
    throw new BillingError("tier_unavailable", "This tier is not on sale");
  }

  const price = await stripe.getPrice(priceId);
  if (!price.active || price.unitAmount == null || !price.interval) {
    throw new BillingError("price_unavailable", "Configured price is inactive or not recurring");
  }
  // The page shows the full price, tax included (2.4, 10.1): no drip pricing at checkout.
  if (price.taxBehavior !== "inclusive") {
    throw new BillingError("price_not_tax_inclusive", "Configured price is not tax-inclusive");
  }
  // The pricing page states the tier's price (docs/claims.md "plan-price", "tier-prices"): never
  // charge another.
  if (
    price.unitAmount !== tier.unitAmount ||
    price.currency !== "usd" ||
    price.interval !== "month" ||
    (price.intervalCount ?? 1) !== 1
  ) {
    throw new BillingError("price_not_advertised", "Configured price is not the advertised price");
  }

  // One trial per customer (the founder, 19 Nov 2026): a returning customer, who already has a Stripe
  // customer, pays the monthly price from the start. A customer may also choose to skip the trial
  // (2 Dec 2026): the plan then starts and is charged today. Starter has no trial at all (12 Dec 2026).
  const trialing = tier.trial && customerId === null && args.start !== "now";
  const terms = renewalTerms(
    {
      unitAmount: price.unitAmount,
      currency: price.currency,
      interval: price.interval,
      intervalCount: price.intervalCount ?? 1,
    },
    trialing ? TRIAL_DAYS : 0,
  );

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    // The trial is free (the founder, 2 Dec 2026): nothing is charged at checkout, and the card
    // is still collected, so the first charge happens when the trial ends.
    line_items: [{ price: priceId, quantity: 1 }],
    payment_method_collection: "always",
    subscription_data: {
      ...(trialing
        ? {
            trial_period_days: TRIAL_DAYS,
            trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } },
          }
        : {}),
      metadata: {
        user_id: user.id,
        service_consent_at: args.consentAt.toISOString(),
        tier: tier.id,
      },
    },
    client_reference_id: user.id,
    metadata: { user_id: user.id },
    // Stripe refuses custom_text with Managed Payments ("You cannot use custom_text with Managed
    // Payments", live, 23 Nov 2026). The same terms are on /app/billing before the button, beside
    // the consent box, and Stripe's own page states the amounts.
    ...(config.managedPayments ? {} : { custom_text: { submit: { message: terms } } }),
    allow_promotion_codes: false,
    success_url: `${config.siteUrl}${BILLING_PATHS.checkoutSuccess}`,
    cancel_url: `${config.siteUrl}${BILLING_PATHS.checkoutCanceled}`,
    ...(customerId ? { customer: customerId } : user.email ? { customer_email: user.email } : {}),
    ...(config.managedPayments ? { managed_payments: { enabled: true } } : {}),
  };

  const session = await stripe.createCheckoutSession(params);
  if (!session.url) throw new BillingError("no_checkout_url", "Stripe returned no checkout URL");
  return { url: session.url };
}
