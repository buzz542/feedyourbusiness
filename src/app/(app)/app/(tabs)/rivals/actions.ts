"use server";

import { z } from "zod";
import { requireEntitledUser } from "@/server/auth/entitled";
import { CORRECTIONS } from "@/server/rivals/rivals";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSupabaseServerClient } from "@/server/supabase/server";

const Marked = z.object({ id: z.uuid(), correct: z.enum(CORRECTIONS) });

/**
 * "This label is wrong" (the founder's brief, 6 Dec 2026). The card is read through the user's
 * own client first (RLS), and the database function copies our label and paraphrase from the card:
 * what the user chooses here is only one of five fixed words, so a correction can tune the
 * classifier but never put text of the user's in its prompt.
 */
export async function markRivalWrong(input: {
  id: string;
  correct: string;
}): Promise<{ ok: boolean }> {
  const user = await requireEntitledUser("/app/rivals");
  if (user === "confirming") return { ok: false };
  const parsed = Marked.safeParse(input);
  if (!parsed.success) return { ok: false };
  const supabase = await createSupabaseServerClient();
  const seen = await supabase
    .from("feed_items")
    .select("id")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (seen.error || !seen.data) return { ok: false };
  const { data, error } = await createSupabaseAdminClient().rpc("record_rival_feedback", {
    p_owner: user.id,
    p_product_post_id: parsed.data.id,
    p_correct: parsed.data.correct,
  });
  return { ok: !error && data === true };
}

/** The opt-in rival switch alert email (off by default): the owner's own column, through RLS. */
export async function setSwitchAlerts(on: boolean): Promise<{ ok: boolean }> {
  const user = await requireEntitledUser("/app/rivals");
  if (user === "confirming" || typeof on !== "boolean") return { ok: false };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .update({ switch_alerts: on })
    .eq("owner_id", user.id)
    .select("id");
  return { ok: !error && (data?.length ?? 0) === 1 };
}
