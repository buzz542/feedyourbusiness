import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdminClient } from "@/server/supabase/admin";
import type { Database } from "@/types/database";
import type { DraftCard, DrafterStore } from "./drafter";
import type { DraftPlatform } from "./rules";

/**
 * The drafter's store. Reads go through the signed-in user's client, so RLS decides which card
 * and which drafts they can see; the one write is insert_reply_draft through the service role,
 * which takes the daily cap under a lock. Nothing here logs text.
 */
export function createSupabaseDrafterStore(
  user: SupabaseClient<Database>,
  admin: AdminClient,
): DrafterStore {
  return {
    async loadCard(productPostId): Promise<DraftCard | null> {
      const { data: item, error } = await user
        .from("feed_items")
        .select("id, product_id, source, community, category, reason, excerpt")
        .eq("id", productPostId)
        .maybeSingle();
      if (error) throw new Error("DraftCardReadError");
      if (!item?.id || !item.product_id) return null;
      const { data: product, error: productError } = await user
        .from("products")
        .select("name, one_liner, description")
        .eq("id", item.product_id)
        .maybeSingle();
      if (productError) throw new Error("DraftProductReadError");
      if (!product) return null;
      return {
        productPostId: item.id,
        productId: item.product_id,
        source: item.source ?? "",
        community: item.community ?? null,
        category: item.category ?? "",
        reason: item.reason ?? "",
        excerpt: item.excerpt ?? "",
        product: {
          name: product.name,
          oneLiner: product.one_liner,
          description: product.description,
        },
      };
    },

    async draftsToday(productId: string, platform: DraftPlatform, dayStart: Date) {
      const { count, error } = await user
        .from("reply_drafts")
        .select("id", { count: "exact", head: true })
        .eq("product_id", productId)
        .eq("platform", platform)
        .gte("created_at", dayStart.toISOString());
      if (error) throw new Error("DraftCountError");
      return count ?? 0;
    },

    async recentTexts(productId: string, since: Date) {
      const { data, error } = await user
        .from("reply_drafts")
        .select("draft_text, final_text")
        .eq("product_id", productId)
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new Error("DraftRecentError");
      return (data ?? []).map((r) => r.final_text ?? r.draft_text);
    },

    async insert(productPostId: string, text: string, cap: number, now: Date) {
      const { data, error } = await admin.rpc("insert_reply_draft", {
        p_product_post_id: productPostId,
        p_draft_text: text,
        p_cap: cap,
        p_now: now.toISOString(),
      });
      if (error) throw new Error("DraftInsertError");
      return (data as string | null) ?? null;
    },
  };
}

export interface CardDraft {
  id: string;
  text: string;
  finalText: string | null;
  status: "drafted" | "sent";
}

/** The latest draft for each card on the page, through the user's client (RLS). */
export async function loadCardDrafts(
  user: SupabaseClient<Database>,
  productPostIds: readonly string[],
): Promise<Record<string, CardDraft>> {
  if (productPostIds.length === 0) return {};
  const { data, error } = await user
    .from("reply_drafts")
    .select("id, product_post_id, draft_text, final_text, status, created_at")
    .in("product_post_id", [...productPostIds])
    .order("created_at", { ascending: false });
  if (error) return {};
  const out: Record<string, CardDraft> = {};
  for (const row of data ?? []) {
    if (!row.product_post_id || out[row.product_post_id]) continue;
    out[row.product_post_id] = {
      id: row.id,
      text: row.draft_text,
      finalText: row.final_text,
      status: row.status === "sent" ? "sent" : "drafted",
    };
  }
  return out;
}
