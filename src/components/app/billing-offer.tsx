import { CONSENT_WORDING } from "@/server/billing/consent";
import { TRIAL_DAYS } from "@/server/billing/constants";
import { priceInWords } from "@/server/billing/plan-status";
import type { PriceInfo } from "@/server/billing/ports";
import { formatMoney, renewalTerms } from "@/server/billing/terms";
import { DEFAULT_TIER, tierById, type TierId } from "@/server/billing/tiers";
import { ChargeDate } from "./charge-date";
import { CheckoutForm } from "./checkout-form";

/**
 * Everything before checkout (docs/PLAN.md 2.4, 10.1): the full price with tax included, the
 * renewal terms, when the first charge happens, the reminder before it, how to cancel, and the
 * consent box. Only a tax-inclusive price is offered, so checkout never adds to it.
 */
export function BillingOffer({
  price,
  tier: tierId = DEFAULT_TIER,
  now,
  startCheckout,
}: {
  price: PriceInfo | null;
  /** The tier being bought (src/server/billing/tiers.ts); the price must be its advertised one. */
  tier?: TierId;
  now: Date;
  startCheckout: (
    consent: boolean,
    plan: "trial" | "now",
  ) => Promise<{ url?: string; error?: string }>;
}) {
  if (
    !price ||
    !price.active ||
    price.unitAmount === null ||
    !price.interval ||
    price.taxBehavior !== "inclusive" ||
    price.unitAmount !== tierById(tierId).unitAmount ||
    price.currency !== "usd" ||
    price.interval !== "month" ||
    (price.intervalCount ?? 1) !== 1
  )
    return (
      <p className="rounded-sm border border-rule p-4">
        Billing is not set up yet, so plans cannot start today. Please come back soon.
      </p>
    );
  const terms = {
    unitAmount: price.unitAmount,
    currency: price.currency,
    interval: price.interval,
    intervalCount: price.intervalCount ?? 1,
  };
  const firstCharge = new Date(now.getTime() + TRIAL_DAYS * 86_400_000);
  const amount = formatMoney(price.unitAmount, price.currency);
  const tier = tierById(tierId);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold tracking-wide text-muted uppercase">{tier.name}</p>
        <p className="text-muted">{tier.summary}</p>
      </div>
      <p className="text-2xl">
        {priceInWords(price)}
        <span className="text-base text-muted">, tax included where it applies</span>
      </p>
      {/* Two ways in (the founder, 2 and 3 Dec 2026): each card has its own button and the chosen
          one is outlined; the free trial is chosen to begin with. A tier without a trial offers
          only the start now card. */}
      <CheckoutForm
        consentWording={CONSENT_WORDING}
        startCheckout={startCheckout}
        options={{
          // Starter has no trial (the founder, 12 Dec 2026): it starts and is charged today.
          ...(tier.trial
            ? {
                trial: {
                  title: `Free ${TRIAL_DAYS}-day trial`,
                  badge: "Recommended",
                  price: "$0 today",
                  action: `Start my free ${TRIAL_DAYS}-day trial`,
                  body: (
                    <ul className="flex list-disc flex-col gap-1 pl-5">
                      <li>{renewalTerms(terms)}</li>
                      <li>
                        Your card is charged on <ChargeDate iso={firstCharge.toISOString()} />{" "}
                        unless you cancel before then.
                      </li>
                      <li>We email you at least 48 hours before the first {amount} charge.</li>
                    </ul>
                  ),
                },
              }
            : {}),
          now: {
            title: "Start the plan now",
            price: `${amount} today`,
            action: `Start the plan now, ${amount} today`,
            body: (
              <ul className="flex list-disc flex-col gap-1 pl-5">
                <li>{renewalTerms(terms, 0)}</li>
                <li>No trial: your first month starts today.</li>
              </ul>
            ),
          },
        }}
      />
      <p className="text-sm">Cancel any time in Settings, in two clicks.</p>
    </div>
  );
}
