import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { toAuditRun, type AuditRun } from "./runs";

/**
 * The owner's read of their audit runs (docs/TASKS.md G5). It takes the signed-in user's own
 * client, so row-level security returns only that user's runs (ai_audit_runs_select_own), and asks
 * only for the stored counts: no ids, no queue, no answer text (none is stored).
 */

export const RUN_COLUMNS = [
  "run_at",
  "trigger",
  "questions_asked",
  "questions_where_named",
  "brand_counts",
  "per_question",
] as const;

/** The history is kept 52 weeks; the chart needs only the latest two, the export all of them. */
const RUN_LIMIT = 60;

class RunsLoadError extends Error {
  override name = "RunsLoadError";
}

type Db = SupabaseClient<Database>;

/** One claimed audit's runs, newest first. */
export async function loadAuditRuns(db: Db, auditId: string): Promise<AuditRun[]> {
  const { data, error } = await db
    .from("ai_audit_runs")
    .select(RUN_COLUMNS.join(", "))
    .eq("audit_id", auditId)
    .order("run_at", { ascending: false })
    .limit(RUN_LIMIT);
  if (error) throw new RunsLoadError();
  return parse(data);
}

/** Every run of the signed-in user, newest first, for the account export. */
export async function loadOwnedRunRows(db: Db): Promise<Record<string, unknown>[]> {
  const { data, error } = await db
    .from("ai_audit_runs")
    .select(RUN_COLUMNS.join(", "))
    .order("run_at", { ascending: false })
    .limit(RUN_LIMIT * 20);
  if (error) throw new RunsLoadError();
  return (data ?? []) as unknown as Record<string, unknown>[];
}

function parse(data: unknown): AuditRun[] {
  const rows = (data ?? []) as Record<string, unknown>[];
  const runs = rows.map(toAuditRun).filter((r): r is AuditRun => r !== null);
  // Class name only: never a row or a brand.
  if (runs.length < rows.length) console.error("[audit] MalformedAuditRun");
  return runs;
}
