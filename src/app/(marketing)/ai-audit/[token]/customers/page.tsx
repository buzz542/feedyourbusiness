import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { customersView } from "@/server/audit/customers";
import { createCustomerDeps } from "@/server/audit/customers-wiring";
import { loadAudit } from "@/server/audit/service";
import { auditStore } from "@/server/audit/wiring";
import { TRIAL_DAYS } from "@/server/billing/constants";
import { PRICE } from "../../../_components/price";
import { AuditMissing } from "../audit-states";
import { CustomersStep } from "../customers-view";
import { signupFromReport } from "../paywall";

export const dynamic = "force-dynamic";
/** The vendor check and the rating are quick calls; the search itself runs on the vendor's side. */
export const maxDuration = 60;

export const metadata: Metadata = {
  title: "People asking for what you built",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Step two of the free audit: the five best Reddit posts, once the search has finished. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await loadAudit(auditStore(), token, new Date());
  if (!row) return <AuditMissing />;
  // Only a finished, unclaimed audit: a claimed one is in an account, and never starts a paid search.
  if (row.status !== "done" || !row.result || row.claimedAt) redirect(`/ai-audit/${token}`);
  const deps = createCustomerDeps();
  // The step is off (switch, Reddit or a key): back to the report, which has no Next button.
  if (!deps.enabled()) redirect(`/ai-audit/${token}`);
  const audit = {
    token: row.token,
    brand: row.brand ?? row.domain,
    domain: row.domain,
    questions: row.questions,
  };
  // The view starts the search itself when the report page has not (a direct visit), under the
  // same daily limit, and says "busy" when today's are spent.
  const view = await customersView(deps, audit);
  return (
    <CustomersStep
      view={view}
      token={row.token}
      domain={row.domain}
      unlockHref={signupFromReport(row.token)}
      unlockLabel={TRIAL_DAYS > 0 ? `Start ${TRIAL_DAYS}-day free trial` : "Start the Founder plan"}
      priceLine={
        TRIAL_DAYS > 0
          ? `Free for ${TRIAL_DAYS} days, then ${PRICE} a month on the Founder plan, tax included where it applies. A card is required to start the trial.`
          : `${PRICE} a month on the Founder plan, tax included where it applies.`
      }
    />
  );
}
