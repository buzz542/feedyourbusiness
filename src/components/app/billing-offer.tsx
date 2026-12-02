import { CONSENT_WORDING } from "@/server/billing/consent";
import { ADVERTISED_PRICE, TRIAL_DAYS } from "@/server/billing/constants";
import { priceInWords } from "@/server/billing/plan-status";
import type { PriceInfo } from "@/server/billing/ports";
import { formatMoney, renewalTerms } from "@/server/billing/terms";
import { ChargeDate } from "./charge-date";
import { CheckoutForm } from "./checkout-form";

/**
 * Everything before checkout (docs/PLAN.md 2.4, 10.1): the full price with tax included, the
 * renewal terms, when the first charge happens, the reminder before it, how to cancel, and the
 * consent box. Only a tax-inclusive price is offered, so checkout never adds to it.
 */
export function BillingOffer({
  price,
  now,
  startCheckout,
}: {
  price: PriceInfo | null;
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
    price.unitAmount !== ADVERTISED_PRICE.unitAmount ||
    price.currency !== ADVERTISED_PRICE.currency ||
    price.interval !== ADVERTISED_PRICE.interval ||
    (price.intervalCount ?? 1) !== 1
  )
    return (
      <p className="rounded-sm border border-rule p-4">
        Billing is not set up yet, so trials cannot start today. Please come back soon.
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
  return (
    <div className="flex flex-col gap-5">
      <p className="text-2xl">
        {priceInWords(price)}
        <span className="text-base text-muted">, tax included where it applies</span>
      </p>
      {/* Two ways in (the founder, 2 Dec 2026): the free trial first, shown as the way most people
          start, or straight into the plan. One consent box below covers both. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <section
          aria-labelledby="option-trial"
          className="flex flex-col gap-2 rounded-xl border-2 border-ink p-4"
        >
          <p className="w-fit rounded-full bg-ink px-2.5 py-0.5 text-xs font-medium text-paper">
            Recommended
          </p>
          <h3 id="option-trial" className="text-lg font-semibold">
            Free {TRIAL_DAYS}-day trial
          </h3>
          <p className="text-3xl font-semibold tracking-tight">£0 today</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            <li>{renewalTerms(terms)}</li>
            <li>
              Your card is charged on <ChargeDate iso={firstCharge.toISOString()} /> unless you
              cancel before then.
            </li>
            <li>We email you at least 48 hours before the first {amount} charge.</li>
          </ul>
        </section>
        <section
          aria-labelledby="option-now"
          className="flex flex-col gap-2 rounded-xl border border-rule p-4"
        >
          <h3 id="option-now" className="text-lg font-semibold">
            Start the plan now
          </h3>
          <p className="text-3xl font-semibold tracking-tight">{amount} today</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            <li>{renewalTerms(terms, 0)}</li>
            <li>No trial: your first month starts today.</li>
          </ul>
        </section>
      </div>
      <p className="text-sm">Cancel any time in Settings, in two clicks.</p>
      <CheckoutForm
        consentWording={CONSENT_WORDING}
        startCheckout={startCheckout}
        nowLabel={`Start the plan now, ${amount} today`}
      />
    </div>
  );
}
