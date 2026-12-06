"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireEntitledUser } from "@/server/auth/entitled";
import { CURRENCIES, parseAmount } from "@/server/proof/money";
import { checkDestination, LINK_PLATFORMS } from "@/server/proof/links";
import { createSupabaseServerClient } from "@/server/supabase/server";

/**
 * Results actions (the founder's brief, 6 Dec 2026). Everything goes through the signed-in user's
 * own client, so row level security and the database's checks decide what is allowed. Nothing here
 * stores a name, an email or free text about a customer.
 */

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const NewLink = z.object({
  destination: z.string().max(600),
  platform: z.enum(LINK_PLATFORMS).nullable(),
  label: z.string().max(200),
});

async function ownProduct() {
  const user = await requireEntitledUser("/app/results");
  if (user === "confirming") return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select("id, url")
    .eq("owner_id", user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return { supabase, product: data };
}

export async function createTrackedLink(input: {
  destination: string;
  platform: string | null;
  label: string;
}): Promise<ActionResult> {
  const parsed = NewLink.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const own = await ownProduct();
  if (!own) return { ok: false, error: "unavailable" };
  const destination = checkDestination(parsed.data.destination, own.product.url);
  if (!destination) return { ok: false, error: "destination" };
  const label = parsed.data.label.trim().replace(/\s+/g, " ");
  if (label.length > 60) return { ok: false, error: "label" };
  const { error } = await own.supabase.from("tracked_links").insert({
    product_id: own.product.id,
    destination,
    platform: parsed.data.platform,
    label: label || null,
  });
  if (error)
    return { ok: false, error: error.message.includes("at most 50") ? "limit" : "unavailable" };
  revalidatePath("/app/results");
  return { ok: true };
}

export async function deleteTrackedLink(id: string): Promise<ActionResult> {
  const own = await ownProduct();
  if (!own || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const { data, error } = await own.supabase
    .from("tracked_links")
    .delete()
    .eq("id", id)
    .select("id");
  if (error || (data?.length ?? 0) !== 1) return { ok: false, error: "unavailable" };
  revalidatePath("/app/results");
  return { ok: true };
}

const Mark = z.object({
  productPostId: z.uuid().nullable(),
  linkId: z.uuid().nullable(),
  amount: z.string().max(30).nullable(),
  currency: z.enum(CURRENCIES).nullable(),
});

/** "This became a customer": on a card, or on a tracked link, with the revenue if the user gives it. */
export async function markCustomer(input: {
  productPostId: string | null;
  linkId: string | null;
  amount: string | null;
  currency: string | null;
}): Promise<ActionResult<{ id: string }>> {
  const parsed = Mark.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { productPostId, linkId, amount, currency } = parsed.data;
  let revenueMinor: number | null = null;
  if (amount && amount.trim()) {
    revenueMinor = parseAmount(amount);
    if (revenueMinor === null || !currency) return { ok: false, error: "amount" };
  }
  const own = await ownProduct();
  if (!own) return { ok: false, error: "unavailable" };
  const { data, error } = await own.supabase
    .from("customer_marks")
    .insert({
      product_id: own.product.id,
      product_post_id: productPostId,
      tracked_link_id: linkId,
      revenue_minor: revenueMinor,
      currency: revenueMinor === null ? null : currency,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "unavailable" };
  revalidatePath("/app/results");
  return { ok: true, id: data.id };
}

export async function unmarkCustomer(id: string): Promise<ActionResult> {
  const own = await ownProduct();
  if (!own || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const { data, error } = await own.supabase
    .from("customer_marks")
    .delete()
    .eq("id", id)
    .select("id");
  if (error || (data?.length ?? 0) !== 1) return { ok: false, error: "unavailable" };
  revalidatePath("/app/results");
  return { ok: true };
}
