import type { Metadata } from "next";
import { GetFoundView } from "@/components/app/get-found-view";
import { EmptyState } from "@/components/ui/empty-state";
import { requireEntitledUser } from "@/server/auth/entitled";
import { getFoundPlan } from "@/server/audit/get-found";
import { loadOwnedAudits } from "@/server/audit/owned";
import { createSupabaseServerClient } from "@/server/supabase/server";

export const metadata: Metadata = { title: "Get found" };
export const dynamic = "force-dynamic";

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
  const supabase = await createSupabaseServerClient();
  const audits = await loadOwnedAudits(supabase).catch((error: unknown) => {
    console.error(`[get-found] ${error instanceof Error ? error.name : "UnknownError"}`);
    return [];
  });
  const latest = audits[0];
  return <GetFoundView plan={latest ? getFoundPlan(latest.report, latest.domain) : null} />;
}
