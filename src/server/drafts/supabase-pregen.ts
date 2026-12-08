import "server-only";
import type { AdminClient } from "@/server/supabase/admin";
import { DRAFTABLE_SOURCES } from "./rules";
import type { DraftCardRef } from "./pregenerate";

/**
 * The cards a product stored since a date that may be drafted, read with the service role inside
 * a job (there is no signed-in user). Hidden cards are skipped; Hacker News is never drafted.
 * Returns ids and sources only.
 */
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
    .limit(500);
  if (error) throw new Error("DraftQueueReadError");
  return (data ?? []).map((row) => ({ id: row.id, source: row.source }));
}
