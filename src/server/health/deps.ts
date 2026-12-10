import "server-only";
import { createStripeAdapter } from "@/server/billing/stripe-adapter";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import type { HealthDeps } from "./checks";

class SupabaseQueryError extends Error {
  override name = "SupabaseQueryError";
  constructor(readonly code: string | undefined) {
    super("Supabase query failed");
  }
}

/** Real adapters for the health check. Built per request, so `next build` needs no secrets. */
export function getHealthDeps(): HealthDeps {
  return {
    env: process.env,
    async pingDatabase() {
      // Proves three things at once: the URL, the secret key, and that the migrations ran.
      const { error } = await createSupabaseAdminClient().from("profiles").select("id").limit(1);
      if (error) throw new SupabaseQueryError(error.code);
    },
    async tiersMigrated() {
      // set_ai_audit_email arrived with audit_conversion_tiers. An invalid email is answered
      // 'invalid' before anything is read or locked, so the probe changes nothing.
      const { data, error } = await createSupabaseAdminClient().rpc("set_ai_audit_email", {
        p_token: "",
        p_email: "",
        p_now: new Date().toISOString(),
        p_email_limit: 0,
      });
      if (error) return false;
      return data === "invalid";
    },
    stripe: (config) => createStripeAdapter(config),
  };
}
