import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import {
  CORRECTIONS,
  RIVAL_COLUMNS,
  RIVAL_INTENTS,
  RIVAL_PAGE_SIZE,
  toRivalCard,
  type Correction,
  type RivalCard,
  type RivalFilter,
  type RivalIntentName,
  type RivalRow,
} from "./rivals";

class RivalsLoadError extends Error {
  override name = "RivalsLoadError";
}

export interface RivalsPage {
  cards: RivalCard[];
  hasMore: boolean;
  /** Per intent, with the competitor filter applied but not the intent filter. */
  counts: Record<RivalIntentName, number>;
  switchAlerts: boolean;
}

/**
 * The Rivals tab through the signed-in user's client (RLS applies): posts that carry a rival
 * label, newest first, hidden ones left out. Reads the view's label columns only, never the post
 * text, so nothing here can show a quote.
 */
export async function loadRivals(
  client: SupabaseClient<Database>,
  productId: string,
  filter: RivalFilter,
): Promise<RivalsPage> {
  const limit = filter.page * RIVAL_PAGE_SIZE;
  const countOf = (intent: RivalIntentName) => {
    const q = client
      .from("feed_items")
      .select("id", { count: "exact", head: true })
      .eq("product_id", productId)
      .not("rival_issue", "is", null)
      .neq("state", "hidden")
      .eq("rival_intent", intent);
    return filter.rival ? q.eq("competitor_id", filter.rival) : q;
  };
  const list = () => {
    let q = client
      .from("feed_items")
      .select(RIVAL_COLUMNS)
      .eq("product_id", productId)
      .not("rival_issue", "is", null)
      .neq("state", "hidden");
    if (filter.rival) q = q.eq("competitor_id", filter.rival);
    if (filter.intent) q = q.eq("rival_intent", filter.intent);
    return q
      .order("posted_at", { ascending: false })
      .order("id", { ascending: true })
      .range(0, limit);
  };

  const [rows, feedback, product, ...counts] = await Promise.all([
    list(),
    client
      .from("rival_feedback")
      .select("product_post_id, correct_intent")
      .eq("product_id", productId)
      .order("created_at", { ascending: false })
      .limit(100),
    client.from("products").select("switch_alerts").eq("id", productId).maybeSingle(),
    ...RIVAL_INTENTS.map(countOf),
  ]);
  if (rows.error) throw new RivalsLoadError(rows.error.code);
  if (product.error) throw new RivalsLoadError(product.error.code);
  for (const c of counts) if (c.error) throw new RivalsLoadError(c.error.code);

  const marks = new Map<string, Correction>();
  for (const f of feedback.data ?? [])
    if (f.product_post_id && (CORRECTIONS as readonly string[]).includes(f.correct_intent))
      marks.set(f.product_post_id, f.correct_intent as Correction);

  const data = (rows.data ?? []) as unknown as RivalRow[];
  return {
    cards: data.slice(0, limit).map((r) => toRivalCard(r, marks.get(r.id) ?? null)),
    hasMore: data.length > limit,
    counts: Object.fromEntries(
      RIVAL_INTENTS.map((intent, i) => [intent, counts[i]?.count ?? 0]),
    ) as Record<RivalIntentName, number>,
    switchAlerts: product.data?.switch_alerts ?? false,
  };
}
