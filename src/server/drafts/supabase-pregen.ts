import "server-only";
import type { AdminClient } from "@/server/supabase/admin";
import { DRAFTABLE_SOURCES } from "./rules";
import type { DraftCardRef } from "./pregenerate";

/**
 * The cards a product stored since a date that may be drafted, read with the service role inside
 * a job (there is no signed-in user). Hidden cards are skipped; Hacker News is never drafted.
 * Returns ids and sources only.
 */
/**
 * Only the 40 most relevant cards of a run are written ahead of time (code review, 8 Dec 2026): a
 * suggestion costs about half a cent, and a first run can store hundreds of cards. The rest are
 * written when the user asks, from the same cap and budget.
 */
export const MAX_PREGENERATED_PER_RUN = 40;

export async function newDraftableCards(
  admin: AdminClient,
  productId: string,
  since: Date,
): Promise<DraftCardRef[]> {
  const { data, error } = await admin
    .from("feed_items")
    .select("id, source")
    .eq("product_id", productId)
    .gte("created_at", since.toISOString())
    .in("source", [...DRAFTABLE_SOURCES])
    .neq("state", "hidden")
    .order("relevance", { ascending: false, nullsFirst: false })
    .limit(MAX_PREGENERATED_PER_RUN);
  if (error) throw new Error("DraftQueueReadError");
  const cards = data ?? [];
  if (cards.length === 0) return [];
  // A card that already has a suggestion is never written again (the job key changed on 13 Dec
  // 2026 so cards whose first tries failed are retried).
  const drafted = await admin
    .from("reply_drafts")
    .select("product_post_id")
    .in(
      "product_post_id",
      cards.map((c) => c.id),
    );
  if (drafted.error) throw new Error("DraftQueueReadError");
  const have = new Set((drafted.data ?? []).map((r) => r.product_post_id));
  return cards.filter((c) => !have.has(c.id)).map((row) => ({ id: row.id, source: row.source }));
}
