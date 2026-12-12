import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/contact";
import { FULL_REFUND_HOURS } from "@/server/billing/constants";
import { LegalDraft, Section } from "../_components/legal-draft";
import { dollars, isSellable, priceIdsFromEnv, TIERS } from "@/server/billing/tiers";

export const metadata: Metadata = {
  title: "Terms",
  description:
    "The terms for using FeedYourBusiness: who can use it, the price and trial, canceling, and refunds.",
  alternates: { canonical: "/terms" },
};

/** Terms of service (docs/PLAN.md 2.4, 12.9), in force from launch. */
export default function Page() {
  // Every plan on sale, at its price (src/server/billing/tiers.ts); a coming-soon plan is never named.
  const priceIds = priceIdsFromEnv();
  const plans = TIERS.filter((t) => isSellable(t, priceIds))
    .map((t) => `${t.name}, ${dollars(t.unitAmount)} a month`)
    .join("; ");
  return (
    <LegalDraft title="Terms">
      <p>
        These terms are between you and FeedYourBusiness. You can reach us at{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
          {CONTACT_EMAIL}
        </a>
        .
      </p>
      <Section id="who" title="Who can use FeedYourBusiness">
        <p>
          You must be 18 or older. You use FeedYourBusiness for your own product or your
          company&apos;s, and you follow our{" "}
          <Link href="/acceptable-use" className="underline">
            acceptable use policy
          </Link>
          .
        </p>
      </Section>
      <Section id="service" title="What we provide">
        <p>
          A daily list of public posts that match your product, with links to the original posts,
          search links you open yourself, and email summaries you can turn off. We never post,
          reply, vote or message for you. Suggested replies are drafts for you to change and post
          yourself, and you are responsible for what you post. Which sources are collected, and how,
          is on our{" "}
          <Link href="/sources" className="underline">
            sources page
          </Link>
          .
        </p>
      </Section>
      <Section id="price" title="Price, trial and renewal">
        <p>
          {plans
            ? `Plans: ${plans}. Each price is per month, tax included where it applies. Stripe sells the subscription to you as merchant of record and handles tax.`
            : "Plans and their prices are on our pricing page, tax included where it applies. Stripe sells the subscription to you as merchant of record and handles tax."}
        </p>
        <p>
          The Founder plan starts with a free 3-day trial. A card is required, and nothing is
          charged until the trial ends. We email you at least 48 hours before the first charge, with
          its amount. When the trial ends your card is charged your plan&apos;s monthly price, then
          the same price every month until you cancel. The Starter and Growth plans have no trial:
          they start, and are charged, the day you subscribe, then the same price every month until
          you cancel.
        </p>
      </Section>
      <Section id="cancel" title="Canceling">
        <p>
          You can cancel online in Settings in two clicks, at any time. You keep access until the
          end of your trial or the month you paid for, and you are not charged again. If a payment
          fails, canceling ends the subscription at once.
        </p>
      </Section>
      <Section id="cooling-off" title="Your right to cancel and refunds">
        <p>
          If you are a consumer in the UK, you can cancel within 14 days of your first payment and
          get a refund. When you start your trial or your plan you ask us to start the service
          straight away, so if you cancel within those 14 days we refund what you paid, less a fair
          amount for the days you have used.
        </p>
        <p>
          {`If you ask within ${FULL_REFUND_HOURS} hours of your first payment, we refund that payment in full.`}
        </p>
        <p>
          To cancel, use Settings or email us. To ask for a refund, email us at{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
            {CONTACT_EMAIL}
          </a>{" "}
          within those 14 days. We refund to the card you paid with, within 14 days of your request.
        </p>
        <p>
          After those 14 days, canceling stops the next charge, and we do not refund part of a month
          you have already paid for, except where the law says we must.
        </p>
      </Section>
      <Section id="ending" title="Ending your account">
        <p>
          You can delete your account in Settings at any time. We may suspend an account that breaks
          the acceptable use policy, and we will tell you why.
        </p>
      </Section>
      <Section id="liability" title="Our responsibility to you">
        <p>
          We work to keep FeedYourBusiness running and accurate, but posts come from other people
          and platforms, and we cannot promise any result from replying to them. Nothing in these
          terms limits rights you have by law as a consumer.
        </p>
      </Section>
      <Section id="law" title="Law">
        <p>These terms are governed by the law of England and Wales.</p>
      </Section>
    </LegalDraft>
  );
}
