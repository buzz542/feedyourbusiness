import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { buildResults, type CustomerInput, type LinkInput, type Results } from "./results";

/**
 * The Results tab's reads, through the signed-in user's own client (row level security shows
 * each user their own rows). Logs error class names only.
 */

class ProofReadError extends Error {
  override name = "ProofReadError";
}
const must = <T>(result: { data: T; error: unknown }): T => {
  if (result.error) throw new ProofReadError();
  return result.data;
};

const REPLY_PLATFORMS = ["reddit", "x", "bluesky"] as const;
const DAY_MS = 86_400_000;

export interface ResultsPage {
  product: { id: string; url: string | null };
  results: Results;
  customers: {
    id: string;
    linkId: string | null;
    revenueMinor: number | null;
    currency: string | null;
  }[];
}

export async function loadResultsPage(
  db: SupabaseClient<Database>,
  ownerId: string,
  now: Date,
): Promise<ResultsPage | null> {
  const product = must(
    await db
      .from("products")
      .select("id, url")
      .eq("owner_id", ownerId)
      .order("created_at")
      .limit(1)
      .maybeSingle(),
  );
  if (!product) return null;

  const weekAgo = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const sentCount = async (platform: string, since?: string) => {
    let q = db
      .from("reply_drafts")
      .select("id", { count: "exact", head: true })
      .eq("product_id", product.id)
      .eq("platform", platform)
      .eq("status", "sent");
    if (since) q = q.gte("sent_at", since);
    const { count, error } = await q;
    if (error) throw new ProofReadError();
    return count ?? 0;
  };

  const [links, totals, customers] = await Promise.all([
    db
      .from("tracked_links")
      .select("id, code, label, platform, destination, created_at")
      .eq("product_id", product.id)
      .order("created_at", { ascending: false })
      .limit(50),
    db.rpc("link_click_totals", { p_product_id: product.id, p_now: now.toISOString() }),
    db
      .from("customer_marks")
      .select("id, product_post_id, tracked_link_id, revenue_minor, currency, created_at")
      .eq("product_id", product.id)
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);
  const counts = await Promise.all(
    REPLY_PLATFORMS.flatMap((p) => [sentCount(p), sentCount(p, weekAgo)]),
  );

  const totalById = new Map(
    (must(totals) ?? []).map((t) => [
      t.link_id,
      { total: Number(t.total), recent: Number(t.recent) },
    ]),
  );
  const linkInputs: LinkInput[] = (must(links) ?? []).map((l) => ({
    id: l.id,
    code: l.code,
    label: l.label,
    platform: l.platform,
    destination: l.destination,
    createdAt: new Date(l.created_at),
    clicks: totalById.get(l.id)?.total ?? 0,
    recentClicks: totalById.get(l.id)?.recent ?? 0,
  }));
  const customerRows = must(customers) ?? [];
  const customerInputs: CustomerInput[] = customerRows.map((c) => ({
    id: c.id,
    productPostId: c.product_post_id,
    linkId: c.tracked_link_id,
    revenueMinor: c.revenue_minor,
    currency: c.currency,
    createdAt: new Date(c.created_at),
  }));

  const replies: Record<string, { total: number; recent: number }> = {};
  REPLY_PLATFORMS.forEach((p, i) => {
    replies[p] = { total: counts[i * 2] ?? 0, recent: counts[i * 2 + 1] ?? 0 };
  });

  return {
    product: { id: product.id, url: product.url },
    results: buildResults({ now, replies, links: linkInputs, customers: customerInputs }),
    customers: customerInputs.map((c) => ({
      id: c.id,
      linkId: c.linkId,
      revenueMinor: c.revenueMinor,
      currency: c.currency,
    })),
  };
}

export interface CardCustomer {
  id: string;
  revenueMinor: number | null;
  currency: string | null;
}

/** The customer mark on each card on the page, by card id. */
export async function loadCardCustomers(
  db: SupabaseClient<Database>,
  productPostIds: readonly string[],
): Promise<Record<string, CardCustomer>> {
  if (productPostIds.length === 0) return {};
  const out: Record<string, CardCustomer> = {};
  for (let i = 0; i < productPostIds.length; i += 100) {
    const { data, error } = await db
      .from("customer_marks")
      .select("id, product_post_id, revenue_minor, currency")
      .in("product_post_id", productPostIds.slice(i, i + 100));
    if (error) {
      console.error("[reply] customer marks read failed: ProofReadError");
      return {};
    }
    for (const row of data ?? [])
      if (row.product_post_id)
        out[row.product_post_id] = {
          id: row.id,
          revenueMinor: row.revenue_minor,
          currency: row.currency,
        };
  }
  return out;
}
