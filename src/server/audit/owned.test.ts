import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OWNED_AUDIT_COLUMNS, toOwnedAudit } from "./owned";

/**
 * The owner's read of their claimed audits (docs/PAID-FIX.md F1; the /app view is F3). It runs
 * through the user's own client, so row-level security picks the rows (tests/db/ai-audit-claim.test.ts);
 * here: it asks only for the columns the migration grants, and parses what comes back.
 */

describe("reading claimed audits for their owner", () => {
  it("asks for exactly the columns the migration grants to signed-in users", () => {
    const sql = readFileSync("supabase/migrations/20261208090000_ai_audit_claim.sql", "utf8");
    const granted = /grant select \(([^)]*)\)\s+on public\.ai_audits to authenticated/
      .exec(sql)![1]!
      .split(",")
      .map((c) => c.trim())
      .sort();
    expect([...OWNED_AUDIT_COLUMNS].sort()).toEqual(granted);
    for (const secret of ["token", "email", "ip_hash", "delete_after"])
      expect(OWNED_AUDIT_COLUMNS).not.toContain(secret);
  });

  it("parses a row, and drops one that is not finished or has no report", () => {
    const base = {
      id: "00000000-0000-4000-8000-000000000001",
      owner_id: "00000000-0000-4000-8000-0000000000a1",
      domain: "ledgerly.com",
      url: "https://ledgerly.com/",
      brand: "Ledgerly",
      status: "done",
      questions: ["Which invoicing tool fits a studio?", 7],
      result: { brand: "Ledgerly", perQuestion: [] },
      run_at: "2026-12-08T10:00:00Z",
      created_at: "2026-12-08T09:00:00Z",
      claimed_at: "2026-12-08T11:00:00Z",
    };
    const owned = toOwnedAudit(base)!;
    expect(owned.domain).toBe("ledgerly.com");
    expect(owned.questions).toEqual(["Which invoicing tool fits a studio?"]);
    expect(owned.claimedAt.toISOString()).toBe("2026-12-08T11:00:00.000Z");
    expect(owned.report.brand).toBe("Ledgerly");
    expect(toOwnedAudit({ ...base, status: "running" })).toBeNull();
    expect(toOwnedAudit({ ...base, result: null })).toBeNull();
    expect(toOwnedAudit({ ...base, claimed_at: null })).toBeNull();
  });
});
