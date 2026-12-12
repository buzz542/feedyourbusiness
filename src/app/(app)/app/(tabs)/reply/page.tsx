import type { Metadata } from "next";
import Link from "next/link";
import { ReplyView } from "@/components/app/reply-view";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { loadAccount } from "@/server/auth/account";
import { requireEntitledUser } from "@/server/auth/entitled";
import { entitlementsFor } from "@/server/billing/tiers";
import { firstRunActive, firstRunStartedAt } from "@/server/pipeline/first-run";
import { loadFirstRunProgress } from "@/server/pipeline/first-run-server";
import { loadSourceProblems } from "@/server/pipeline/source-health-server";
import { isFeedSource, parseFeedParams, withEnabledSource } from "@/server/store/feed";
import { loadCardDrafts } from "@/server/drafts/supabase-drafts";
import { loadFeed, loadReplyProduct } from "@/server/store/feed-supabase";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { collectSources, linkSources } from "@/sources/registry";
import { markConversationOpened, markReplySent, setPostState, suggestReply } from "./actions";

export const metadata: Metadata = { title: "Reply" };
export const dynamic = "force-dynamic";

/**
 * The Reply tab (docs/PLAN.md 4.4): checks entitlement, loads the product and the feed, and hands
 * them to ReplyView (src/components/app/reply-view.tsx), which renders the main column.
 */
export default async function ReplyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Back from Checkout, the welcome step confirms the session and applies the billing patch before
  // the entitlement check, then starts the first run (7.3). Layouts do not re-run on client
  // navigation, so each page checks for itself (10.4).
  const search = await searchParams;
  const sessionId = Array.isArray(search.session_id) ? search.session_id[0] : search.session_id;
  const user = await requireEntitledUser(
    "/app/reply",
    search.welcome === "1" ? { sessionId } : undefined,
  );
  if (user === "confirming")
    return (
      <EmptyState title="Confirming your payment">
        Stripe has not told us about your payment yet. This usually takes a few seconds. Refresh
        this page in a minute.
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
        Paste your website and we will find the posts worth replying to.
      </EmptyState>
    );

  const sources = collectSources()
    .map((s) => s.id)
    .filter(isFeedSource);
  const filter = withEnabledSource(parseFeedParams(search), sources);
  const now = new Date();
  const [progress, problems] = await Promise.all([
    loadFirstRunProgress(product.id),
    // A convenience: if the jobs cannot be read, the feed shows without the notice.
    loadSourceProblems(product.id, sources, now).catch((error: unknown) => {
      console.error(
        `[reply] source health failed: ${error instanceof Error ? error.name : "UnknownError"}`,
      );
      return [];
    }),
  ]);
  const feed = await loadFeed(supabase, product.id, filter, now, product.threshold);
  // Starter has no suggested replies (the founder, 12 Dec 2026): the cards show no suggest button.
  const suggestions = entitlementsFor((await loadAccount(user.id)).plan).suggestedReplies;
  const cardIds = feed.items.map((i) => i.id);
  const drafts = await loadCardDrafts(supabase, cardIds);

  return (
    <ReplyView
      filter={filter}
      defaultMin={product.threshold}
      feed={feed}
      now={now}
      rivals={product.competitors}
      sources={sources}
      terms={product.terms}
      subreddits={product.subreddits}
      links={linkSources()}
      firstRun={firstRunActive(progress) ? progress : null}
      firstRunStartedAt={firstRunStartedAt(progress)}
      sourceProblems={problems}
      setState={setPostState}
      markOpened={markConversationOpened}
      drafts={drafts}
      suggest={suggestions ? suggestReply : undefined}
      markSent={markReplySent}
    />
  );
}
