import { describe, expect, it } from "vitest";
import { createSupabaseAuditStore } from "./supabase-audit";

/**
 * The adapter's filters (F1 review): the report link reads a claimed audit (no deletion date) and
 * an unexpired unclaimed one, and never deletes a claimed one. The rows behind these filters are
 * tested in tests/db/ai-audit-claim.test.ts.
 */

type Call = [string, ...unknown[]];

/** A query builder that records every call and answers with `result`. */
function recorder(result: { data: unknown; error: unknown }) {
  const calls: Call[] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["from", "select", "eq", "is", "or", "gt", "delete", "maybeSingle"])
    chain[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return chain;
    };
  chain.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return { db: chain as never, calls };
}

const TOKEN = "a".repeat(64);

describe("the Supabase audit store", () => {
  it("loads by token a claimed audit or an unclaimed one that has not expired", async () => {
    const { db, calls } = recorder({
      data: {
        id: "row-1",
        token: TOKEN,
        url: "https://a.test/",
        domain: "a.test",
        email: null,
        brand: "A",
        status: "done",
        questions: [],
        result: null,
        run_at: null,
        created_at: "2026-12-08T10:00:00Z",
        claimed_at: "2026-12-08T11:00:00Z",
        owner_id: "user-1",
      },
      error: null,
    });
    const row = await createSupabaseAuditStore(db).load(TOKEN);
    const or = calls.find((c) => c[0] === "or")!;
    expect(String(or[1])).toMatch(/^delete_after\.is\.null,delete_after\.gt\.\d{4}-\d\d-\d\dT/);
    expect(calls.some((c) => c[0] === "gt")).toBe(false);
    expect(row).toMatchObject({ id: "row-1", ownerId: "user-1", email: null });
    expect(row!.claimedAt!.toISOString()).toBe("2026-12-08T11:00:00.000Z");
  });

  it("deletes by token only when the audit is not claimed", async () => {
    const { db, calls } = recorder({ data: [], error: null });
    expect(await createSupabaseAuditStore(db).remove(TOKEN)).toBe(false);
    expect(calls).toContainEqual(["eq", "token", TOKEN]);
    expect(calls).toContainEqual(["is", "owner_id", null]);
  });
});
