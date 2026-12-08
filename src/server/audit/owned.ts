import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { AuditReport } from "./rules";

/**
 * The owner's read of their claimed audits (docs/PAID-FIX.md F1). It takes the signed-in user's
 * own client, so row-level security returns only that user's claimed audits (ai_audits_select_own,
 * tests/db/ai-audit-claim.test.ts), and asks only for the columns the migration grants: never the
 * token, the visitor's email, the IP hash or the deletion date. The /app view that shows it is F3.
 */

export const OWNED_AUDIT_COLUMNS = [
  "id",
  "owner_id",
  "domain",
  "url",
  "brand",
  "status",
  "questions",
  "result",
  "run_at",
  "created_at",
  "claimed_at",
] as const;

export interface OwnedAudit {
  id: string;
  domain: string;
  url: string;
  brand: string | null;
  questions: string[];
  report: AuditReport;
  runAt: Date | null;
  claimedAt: Date;
}

class OwnedAuditError extends Error {
  override name = "OwnedAuditError";
}

/** One row as the database returns it, or null when it is not a finished, claimed audit. */
export function toOwnedAudit(row: Record<string, unknown>): OwnedAudit | null {
  const result = row.result;
  if (row.status !== "done" || typeof row.claimed_at !== "string") return null;
  if (!result || typeof result !== "object" || Array.isArray(result)) return null;
  if (typeof row.id !== "string" || typeof row.domain !== "string" || typeof row.url !== "string")
    return null;
  return {
    id: row.id,
    domain: row.domain,
    url: row.url,
    brand: typeof row.brand === "string" ? row.brand : null,
    questions: Array.isArray(row.questions)
      ? row.questions.filter((q): q is string => typeof q === "string")
      : [],
    report: result as AuditReport,
    runAt: typeof row.run_at === "string" ? new Date(row.run_at) : null,
    claimedAt: new Date(row.claimed_at),
  };
}

/** The signed-in user's claimed audits, newest claim first. */
export async function loadOwnedAudits(db: SupabaseClient<Database>): Promise<OwnedAudit[]> {
  const { data, error } = await db
    .from("ai_audits")
    .select(OWNED_AUDIT_COLUMNS.join(", "))
    .not("owner_id", "is", null)
    .order("claimed_at", { ascending: false })
    .limit(20);
  if (error) throw new OwnedAuditError();
  return ((data ?? []) as unknown as Record<string, unknown>[])
    .map(toOwnedAudit)
    .filter((a): a is OwnedAudit => a !== null);
}
