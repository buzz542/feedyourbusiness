import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CheckIcon } from "@/components/ui/icons";
import { CONTACT_EMAIL } from "@/lib/contact";
import { isLaunchOpen } from "@/lib/launch";
import { FULL_REFUND_HOURS, TRIAL_DAYS } from "@/server/billing/constants";
import { recheckEnabled } from "@/server/audit/recheck-config";
import {
  dollars,
  isSellable,
  priceIdsFromEnv,
  TIERS,
  tierFeatures,
  type Tier,
} from "@/server/billing/tiers";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Plans from $29 a month, tax included where it applies. Founder and Growth start with a free 3-day trial. Starter starts today, with no trial.",
  alternates: { canonical: "/pricing" },
};

const REFUND = `If you ask within ${FULL_REFUND_HOURS} hours of your first payment, we refund that payment in full.`;

/** Cancellation, tax and refunds, the questions people ask before they pay (docs/DESIGN-V2.md 4.1). */
const QUESTIONS: Array<[string, ReactNode]> = [
  [
    "How do I cancel?",
    "Cancel online in Settings in two clicks. You keep access until the end of your trial or the month you paid for.",
  ],
  [
    "Is tax included in the price?",
    "Yes. The price you see is the full price, tax included where it applies.",
  ],
  [
    "Can I change plan later?",
    `Yes. Email us at ${CONTACT_EMAIL} and we will move you to the plan you want.`,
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
    <CheckIcon size={16} className="mt-1 shrink-0" />
    <span>{children}</span>
  </li>
);

/** Where a tier's button goes: sign-in, then the billing page for that tier. */
const startHref = (tier: Tier) =>
  `/login?next=${encodeURIComponent(`/app/billing?tier=${tier.id}`)}`;

/** Class names as `className` keys, which the copy gate reads as plumbing, not words. */
const CARD = {
  featured: { className: "flex flex-col gap-4 rounded-3xl border-2 border-ink bg-surface p-6" },
  plain: { className: "flex flex-col gap-4 rounded-3xl border border-rule bg-surface p-6" },
};
const START = {
  featured: {
    className:
      "mt-auto inline-flex min-h-11 items-center justify-center rounded-full bg-accent-fill px-5 text-sm font-medium text-accent-ink hover:opacity-90",
  },
  plain: {
    className:
      "mt-auto inline-flex min-h-11 items-center justify-center rounded-full border border-control px-5 text-sm font-medium hover:border-ink",
  },
};

function TierCard({
  tier,
  onSale,
  featured,
  recheckOn,
}: {
  tier: Tier;
  onSale: boolean;
  featured: boolean;
  recheckOn: boolean;
}) {
  const price = dollars(tier.unitAmount);
  return (
    <article aria-labelledby={`tier-${tier.id}`} {...CARD[featured ? "featured" : "plain"]}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`tier-${tier.id}`} className="text-xl font-semibold">
          {tier.name}
        </h3>
        {onSale ? null : (
          <span className="rounded-full bg-selected px-2.5 py-0.5 text-xs font-medium">
            Coming soon
          </span>
        )}
      </div>
      <p>
        <span className="text-4xl font-semibold tracking-tight">{price}</span>
        <span className="text-muted"> a month</span>
      </p>
      <p className="text-[15px] leading-relaxed text-muted">{tier.summary}</p>
      {tierFeatures(tier, { recheckOn }).length > 0 ? (
        <ul className="flex flex-col gap-2 text-[15px] leading-relaxed">
          {tierFeatures(tier, { recheckOn }).map((f) => (
            <Tick key={f}>{f}</Tick>
          ))}
        </ul>
      ) : null}
      {onSale ? (
        <Link href={startHref(tier)} {...START[featured ? "featured" : "plain"]}>
          {tier.trial ? `Start your free ${TRIAL_DAYS}-day trial` : "Start now"}
        </Link>
      ) : (
        // Never take money for a tier that does not exist yet: an email to the founder instead.
        <a
          href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`${tier.name} plan`)}`}
          className="mt-auto inline-flex min-h-11 items-center justify-center rounded-full border border-control px-5 text-sm font-medium hover:border-ink"
        >
          Email me when it is ready
        </a>
      )}
    </article>
  );
}

/**
 * Public pricing (docs/PLAN.md 2.4, D7 as amended 10 Dec 2026; docs/research/pricing-tiers.md): four
 * tiers, each with its full price, tax included where it applies. A tier is sold only when it is built
 * and its Stripe price is set (src/server/billing/tiers.ts); otherwise it says "Coming soon" and
 * offers an email, never a checkout. Every sentence is a row in docs/claims.md (the test checks).
 */
export default function PricingPage() {
  const priceIds = priceIdsFromEnv();
  return (
    <>
      <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">Pricing</h1>
      <p className="mt-4 max-w-[38rem] text-lg leading-relaxed text-muted">
        Founder and Growth start with a free 3-day trial. Starter starts today, with no trial.
        Prices in US dollars, tax included where it applies.
      </p>
      <section aria-label="Plans" className="mt-10 grid gap-4 sm:grid-cols-2">
        {/* Only built tiers are listed (the founder, 12 Dec 2026: "don't list the agency plan
            yet"); a built tier without its price says Coming soon. */}
        {TIERS.filter((t) => t.built).map((tier) => (
          <TierCard
            key={tier.id}
            tier={tier}
            onSale={isSellable(tier, priceIds)}
            featured={tier.id === "founder"}
            recheckOn={recheckEnabled()}
          />
        ))}
      </section>

      <section aria-labelledby="trial-heading" className="mt-10 flex flex-col gap-4">
        <h2 id="trial-heading" className="text-2xl tracking-tight">
          How the trial works on Founder and Growth
        </h2>
        <ul className="flex flex-col gap-2.5 rounded-3xl bg-panel p-6 leading-relaxed sm:p-7">
          <Tick>A card is required to start it, and nothing is charged today.</Tick>
          <Tick>
            When the trial ends, your card is charged your plan&apos;s monthly price, then every
            month until you cancel.
          </Tick>
          <Tick>We email you at least 48 hours before the first charge.</Tick>
          <Tick>Prefer to skip the trial? You can start the plan now and pay today instead.</Tick>
          <Tick>
            Cancel online in Settings in two clicks. You keep access until the end of your trial or
            the month you paid for.
          </Tick>
          <Tick>{REFUND}</Tick>
        </ul>
        {isLaunchOpen() ? null : (
          <p className="text-sm text-muted">
            FeedYourBusiness is in private beta. Until launch, sign-in is by invitation.
          </p>
        )}
      </section>

      <section aria-labelledby="included-heading" className="mt-16 flex flex-col gap-5">
        <h2 id="included-heading" className="text-3xl tracking-tight">
          In every plan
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
          {/* Not neverPostsLine: it offers suggested replies, which Starter does not have. */}
          <Tick>We never post, reply, vote, follow or message for you on any platform.</Tick>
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
