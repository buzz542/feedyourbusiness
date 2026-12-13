import type { Metadata } from "next";
import { Suspense } from "react";
import { GetFoundUpgrade } from "@/components/app/get-found-upgrade";
import { GetFoundView } from "@/components/app/get-found-view";
import { loadAccount } from "@/server/auth/account";
import { entitlementsFor } from "@/server/billing/tiers";
import { EmptyState } from "@/components/ui/empty-state";
import { requireEntitledUser } from "@/server/auth/entitled";
import { buildFixes } from "@/server/audit/fixes";
import { getFoundPlan, type GetFoundPlan } from "@/server/audit/get-found";
import { buildInsights, rivalTrend, type Insights, type RivalTrend } from "@/server/audit/insights";
import { loadOwnedAudits } from "@/server/audit/owned";
import { loadAuditRuns } from "@/server/audit/owned-runs";
import type { AuditRun } from "@/server/audit/runs";
import { checkSite } from "@/server/audit/site-check";
import type { AuditReport } from "@/server/audit/rules";
import { fetchOwnSite } from "@/server/net/own-site";
import { createSupabaseServerClient } from "@/server/supabase/server";

export const metadata: Metadata = { title: "Get found" };
export const dynamic = "force-dynamic";
/** The own-site check makes at most 5 requests of 10 seconds each. */
export const maxDuration = 60;

/**
 * The own-site checks, streamed in after the rest of the page. They read only the user's own site
 * through fetchOwnSite(): no model, no stored result, run on every open and on "Check my site".
 */
async function WithSiteChecks({
  plan,
  report,
  domain,
  siteUrl,
  runs,
  insights,
  rivals,
}: {
  plan: GetFoundPlan;
  report: AuditReport;
  domain: string;
  siteUrl: string;
  runs: AuditRun[];
  insights: Insights;
  rivals?: RivalTrend;
}) {
  const site = await checkSite(siteUrl, { fetchPage: fetchOwnSite }).catch((error: unknown) => {
    console.error(`[get-found] ${error instanceof Error ? error.name : "UnknownError"}`);
    return null;
  });
  return (
    <GetFoundView
      plan={plan}
      site={site}
      runs={runs}
      insights={insights}
      rivals={rivals}
      fixes={buildFixes(report, domain, site?.kind === "checked" ? site : null)}
      domain={domain}
    />
  );
}

/**
 * The Get found tab (the founder, 8 Dec 2026): what the latest claimed audit says to fix. Reads
 * the user's own claimed audits through row-level security; no model call, no fetch of a cited page.
 */
export default async function GetFoundPage() {
  const user = await requireEntitledUser("/app/get-found");
  if (user === "confirming")
    return (
      <EmptyState title="Confirming your payment">
        Stripe has not told us about your payment yet. Refresh this page in a minute.
      </EmptyState>
    );
  // Starter has Find clients only (10 Dec 2026): no audit data is loaded for it.
  const can = entitlementsFor((await loadAccount(user.id)).plan);
  if (!can.getFound) return <GetFoundUpgrade />;
  const supabase = await createSupabaseServerClient();
  const audits = await loadOwnedAudits(supabase).catch((error: unknown) => {
    console.error(`[get-found] ${error instanceof Error ? error.name : "UnknownError"}`);
    return [];
  });
  const latest = audits[0];
  if (!latest) return <GetFoundView plan={null} />;
  const plan = getFoundPlan(latest.report, latest.domain);
  // The chart is a convenience: if the history cannot be read, the tab shows without it.
  const runs = await loadAuditRuns(supabase, latest.id).catch((error: unknown) => {
    console.error(`[get-found] ${error instanceof Error ? error.name : "UnknownError"}`);
    return [];
  });
  const insights = buildInsights(latest.report, latest.domain, runs);
  const rivals = can.rivalTrend ? rivalTrend(runs) : undefined;
  return (
    <Suspense
      fallback={
        <GetFoundView
          plan={plan}
          site="pending"
          runs={runs}
          insights={insights}
          rivals={rivals}
          fixes={buildFixes(latest.report, latest.domain, null)}
          domain={latest.domain}
        />
      }
    >
      <WithSiteChecks
        plan={plan}
        report={latest.report}
        domain={latest.domain}
        siteUrl={latest.url}
        runs={runs}
        insights={insights}
        rivals={rivals}
      />
    </Suspense>
  );
}
