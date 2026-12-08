import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/server/auth/next-path";
import { readFileSync } from "node:fs";
import { CLAIM_MESSAGES, CLAIMED_AUDITS_PER_ACCOUNT, claimPathFor, claimView } from "./claim-flow";
import type { ClaimOutcome } from "./service";

/** The claim step after sign-up (docs/PAID-FIX.md F1): where it lives and what it says. */

const TOKEN = "d".repeat(64);

describe("the claim step", () => {
  it("lives at an app path that survives sign-in, sign-up and the terms step", () => {
    expect(claimPathFor(TOKEN)).toBe(`/app/claim-audit/${TOKEN}`);
    expect(safeNextPath(claimPathFor(TOKEN))).toBe(claimPathFor(TOKEN));
    expect(claimPathFor("not-a-token")).toBeNull();
  });

  it("offers the claim only for a finished audit, and says why not otherwise", () => {
    expect(claimView(null)).toBe("missing");
    expect(claimView({ status: "running" })).toBe("not_ready");
    expect(claimView({ status: "draft" })).toBe("not_ready");
    expect(claimView({ status: "failed" })).toBe("missing");
    expect(claimView({ status: "done" })).toBe("ready");
  });

  it("has words for every refusal, plain and with no em dash", () => {
    const refusals: Exclude<ClaimOutcome, "claimed" | "already_yours">[] = [
      "taken",
      "not_found",
      "not_ready",
      "limit",
      "unavailable",
    ];
    for (const r of refusals) {
      expect(CLAIM_MESSAGES[r]).toMatch(/\.$/);
      expect(CLAIM_MESSAGES[r]).not.toContain("—");
    }
  });
});

it("says the same per-account limit the migration enforces", () => {
  const sql = readFileSync("supabase/migrations/20261208090000_ai_audit_claim.sql", "utf8");
  expect(sql).toContain(`if v_count >= ${CLAIMED_AUDITS_PER_ACCOUNT} then`);
  expect(CLAIM_MESSAGES.limit).toContain(`${CLAIMED_AUDITS_PER_ACCOUNT} audits`);
});
