import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { auditLinkOpen } from "./wiring";

/**
 * The marketing header and home page show the audit link from the cheap check (founder, review of
 * 7 Dec 2026): it builds no client, so a bad cap or a missing service key cannot break every page.
 */
describe("auditLinkOpen", () => {
  it("needs the switch on and a model key", () => {
    expect(auditLinkOpen({ AI_AUDIT_ENABLED: "1", ANTHROPIC_API_KEY: "k" })).toBe(true);
    expect(auditLinkOpen({ AI_AUDIT_ENABLED: "1" })).toBe(false);
    expect(auditLinkOpen({ ANTHROPIC_API_KEY: "k" })).toBe(false);
    expect(auditLinkOpen({ AI_AUDIT_ENABLED: "0", ANTHROPIC_API_KEY: "k" })).toBe(false);
  });

  it("does not throw on a malformed spending cap or a missing service key", () => {
    const env: Record<string, string | undefined> = {
      AI_AUDIT_ENABLED: "1",
      ANTHROPIC_API_KEY: "k",
      LLM_DAILY_USD_CAP: "not-a-number",
    };
    expect(() => auditLinkOpen(env)).not.toThrow();
    expect(auditLinkOpen(env)).toBe(true);
  });
});
