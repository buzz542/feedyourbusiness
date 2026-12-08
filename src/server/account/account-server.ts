import "server-only";
import { loadOwnedAudits } from "@/server/audit/owned";
import { loadOwnedRunRows } from "@/server/audit/owned-runs";
import { createSupabaseEventStore } from "@/server/analytics/supabase-events";
import { track } from "@/server/analytics/track";
import { BillingConfigError } from "@/server/billing/config";
import { getBillingCore } from "@/server/billing/deps";
import type { BillingStripe } from "@/server/billing/ports";
import { createSupabaseProfileStore } from "@/server/billing/supabase-store";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { readAllPages } from "@/server/store/pages";
import { createSupabaseServerClient } from "@/server/supabase/server";
import type { AccountDeletionDeps } from "./delete-account";
import type { ExportSource } from "./export";

class AccountDataError extends Error {
  override name = "AccountDataError";
  constructor(readonly code: string | undefined) {
    super("Could not read or change account data");
  }
}

class BillingNotConfiguredError extends Error {
  override name = "BillingNotConfiguredError";
}

/**
 * Deletion runs with the service role: the user cannot delete their own auth row (10.6). Stripe is
 * loaded only when there is something to ask it: without billing configured no subscription can
 * exist here, so an account with no Stripe ids is still deleted; one with ids is not, until Stripe
 * can cancel them.
 */
export function accountDeletionDeps(): AccountDeletionDeps {
  const admin = createSupabaseAdminClient();
  const store = createSupabaseProfileStore(admin);
  let stripe: BillingStripe | null | undefined;
  const billing = () => {
    if (stripe === undefined) {
      try {
        stripe = getBillingCore().stripe;
      } catch (error) {
        // Not configured means no subscription can exist here; any other error is real.
        if (!(error instanceof BillingConfigError)) throw error;
        stripe = null;
      }
    }
    return stripe;
  };
  const required = () => {
    const s = billing();
    if (!s) throw new BillingNotConfiguredError("Stripe is needed to cancel a subscription");
    return s;
  };
  return {
    getBillingProfile: (userId) => store.getBillingProfile(userId),
    cancelSubscriptionNow: (id) => required().cancelNow(id),
    liveSubscriptionIds: (customerId) => required().liveSubscriptionIds(customerId),
    liveSubscriptionIdsForUser: async (userId) =>
      billing()?.liveSubscriptionIdsForUser(userId) ?? [],
    async writeAudit(entry) {
      const { error } = await admin.from("audit_log").insert(entry);
      if (error) throw new AccountDataError(error.code);
    },
    async deleteAuthUser(userId) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw new AccountDataError(error.code);
    },
    async track(name, userId) {
      await track(createSupabaseEventStore(), name, userId);
    },
  };
}

/**
 * The export reads through the user's own client: RLS keeps every other account out (10.7). The
 * user's own events are deny-all to API roles, so they are read with the service role, filtered
 * to this user.
 */
export async function loadAccountExport(
  userId: string,
  email: string | null,
): Promise<ExportSource> {
  const db = await createSupabaseServerClient();
  const product = await db.from("products").select("*").eq("owner_id", userId).maybeSingle();
  if (product.error) throw new AccountDataError(product.error.code);
  const productId = product.data?.id ?? "00000000-0000-0000-0000-000000000000";
  const [profile, terms, competitors] = await Promise.all([
    db.from("profiles").select("*").eq("id", userId).maybeSingle(),
    db.from("search_terms").select("*").eq("product_id", productId).order("created_at"),
    db.from("competitors").select("*").eq("product_id", productId).order("created_at"),
  ]);
  for (const r of [profile, terms, competitors])
    if (r.error) throw new AccountDataError(r.error.code);
  const admin = createSupabaseAdminClient();
  const events = await readAllPages(async (from, to) => {
    const page = await admin
      .from("events")
      .select("id, name, props, at")
      .eq("user_id", userId)
      .order("at")
      .order("id")
      .range(from, to);
    if (page.error) throw new AccountDataError(page.error.code);
    return page.data ?? [];
  });
  const replyDrafts = await readAllPages(async (from, to) => {
    const page = await db
      .from("reply_drafts")
      .select("platform, draft_text, final_text, status, created_at, sent_at")
      .eq("product_id", productId)
      .order("created_at")
      .order("id")
      .range(from, to);
    if (page.error) throw new AccountDataError(page.error.code);
    return page.data ?? [];
  });
  const trackedLinks = await readAllPages(async (from, to) => {
    const page = await db
      .from("tracked_links")
      .select("id, code, destination, platform, label, created_at")
      .eq("product_id", productId)
      .order("created_at")
      .order("id")
      .range(from, to);
    if (page.error) throw new AccountDataError(page.error.code);
    return page.data ?? [];
  });
  const totals = await db.rpc("link_click_totals", {
    p_product_id: productId,
    p_now: new Date().toISOString(),
  });
  if (totals.error) throw new AccountDataError(totals.error.code);
  const clicksById = new Map((totals.data ?? []).map((t) => [t.link_id, Number(t.total)]));
  const customerMarks = await readAllPages(async (from, to) => {
    const page = await db
      .from("customer_marks")
      .select("id, created_at, revenue_minor, currency")
      .eq("product_id", productId)
      .order("created_at")
      .order("id")
      .range(from, to);
    if (page.error) throw new AccountDataError(page.error.code);
    return page.data ?? [];
  });
  const feed = await readAllPages(async (from, to) => {
    const page = await db
      .from("feed_items")
      .select(
        "id, url, source, community, posted_at, created_at, state, relevance, category, reason, tool_mentioned, switching, rival_issue, rival_sentiment",
      )
      .eq("product_id", productId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to);
    if (page.error) throw new AccountDataError(page.error.code);
    return page.data ?? [];
  });
  // Claimed audits, through the user's own client: row-level security returns only theirs.
  const aiAudits = await loadOwnedAudits(db);
  const aiAuditRuns = await loadOwnedRunRows(db);
  return {
    email,
    profile: profile.data,
    product: product.data,
    terms: terms.data ?? [],
    competitors: competitors.data ?? [],
    feed,
    events,
    replyDrafts,
    trackedLinks: trackedLinks.map((l) => ({ ...l, clicks: clicksById.get(l.id) ?? 0 })),
    customerMarks,
    aiAuditRuns,
    aiAudits: aiAudits.map((a) => ({
      domain: a.domain,
      url: a.url,
      brand: a.brand,
      questions: a.questions,
      result: a.report,
      run_at: a.runAt?.toISOString() ?? null,
      claimed_at: a.claimedAt.toISOString(),
    })),
  };
}
