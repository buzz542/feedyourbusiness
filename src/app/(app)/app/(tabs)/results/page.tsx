import type { Metadata } from "next";
import Link from "next/link";
import { ResultsView } from "@/components/app/results-view";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireEntitledUser } from "@/server/auth/entitled";
import { loadResultsPage } from "@/server/proof/supabase-proof";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { createTrackedLink, deleteTrackedLink, markCustomer } from "./actions";

export const metadata: Metadata = { title: "Results" };
export const dynamic = "force-dynamic";

/** The Results tab (the founder's brief, 6 Dec 2026): replies posted, tracked link clicks, customers. */
export default async function ResultsPage() {
  const user = await requireEntitledUser("/app/results");
  if (user === "confirming")
    return (
      <EmptyState title="Confirming your payment">
        Stripe has not told us about your payment yet. Refresh this page in a minute.
      </EmptyState>
    );
  const supabase = await createSupabaseServerClient();
  const page = await loadResultsPage(supabase, user.id, new Date());
  if (!page)
    return (
      <EmptyState
        title="No product yet"
        action={
          <Link href="/app/onboarding" className={buttonClass("primary")}>
            Set up your product
          </Link>
        }
      >
        Paste your website and your results will show here.
      </EmptyState>
    );
  return (
    <ResultsView
      results={page.results}
      siteUrl={process.env.NEXT_PUBLIC_SITE_URL ?? ""}
      createLink={createTrackedLink}
      deleteLink={deleteTrackedLink}
      markCustomer={markCustomer}
    />
  );
}
