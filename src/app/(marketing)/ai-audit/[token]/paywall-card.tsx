import Link from "next/link";
import { CheckIcon } from "@/components/ui/icons";
import { ADVERTISED_PRICE, FULL_REFUND_HOURS, TRIAL_DAYS } from "@/server/billing/constants";
import { PRICE } from "../../_components/price";
import { PAYWALL_NOTE_SIGNATURE, SIGNUP_FROM_REPORT } from "./paywall";

/**
 * The paywall under the free report (docs/DESIGN-V2.md 4.3), on one screen and in this order: the
 * result in one line, a short first-person note, the full price, the refund that stands in for a
 * trial, two-click cancel, and one button. The price, trial, refund hours and interval come from
 * the billing constants, so the card stays true when billing changes (P4 removes the trial). No
 * countdown, scarcity, pre-ticked box or blurred teaser: the result above is the whole free part,
 * and nothing locked is shown.
 */
export function PaywallCard({
  brand,
  named,
  answered,
  trialDays = TRIAL_DAYS,
  signature = PAYWALL_NOTE_SIGNATURE,
}: {
  brand: string;
  named: number;
  answered: number;
  trialDays?: number;
  signature?: string | null;
}) {
  const price = PRICE;
  const every = ADVERTISED_PRICE.interval;
  return (
    <section
      aria-labelledby="paywall-heading"
      data-audit-signup=""
      className="overflow-hidden rounded-3xl border border-control bg-surface"
    >
      <div className="flex flex-col gap-6 p-5 sm:p-10">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
            Your result
          </p>
          <p data-audit-result="" className="text-2xl font-semibold tracking-tight text-balance">
            {answered === 0
              ? "The engine gave no usable answers."
              : `${brand} was named in ${named} of ${answered} answers.`}
          </p>
        </div>

        <div
          data-paywall-note=""
          className="flex flex-col gap-3 border-l-2 border-ink pl-4 sm:pl-5"
        >
          <h2 id="paywall-heading" className="text-3xl tracking-tight">
            Find the people asking for this
          </h2>
          {signature ? (
            <>
              <p className="leading-relaxed">
                Every time I started a business of my own, finding the first customers was the
                hardest part.
              </p>
              <p className="leading-relaxed">
                I built FeedYourBusiness to find the people whose problem you are trying to fix, so
                you can talk to them and hear what they really think.
              </p>
            </>
          ) : null}
          <p className="leading-relaxed text-muted">
            This audit shows which brands one AI assistant names. FeedYourBusiness finds the public
            posts where people ask for a product like yours, and suggests a reply that you edit and
            post yourself.
          </p>
          {signature ? (
            <p data-paywall-signature="" className="font-medium">
              {signature}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-5 border-t border-rule bg-panel p-5 sm:p-10">
        <div className="flex flex-col gap-1">
          <p className="text-lg font-semibold">
            {trialDays > 0
              ? `Free for ${trialDays} days, then ${price} a ${every}, tax included where it applies.`
              : `${price} a ${every}, tax included where it applies.`}
          </p>
          <p className="text-sm text-muted">Prices in US dollars.</p>
          {trialDays > 0 ? (
            <p className="text-sm text-muted">A card is required to start the trial.</p>
          ) : null}
        </div>
        <ul className="flex flex-col gap-2.5">
          <li className="flex gap-2.5">
            <CheckIcon size={16} className="mt-1" />
            <span>
              If you ask within {FULL_REFUND_HOURS} hours of your first {price} payment, we refund
              that payment in full.{" "}
              <Link href="/terms#cooling-off" className="underline underline-offset-4">
                How to ask
              </Link>
            </span>
          </li>
          <li className="flex gap-2.5">
            <CheckIcon size={16} className="mt-1" />
            <span>Cancel online in Settings in two clicks.</span>
          </li>
        </ul>
        <Link
          href={SIGNUP_FROM_REPORT}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink hover:opacity-90 sm:w-fit"
        >
          Create an account
        </Link>
      </div>
    </section>
  );
}
