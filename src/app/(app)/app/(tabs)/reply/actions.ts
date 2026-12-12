"use server";

import { after } from "next/server";
import { z } from "zod";
import type { SuggestOutcome } from "@/components/app/reply-draft";
import { track } from "@/server/analytics/track";
import { createSupabaseEventStore } from "@/server/analytics/supabase-events";
import { loadAccount } from "@/server/auth/account";
import { requireEntitledUser } from "@/server/auth/entitled";
import { entitlementsFor } from "@/server/billing/tiers";
import { requireAppUser } from "@/server/auth/session";
import { createReplyDrafter } from "@/server/drafts/drafter";
import { draftCap, replyBudgetUsd } from "@/server/drafts/rules";
import { createSupabaseDrafterStore } from "@/server/drafts/supabase-drafts";
import { createLlmFromEnv } from "@/server/llm";
import { createPostStateAction } from "@/server/reply/post-state";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSupabaseServerClient } from "@/server/supabase/server";

/** Save, Mark replied, Hide and Undo (docs/PLAN.md 4.4): `state` only, through the user's client. */
export async function setPostState(input: {
  id: string;
  state: "new" | "saved" | "replied" | "hidden";
}): Promise<{ ok: boolean }> {
  const user = await requireAppUser("/app/reply");
  const supabase = await createSupabaseServerClient();
  const result = await createPostStateAction({
    async setState(id, state) {
      const { data, error } = await supabase
        .from("product_posts")
        .update({ state })
        .eq("id", id)
        .select("id");
      return !error && (data?.length ?? 0) === 1;
    },
    // A user's first save is recorded after the response: after the first, every save would
    // otherwise wait on an insert the database refuses as already recorded.
    track: async (name, userId) => {
      if (name === "first_conversation_saved")
        after(() => track(createSupabaseEventStore(), name, userId).then(() => undefined));
      else await track(createSupabaseEventStore(), name, userId);
    },
  })(user.id, input);
  // No revalidation: the card stays on screen with its Undo; the next visit reads the new state.
  return result;
}

/**
 * A user's first opened conversation (the founder's redesign brief): recorded once, by the
 * database (events_first_once); later calls change nothing. No post id or text is recorded.
 */
export async function markConversationOpened(): Promise<void> {
  const user = await requireAppUser("/app/reply");
  await track(createSupabaseEventStore(), "first_conversation_opened", user.id);
}

const SUGGEST_ERRORS: Record<string, string> = {
  invalid:
    "We could not write a suggestion that follows the rules for this one. Write it yourself.",
  refusal: "We could not suggest a reply for this one. Write it yourself.",
  unavailable: "Suggestions are busy right now. Try again in a minute.",
  spend_cap: "Suggestions are paused for today. Write this one yourself.",
  budget:
    "You have used this month's share of suggestions. Write this one yourself, or come back next month.",
};

const SUGGEST_NOT_ON_PLAN =
  "Suggested replies come with the Founder and Growth plans. Write this one yourself, or email us to change plan.";

/**
 * Suggest a reply for one card (the founder, 6 Dec 2026). The user changes it and posts it
 * themselves; nothing is posted from here. The card is read through the user's client (RLS), the
 * draft is stored under the daily cap by insert_reply_draft. No text is logged.
 */
export async function suggestReply(productPostId: string): Promise<SuggestOutcome> {
  // Suggestions cost a model call, so only a paying or trialing account gets them.
  const entitled = await requireEntitledUser("/app/reply");
  if (entitled === "confirming")
    return {
      kind: "error",
      message: "Your payment is still being confirmed. Try again in a minute.",
    };
  // Starter has no suggested replies (the founder, 12 Dec 2026).
  if (!entitlementsFor((await loadAccount(entitled.id)).plan).suggestedReplies)
    return { kind: "error", message: SUGGEST_NOT_ON_PLAN };
  if (!z.string().uuid().safeParse(productPostId).success)
    return { kind: "error", message: "That post is no longer in your feed." };
  const user = await createSupabaseServerClient();
  const draft = createReplyDrafter({
    llm: createLlmFromEnv(),
    store: createSupabaseDrafterStore(user, createSupabaseAdminClient()),
    clock: { now: () => new Date() },
    cap: draftCap(),
    monthlyBudgetUsd: replyBudgetUsd(),
  });
  try {
    const result = await draft(productPostId);
    if (result.kind === "not_found")
      return { kind: "error", message: "That post is no longer in your feed." };
    if (result.kind === "failed")
      return { kind: "error", message: SUGGEST_ERRORS[result.reason] ?? SUGGEST_ERRORS.refusal! };
    return result;
  } catch (error) {
    console.error(
      `[reply] suggest failed: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
    return { kind: "error", message: "Could not suggest a reply. Try again." };
  }
}

const SentInput = z.object({
  draftId: z.string().uuid(),
  finalText: z.string().trim().min(1).max(2000),
});

/**
 * "I posted it": stores what the user actually posted and when, and marks the card replied. The
 * user's client may write only status, final_text and sent_at on their own drafts (RLS).
 */
export async function markReplySent(input: {
  draftId: string;
  finalText: string;
}): Promise<{ ok: boolean }> {
  await requireAppUser("/app/reply");
  const parsed = SentInput.safeParse(input);
  if (!parsed.success) return { ok: false };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("reply_drafts")
    .update({
      status: "sent",
      final_text: parsed.data.finalText,
      sent_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.draftId)
    .eq("status", "drafted")
    .select("product_post_id");
  if (error || data?.length !== 1) return { ok: false };
  const cardId = data[0]!.product_post_id;
  if (cardId) await supabase.from("product_posts").update({ state: "replied" }).eq("id", cardId);
  return { ok: true };
}
