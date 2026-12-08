import { describe, expect, it, vi } from "vitest";

/** After the terms, back to a safe app path only (an audit claim), whatever `next` holds. */

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/server/auth/session", () => ({
  requireAppUser: async () => ({ id: "u1", email: "a@example.test" }),
}));
vi.mock("@/server/auth/supabase-auth", () => ({ createSupabaseTermsStore: async () => ({}) }));
vi.mock("@/server/auth/sign-in", () => ({ acceptTerms: async () => ({ kind: "already" }) }));
vi.mock("@/server/analytics/supabase-events", () => ({ createSupabaseEventStore: () => ({}) }));
vi.mock("@/server/analytics/track", () => ({ track: async () => undefined }));

const { acceptTermsAction } = await import("./actions");

const submit = (next?: string) => {
  const form = new FormData();
  form.set("adult", "on");
  form.set("terms", "on");
  if (next !== undefined) form.set("next", next);
  return acceptTermsAction({ kind: "idle" }, form);
};

describe("acceptTermsAction", () => {
  it("returns to the audit claim it was sent from", async () => {
    const claim = `/app/claim-audit/${"a".repeat(64)}`;
    await expect(submit(claim)).rejects.toThrow(`REDIRECT ${claim}`);
  });

  it.each([
    "//evil.example",
    "https://x.example/app",
    "/\\x.example",
    "/%2F%2Fevil.example",
    "/login",
  ])("sends a hostile next %s to /app", async (next) => {
    await expect(submit(next)).rejects.toThrow(/^REDIRECT \/app$/);
  });

  it("goes to /app with no next", async () => {
    await expect(submit()).rejects.toThrow(/^REDIRECT \/app$/);
  });
});
