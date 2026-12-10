import "server-only";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

class TiersProbeError extends Error {
  override name = "TiersProbeError";
  constructor(readonly code: string | undefined) {
    super("Could not check the tiers migration");
  }
}

/**
 * True once the database has the migration audit_conversion_tiers, which allows the Starter plan.
 * Its function set_ai_audit_email answers 'invalid' for an empty email before it reads or locks
 * anything, so this probe changes nothing. Only "no such function" (PGRST202) means not migrated;
 * any other error is thrown, so an outage is never read as a missing migration.
 */
export async function tiersMigrated(): Promise<boolean> {
  const { data, error } = await createSupabaseAdminClient().rpc("set_ai_audit_email", {
    p_token: "",
    p_email: "",
    p_now: new Date().toISOString(),
    p_email_limit: 0,
  });
  if (error?.code === "PGRST202") return false;
  if (error) throw new TiersProbeError(error.code);
  return data === "invalid";
}
