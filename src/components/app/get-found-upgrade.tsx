import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { dollars, tierById } from "@/server/billing/tiers";

/**
 * Get found for an account on a plan without it (Starter, 10 Dec 2026). Says what the tab does and
 * where to change plan: Settings opens Stripe's billing portal, where the plan can be switched. No
 * audit data is loaded for this view.
 */
export function GetFoundUpgrade() {
  const founder = tierById("founder");
  return (
    <EmptyState
      title="Get found is in the Founder plan"
      action={
        <Link
          href="/app/settings"
          className="inline-flex min-h-11 items-center rounded-full bg-accent-fill px-5 text-sm font-medium text-accent-ink"
        >
          Change plan in Settings
        </Link>
      }
    >
      See which brands an AI assistant names when your buyers ask, keep your audit with every fix,
      and check your own site. The Founder plan is {dollars(founder.unitAmount)} a month, tax
      included where it applies.
    </EmptyState>
  );
}
