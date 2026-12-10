import { CONTACT_EMAIL } from "@/lib/contact";
import { EmptyState } from "@/components/ui/empty-state";
import { dollars, tierById } from "@/server/billing/tiers";

/**
 * Get found for an account on a plan without it (Starter, 10 Dec 2026). Says what the tab does and
 * how to change plan: by email, until the founder lets Stripe's billing portal switch plans. No
 * audit data is loaded for this view.
 */
export function GetFoundUpgrade() {
  const founder = tierById("founder");
  return (
    <EmptyState
      title="Get found is in the Founder plan"
      action={
        <a
          href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Move me to the Founder plan")}`}
          className="inline-flex min-h-11 items-center rounded-full bg-accent-fill px-5 text-sm font-medium text-accent-ink"
        >
          Email us to change plan
        </a>
      }
    >
      See which brands an AI assistant names when your buyers ask, keep your audit with every fix,
      and check your own site. The Founder plan is {dollars(founder.unitAmount)} a month, tax
      included where it applies.
    </EmptyState>
  );
}
