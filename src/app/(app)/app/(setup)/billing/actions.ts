"use server";

import { getBillingDeps } from "@/server/billing/deps";
import { createCheckoutHandler } from "@/server/billing/handlers";
import { DEFAULT_TIER, isTierId, type TierId } from "@/server/billing/tiers";

/**
 * Start Checkout from /app/billing (docs/PLAN.md 10.1, 10.2). Runs the checkout handler itself, so
 * every rule holds here too (allowlist, terms, confirmed product, one subscription, consent);
 * server actions also get Next's origin check (12.2).
 */
export async function startCheckout(
  tier: TierId,
  consent: boolean,
  plan: "trial" | "now" = "trial",
): Promise<{ url?: string; error?: string }> {
  // The handler checks the tier again (on sale, priced): this only keeps the body well formed.
  const chosen = isTierId(tier) ? tier : DEFAULT_TIER;
  let deps;
  try {
    deps = getBillingDeps();
  } catch {
    return { error: "billing_unavailable" };
  }
  const site = deps.config.siteUrl;
  const response = await createCheckoutHandler(deps)(
    new Request(`${site}/api/billing/checkout`, {
      method: "POST",
      headers: { origin: site, "content-type": "application/json" },
      body: JSON.stringify({
        consent: consent === true,
        plan: plan === "now" ? "now" : "trial",
        tier: chosen,
      }),
    }),
  );
  const body = (await response.json()) as { url?: string; error?: string };
  return response.ok && body.url
    ? { url: body.url }
    : { error: body.error ?? "billing_unavailable" };
}
