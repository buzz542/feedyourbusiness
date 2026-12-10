import "server-only";
import { loadAccount } from "@/server/auth/account";
import { loadAllowlist } from "@/server/auth/allowlist";
import { enqueueFirstPaidRecheck, type RecheckTriggerDeps } from "@/server/audit/recheck-trigger";
import { recheckEnabled } from "@/server/audit/recheck-config";
import { createSupabaseJobStore } from "@/server/pipeline/supabase-jobs";
import { ensureFirstRun } from "@/server/pipeline/first-run-server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { loadBillingConfig } from "./config";
import { createSupabaseEventStore } from "@/server/analytics/supabase-events";
import { startFirstRunAfterEvent } from "./first-run-trigger";
import { priceIdsFromEnv } from "./tiers";
import { tiersMigrated } from "./tiers-ready";
import { recordTrialStarted } from "./trial-event";
import type { BillingDeps, createWebhookHandler } from "./handlers";
import { createStripeAdapter } from "./stripe-adapter";
import { createSupabaseProfileStore } from "./supabase-store";

let cached: Pick<BillingDeps, "config" | "stripe" | "store"> | undefined;

function core() {
  // Built on first request, not at import time, so `next build` needs no secrets.
  cached ??= (() => {
    const config = loadBillingConfig();
    return {
      config,
      stripe: createStripeAdapter(config),
      store: createSupabaseProfileStore(createSupabaseAdminClient()),
    };
  })();
  return cached;
}

export function getBillingDeps(): BillingDeps {
  return {
    ...core(),
    isAllowed: loadAllowlist(),
    tiersMigrated,
    getAccount: loadAccount,
    async getUser() {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return null;
      return { id: data.user.id, email: data.user.email ?? null };
    },
  };
}

/** The owner's first product, as the app shows it, read with the service role (no session here). */
async function firstProductOf(userId: string): Promise<{ id: string; status: string } | null> {
  const { data, error } = await createSupabaseAdminClient()
    .from("products")
    .select("id, status")
    .eq("owner_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error)
    throw Object.assign(new Error("Could not load the product"), { name: "ProductLoadError" });
  return data;
}

function recheckTrigger(store: Pick<RecheckTriggerDeps, "store">["store"]): RecheckTriggerDeps {
  const jobs = createSupabaseJobStore(createSupabaseAdminClient());
  return {
    store,
    enqueueJob: (job) => jobs.enqueue([job]),
    enabled: recheckEnabled,
    now: () => new Date(),
  };
}

export function getWebhookDeps(): Parameters<typeof createWebhookHandler>[0] {
  const { stripe, store } = core();
  return {
    stripe,
    store,
    // The first run starts the moment the owner is entitled (the founder, 26 Nov 2026).
    afterEvent: async (event) => {
      // Both run, and neither hides the other's failure: the first run and the first paid audit.
      const results = await Promise.allSettled([
        startFirstRunAfterEvent(event, {
          store,
          productFor: firstProductOf,
          startFirstRun: ensureFirstRun,
        }),
        // Only enqueues a job; the audit itself runs in the daily batch, never in the webhook.
        enqueueFirstPaidRecheck(event, recheckTrigger(store)),
        // First-party analytics only (PLAN 12.6); never throws.
        recordTrialStarted(event, createSupabaseEventStore(), priceIdsFromEnv()),
      ]);
      const failed = results.find((r) => r.status === "rejected");
      if (failed?.status === "rejected") throw failed.reason;
    },
  };
}

export async function getEmailForUser(userId: string): Promise<string | null> {
  const { data, error } = await createSupabaseAdminClient().auth.admin.getUserById(userId);
  if (error) throw new Error("Supabase: could not load user");
  return data.user?.email ?? null;
}

export { core as getBillingCore };
