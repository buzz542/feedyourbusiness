import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { unclaimedBlocks } from "../../../../compliance/lib/claims-blocks";
import { loadDenylist } from "../../../../compliance/lib/denylist.mjs";
import { checkCopy, claimNumbers } from "../../../../compliance/lib/scan-copy";
import Page, { metadata } from "./page";

/** The free audit's front page. While no engine is wired it says so and shows no form. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

afterEach(() => vi.unstubAllEnvs());

describe("/ai-audit", () => {
  it("says the audit is not open, and shows no form, while no engine is wired", () => {
    vi.stubEnv("AI_AUDIT_ENABLED", "1");
    const html = renderToStaticMarkup(<Page />);
    expect(html).toContain("The audit is not open yet");
    expect(html).not.toContain("<form");
  });

  it("has a claims row for every paragraph and passes the copy gate as rendered", () => {
    const html = renderToStaticMarkup(<Page />);
    expect(unclaimedBlocks(html).missing).toEqual([]);
    expect(readFileSync("docs/claims.md", "utf8")).toContain(metadata.description as string);
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const claims = claimNumbers(readFileSync("docs/claims.md", "utf8"));
    expect(checkCopy([{ text, line: 1 }], "audit", loadDenylist(), claims)).toEqual([]);
  });
});
