import type { Metadata } from "next";
import Link from "next/link";
import { ThreadsPage } from "@/components/app/threads-view";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireEntitledUser } from "@/server/auth/entitled";
import { loadReplyProduct } from "@/server/store/feed-supabase";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { loadThreads } from "@/server/threads/wiring";

export const metadata: Metadata = { title: "Google threads" };
export const dynamic = "force-dynamic";
/** Up to five vendor searches in parallel on a cold cache. */
export const maxDuration = 60;

/** Reddit threads Google ranks for the product's searches (the founder, 13 Dec 2026). */
export default async function Page() {
  const user = await requireEntitledUser("/app/threads");
  if (user === "confirming")
    return (
      <EmptyState title="Confirming your payment">
        Stripe has not told us about your payment yet. Refresh this page in a minute.
      </EmptyState>
    );
  const product = await loadReplyProduct(await createSupabaseServerClient(), user.id);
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
        Paste your website and we will find the threads Google ranks for your buyers.
      </EmptyState>
    );
  return <ThreadsPage view={await loadThreads(product.id, product.terms)} />;
}
