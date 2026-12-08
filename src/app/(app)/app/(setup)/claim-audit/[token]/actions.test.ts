import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The claim action (PAID-FIX F1): the user id comes from the session only, a refusal is said in
 * words, a claim redirects on. The page itself never claims on a GET (it only renders a form).
 */

const s = vi.hoisted(() => ({
  user: { id: "00000000-0000-4000-8000-0000000000a1", email: "a@example.test" },
  outcome: "claimed" as string,
  calls: [] as unknown[][],
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/server/auth/session", () => ({ requireAppUser: async () => s.user }));
vi.mock("@/server/audit/wiring", () => ({ auditStore: () => ({ store: true }) }));
vi.mock("@/server/audit/service", () => ({
  claimAudit: async (...args: unknown[]) => {
    s.calls.push(args);
    return s.outcome;
  },
}));

const { claimAuditAction } = await import("./actions");
const TOKEN = "e".repeat(64);

beforeEach(() => {
  s.calls = [];
  s.outcome = "claimed";
});

describe("claimAuditAction", () => {
  it("claims for the session user and moves on", async () => {
    await expect(claimAuditAction(TOKEN)).rejects.toThrow("REDIRECT /app");
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]![1]).toBe(TOKEN);
    expect(s.calls[0]![2]).toBe(s.user.id);
  });

  it("takes no user id from the caller: extra arguments are ignored", async () => {
    await expect(
      (claimAuditAction as (...a: unknown[]) => Promise<unknown>)(TOKEN, "someone-else"),
    ).rejects.toThrow("REDIRECT /app");
    expect(s.calls[0]![2]).toBe(s.user.id);
  });

  it("moves on when it was already the user's, and says every refusal in words", async () => {
    s.outcome = "already_yours";
    await expect(claimAuditAction(TOKEN)).rejects.toThrow("REDIRECT /app");
    for (const [outcome, words] of [
      ["taken", "This audit is already in another account."],
      ["limit", "Your account already holds 20 audits, the most it can keep."],
      ["unavailable", "Something went wrong. Please try again in a minute."],
      ["not_found", "We could not find this audit."],
      ["not_ready", "This audit has not finished yet."],
    ]) {
      s.outcome = outcome!;
      const state = await claimAuditAction(TOKEN);
      expect(state.kind).toBe("refused");
      expect(state.kind === "refused" && state.message).toContain(words);
    }
  });
});

describe("the claim page", () => {
  it("claims only from its form's POST action, never while rendering", async () => {
    const { readFileSync } = await import("node:fs");
    const page = readFileSync("src/app/(app)/app/(setup)/claim-audit/[token]/page.tsx", "utf8");
    expect(page).not.toMatch(/claimAudit\(/);
    expect(page).toContain("claimAuditAction.bind(null, token)");
  });
});
