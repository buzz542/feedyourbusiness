import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CheckIcon } from "@/components/ui/icons";
import { isLaunchOpen } from "@/lib/launch";
import { FULL_REFUND_HOURS } from "@/server/billing/constants";
import { PRICE } from "../_components/price";

export const metadata: Metadata = {
  title: "Pricing",
  description: "One plan, $69 a month, tax included where it applies, with a free 3-day trial.",
  alternates: { canonical: "/pricing" },
};

const REFUND = `If you ask within ${FULL_REFUND_HOURS} hours of your first ${PRICE} payment, we refund that payment in full.`;

/** Cancellation, tax and refunds, the questions people ask before they pay (docs/DESIGN-V2.md 4.1). */
const QUESTIONS: Array<[string, ReactNode]> = [
  [
    "How do I cancel?",
    "Cancel online in Settings in two clicks. You keep access until the end of your trial or the month you paid for.",
  ],
  [
    "Is tax included in the price?",
    `Yes. ${PRICE} a month is the full price, tax included where it applies.`,
  ],
  [
    "Can I get a refund?",
    <>
      {REFUND} The rest of your rights are in our{" "}
      <Link href="/terms#cooling-off" className="underline underline-offset-2 hover:no-underline">
        terms
      </Link>
      .
    </>,
  ],
];

const Tick = ({ children }: { children: ReactNode }) => (
  <li className="flex gap-2.5">
    <CheckIcon size={16} className="mt-1" />
    <span>{children}</span>
  </li>
);

/**
 * Public pricing (docs/PLAN.md 2.4, 9.6 item 5, D7; docs/DESIGN-V2.md 4.1): one plan, the full price
 * with tax included where it applies, the trial, the card, the reminder, the refund and how to
 * cancel, all before checkout. Every sentence is a row in docs/claims.md (the test checks each
 * list item and paragraph); the price is ADVERTISED_PRICE, which checkout and /api/health compare
 * with Stripe's, and the refund hours are FULL_REFUND_HOURS.
 */
export default function PricingPage() {
  return (
    <>
      <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">Pricing</h1>
      <section aria-labelledby="plan-heading" className="mt-10 flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 id="plan-heading" className="text-2xl tracking-tight">
            One plan, two ways to start
          </h2>
          <p>
            <span className="text-3xl font-semibold tracking-tight">$69 a month</span>
            <span className="text-muted">
              , tax included where it applies. Prices in US dollars.
            </span>
          </p>
        </div>
        {/* Two ways in (the founder, 2 Dec 2026): the free trial first, as the way most people
            start, or straight into the plan. Both go to sign-in; /app/billing asks again. */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-4 rounded-3xl border-2 border-ink bg-surface p-6 sm:p-7">
            <p className="w-fit rounded-full bg-accent-fill px-2.5 py-0.5 text-xs font-medium text-accent-ink">
              Recommended
            </p>
            <h3 className="text-xl font-semibold">Free 3-day trial</h3>
            <p className="text-4xl font-semibold tracking-tight">$0 today</p>
            <ul className="flex flex-col gap-2.5 text-[15px] leading-relaxed">
              <Tick>A card is required to start it, and nothing is charged today.</Tick>
              <Tick>We email you at least 48 hours before the first $69 charge.</Tick>
              <Tick>
                When the trial ends, your card is charged $69, then $69 every month until you
                cancel.
              </Tick>
            </ul>
            <Link
              href="/login?next=%2Fapp"
              className="mt-auto inline-flex min-h-11 items-center justify-center rounded-full bg-accent-fill px-5 text-sm font-medium text-accent-ink hover:opacity-90"
            >
              Start your free 3-day trial
            </Link>
          </div>
          <div className="flex flex-col gap-4 rounded-3xl border border-rule bg-surface p-6 sm:p-7">
            <h3 className="text-xl font-semibold">Start the plan now</h3>
            <p className="text-4xl font-semibold tracking-tight">$69 today</p>
            <ul className="flex flex-col gap-2.5 text-[15px] leading-relaxed">
              <Tick>$69 is charged today, then $69 every month until you cancel.</Tick>
              <Tick>No trial: your first month starts today.</Tick>
            </ul>
            <Link
              href="/login?next=%2Fapp"
              className="mt-auto inline-flex min-h-11 items-center justify-center rounded-full border border-control px-5 text-sm font-medium hover:border-ink"
            >
              Start the plan now
            </Link>
          </div>
        </div>
        <ul className="flex flex-col gap-2.5 rounded-3xl bg-panel p-6 leading-relaxed sm:p-7">
          <Tick>
            Cancel online in Settings in two clicks. You keep access until the end of your trial or
            the month you paid for.
          </Tick>
          <Tick>{REFUND}</Tick>
          <Tick>No other plans and no add-ons.</Tick>
        </ul>
        {isLaunchOpen() ? null : (
          <p className="text-sm text-muted">
            FeedYourBusiness is in private beta. Until launch, sign-in is by invitation.
          </p>
        )}
      </section>

      <section aria-labelledby="included-heading" className="mt-16 flex flex-col gap-5">
        <h2 id="included-heading" className="text-3xl tracking-tight">
          What you get
        </h2>
        <ul className="flex flex-col gap-3 leading-relaxed">
          <Tick>
            Each day, public posts where someone asks for a tool like yours or describes the problem
            you solve, each with a link to the post so you can reply yourself.
          </Tick>
          <Tick>
            One-tap searches on Reddit, X, LinkedIn, Facebook, Threads and Indie Hackers, opened in
            your browser.
          </Tick>
          <Tick>
            An email when there are new posts, which you can turn off in Settings in one click.
          </Tick>
          <Tick>
            We never post, reply, vote, follow or message for you on any platform. We can suggest a
            reply for Reddit, X and Bluesky posts that says you built your product; you change it
            into your own words and post it yourself.
          </Tick>
        </ul>
        <p className="text-muted">
          Where posts come from is on our{" "}
          <Link href="/sources" className="underline">
            sources page
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="pricing-faq" className="mt-16 flex flex-col gap-5">
        <h2 id="pricing-faq" className="text-3xl tracking-tight">
          Questions
        </h2>
        <div className="flex flex-col divide-y divide-rule border-y border-rule">
          {QUESTIONS.map(([q, a]) => (
            <details key={q} className="group py-1">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                {q}
                <span
                  aria-hidden="true"
                  className="text-xl leading-none text-muted transition-transform duration-150 group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="pb-5 leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
