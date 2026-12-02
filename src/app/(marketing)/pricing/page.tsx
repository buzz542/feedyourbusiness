import type { Metadata } from "next";
import { isLaunchOpen } from "@/lib/launch";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Pricing",
  description: "One plan, £29 a month, tax included where it applies, with a free 3-day trial.",
  alternates: { canonical: "/pricing" },
};

/**
 * Public pricing (docs/PLAN.md 2.4, 9.6 item 5, D7): one plan, the full price with tax included
 * where it applies, the trial, the card, the reminder and how to cancel, all before checkout.
 * Every sentence is a row in docs/claims.md (the test checks each list item and paragraph); the
 * price is ADVERTISED_PRICE, which checkout and /api/health compare with Stripe's.
 */
export default function PricingPage() {
  return (
    <>
      <h1 className="font-serif text-4xl leading-tight tracking-tight">Pricing</h1>
      <section
        aria-labelledby="plan-heading"
        className="mt-8 flex flex-col gap-4 rounded-xl border border-rule p-6"
      >
        <h2 id="plan-heading" className="font-serif text-2xl tracking-tight">
          One plan
        </h2>
        <p>
          <span className="text-3xl">£29 a month</span>
          <span className="text-muted">
            , tax included where it applies. Prices in pounds sterling.
          </span>
        </p>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            Start with a free 3-day trial. A card is required to start it, and nothing is charged
            today.
          </li>
          <li>We email you at least 48 hours before the first £29 charge.</li>
          <li>
            When the trial ends, your card is charged £29, then £29 every month until you cancel.
          </li>
          <li>
            Cancel online in Settings in two clicks. You keep access until the end of your trial or
            the month you paid for.
          </li>
          <li>No other plans and no add-ons.</li>
        </ul>
        <Link
          href="/login?next=%2Fapp"
          className="self-start rounded-full bg-accent-fill px-4 py-1.5 text-sm font-medium text-accent-ink hover:opacity-90"
        >
          Start your 3-day trial
        </Link>
        {isLaunchOpen() ? null : (
          <p className="text-sm text-muted">
            FeedYourBusiness is in private beta. Until launch, sign-in is by invitation.
          </p>
        )}
      </section>

      <section aria-labelledby="included-heading" className="mt-10 flex flex-col gap-3">
        <h2 id="included-heading" className="font-serif text-2xl tracking-tight">
          What you get
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            Each day, public posts where someone asks for a tool like yours or describes the problem
            you solve, each with a link to the post so you can reply yourself.
          </li>
          <li>
            One-tap searches on Reddit, X, LinkedIn, Facebook, Threads and Indie Hackers, opened in
            your browser.
          </li>
          <li>
            An email when there are new posts, which you can turn off in Settings in one click.
          </li>
          <li>
            We never post, reply, vote, follow or message for you on any platform, and we never
            write your replies.
          </li>
        </ul>
        <p className="text-muted">
          Where posts come from is on our{" "}
          <Link href="/sources" className="underline">
            sources page
          </Link>
          .
        </p>
      </section>
    </>
  );
}
