import { json } from "@/server/http/respond";
import { entitlementsFor } from "@/server/billing/tiers";
import { feedCsv, runsCsv } from "./csv";
import { buildAccountExport, type ExportSource } from "./export";

export interface CsvExportDeps {
  getUser(): Promise<{ id: string; email: string | null } | null>;
  /** profiles.plan, read through the user's own client. */
  getPlan(userId: string): Promise<string | null>;
  /** The account export's sources, through RLS (the user's own rows only). */
  load(userId: string, email: string | null): Promise<ExportSource>;
  now(): Date;
}

/**
 * GET /api/export/csv?kind=feed|get-found (docs/TASKS.md GR1): Growth and Agency only. The rows
 * come from the account export (links and our labels, never an excerpt), so the CSV can hold no
 * more than the JSON export already does.
 */
export function createCsvExportHandler(deps: CsvExportDeps) {
  return async (kind: string): Promise<Response> => {
    if (kind !== "feed" && kind !== "get-found") return json(400, { error: "unknown_kind" });
    const user = await deps.getUser();
    if (!user) return json(401, { error: "unauthenticated" });
    try {
      if (!entitlementsFor(await deps.getPlan(user.id)).csvExport)
        return json(403, { error: "not_in_plan" });
      const now = deps.now();
      const data = buildAccountExport(await deps.load(user.id, user.email), now);
      const body = kind === "feed" ? feedCsv(data.feed) : runsCsv(data.ai_audit_runs);
      return new Response(body, {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="feedyourbusiness-${kind}-${now.toISOString().slice(0, 10)}.csv"`,
          "cache-control": "no-store",
        },
      });
    } catch (error) {
      console.error(`[export] csv failed: ${error instanceof Error ? error.name : "UnknownError"}`);
      return json(500, { error: "export_unavailable" });
    }
  };
}
