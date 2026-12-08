import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { deleteOwnedAudit, loadOwnedAudits, OWNED_AUDIT_COLUMNS, toOwnedAudit } from "./owned";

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

describe("the owner's list and delete through the user's own client", () => {
  function recorder(result: { data: unknown; error: unknown }) {
    const calls: unknown[][] = [];
    const chain: Record<string, unknown> = {};
    for (const name of ["from", "select", "not", "order", "limit", "delete", "eq"])
      chain[name] = (...args: unknown[]) => {
        calls.push([name, ...args]);
        return chain;
      };
    chain.then = (resolve: (v: unknown) => unknown) => resolve(result);
    return { db: chain as never, calls };
  }

  it("logs only the class name when it drops a malformed row", async () => {
    const errors: unknown[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a) => void errors.push(a));
    const { db } = recorder({
      data: [{ id: "x", status: "done", domain: "secret.example", claimed_at: null }],
      error: null,
    });
    expect(await loadOwnedAudits(db)).toEqual([]);
    spy.mockRestore();
    expect(errors).toEqual([["[audit] MalformedOwnedAudit"]]);
    expect(JSON.stringify(errors)).not.toContain("secret.example");
  });

  it("deletes by id and owner, and reports whether a row went", async () => {
    const { db, calls } = recorder({ data: [{ id: "row-1" }], error: null });
    expect(await deleteOwnedAudit(db, "row-1", "user-1")).toBe(true);
    expect(calls).toContainEqual(["eq", "id", "row-1"]);
    expect(calls).toContainEqual(["eq", "owner_id", "user-1"]);
    const none = recorder({ data: [], error: null });
    expect(await deleteOwnedAudit(none.db, "row-2", "user-1")).toBe(false);
  });
});
