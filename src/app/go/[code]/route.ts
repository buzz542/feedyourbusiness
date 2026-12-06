import { createGoHandler } from "@/server/proof/go";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

/**
 * A tracked link: /go/<code> counts the click and sends the visitor to the user's own site with
 * UTM tags. No cookie, no stored address or browser. Crawlers and previews are redirected but
 * not counted.
 */
export const dynamic = "force-dynamic";

const handler = createGoHandler({
  clock: { now: () => new Date() },
  async lookup(code, now, count) {
    const { data, error } = await createSupabaseAdminClient().rpc("record_link_click", {
      p_code: code,
      p_now: now.toISOString(),
      p_count: count,
    });
    if (error) throw new Error("GoLookupError");
    const row = (
      data as { destination: string; platform: string | null; code: string }[] | null
    )?.[0];
    return row ?? null;
  },
});

export async function GET(request: Request, ctx: { params: Promise<{ code: string }> }) {
  return handler(request, (await ctx.params).code);
}

export async function HEAD(request: Request, ctx: { params: Promise<{ code: string }> }) {
  return handler(request, (await ctx.params).code);
}
