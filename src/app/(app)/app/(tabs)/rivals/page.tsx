import type { Metadata } from "next";
import Link from "next/link";
import { RivalsView } from "@/components/app/rivals-view";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireEntitledUser } from "@/server/auth/entitled";
import { parseRivalParams } from "@/server/rivals/rivals";
import { loadRivals } from "@/server/rivals/rivals-supabase";
import { loadReplyProduct } from "@/server/store/feed-supabase";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { markRivalWrong, setSwitchAlerts } from "./actions";

export const metadata: Metadata = { title: "Rivals" };
export const dynamic = "force-dynamic";

/**
 * The Rivals tab (the founder's brief, 6 Dec 2026): posts about the user's competitors, labeled
 * switching, alternative, complaint or neutral, with a score and a one-line reason of ours.
 */
export default async function RivalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Layouts do not re-run on client navigation, so each page checks for itself.
  const user = await requireEntitledUser("/app/rivals");
  if (user === "confirming")
    return (
      <EmptyState title="Confirming your payment">
        Stripe has not told us about your payment yet. Refresh this page in a minute.
      </EmptyState>
    );
  const supabase = await createSupabaseServerClient();
  const product = await loadReplyProduct(supabase, user.id);
  if (!product)
    return (
      <EmptyState
        title="No product yet"
        action={
          <Link href="/app/onboarding" className={buttonClass("primary")}>
            Set up your product
          </Link>
        }
      >
        Paste your website and we will find what people say about your competitors.
      </EmptyState>
    );
  const filter = parseRivalParams(await searchParams);
  const page = await loadRivals(supabase, product.id, filter);
  return (
    <RivalsView
      filter={filter}
      cards={page.cards}
      hasMore={page.hasMore}
      counts={page.counts}
      rivals={product.competitors}
      switchAlerts={page.switchAlerts}
      now={new Date()}
      mark={markRivalWrong}
      setAlerts={setSwitchAlerts}
    />
  );
}
