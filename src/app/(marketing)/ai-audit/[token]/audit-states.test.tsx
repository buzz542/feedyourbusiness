import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { unclaimedBlocks } from "../../../../../compliance/lib/claims-blocks";
import { loadDenylist } from "../../../../../compliance/lib/denylist.mjs";
import { checkCopy, claimNumbers } from "../../../../../compliance/lib/scan-copy";
import { AuditClosed, AuditFailed, AuditMissing, AuditRunning, AuditSteps } from "./audit-states";

/**
 * Every state of an audit (docs/DESIGN-V2.md 7, P5): one heading and one action per screen, honest
 * status only (a real count, never a fake progress bar or percentage), 48 px actions, and a claims
 * row for every sentence.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const claims = readFileSync("docs/claims.md", "utf8");
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const gate = (html: string) =>
  checkCopy([{ text: text(html), line: 1 }], "audit", loadDenylist(), claimNumbers(claims));

const STATES = {
  running: renderToStaticMarkup(<AuditRunning token={"a".repeat(64)} questions={12} />),
  failed: renderToStaticMarkup(<AuditFailed />),
  missing: renderToStaticMarkup(<AuditMissing />),
  closed: renderToStaticMarkup(<AuditClosed />),
};

describe("the audit states", () => {
  it.each(Object.entries(STATES))("%s has one heading and passes the copy gate", (_, html) => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(gate(html)).toEqual([]);
    expect(html).not.toContain("—");
  });

  it.each(Object.entries(STATES))("%s has a claims row for every fixed sentence", (_, html) => {
    // The running count is live data from the audit, not a claim.
    const fixed = html.replace(/<p[^>]*data-live-count[^>]*>[\s\S]*?<\/p>/, "");
    expect(unclaimedBlocks(fixed).missing).toEqual([]);
  });

  it("running shows the real number of questions and a plain wait, never a fake progress bar", () => {
    const html = STATES.running;
    expect(text(html)).toContain("Claude is answering your 12 questions.");
    expect(text(html)).toContain("This takes up to a minute.");
    expect(html).not.toMatch(/progressbar|<progress|%/);
    expect(html).toMatch(/role="status"/);
    // Refresh is a plain link to the same page: no timer, no polling.
    expect(html).toContain(`href="/ai-audit/${"a".repeat(64)}"`);
    expect(html).not.toMatch(/setTimeout|setInterval|http-equiv/);
  });

  it("failed and missing each lead to one action: start a new audit", () => {
    for (const html of [STATES.failed, STATES.missing]) {
      expect(html.match(/<a\b/g)).toHaveLength(1);
      const link = /<a\b([^>]*)>Start a new audit<\/a>/.exec(html)?.[1] ?? "";
      expect(link).toContain('href="/ai-audit"');
      expect(link).toMatch(/\bmin-h-12\b/);
    }
  });

  it("closed says so and offers no form", () => {
    expect(text(STATES.closed)).toContain("The audit is not open yet. Check back soon.");
    expect(STATES.closed).not.toContain("<form");
  });

  it("the step list marks exactly the current step, with no numbers in the copy", () => {
    const html = renderToStaticMarkup(<AuditSteps current="questions" />);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="step"[^>]*>[\s\S]*?Your questions/);
    expect(text(html)).not.toMatch(/\d/);
    expect(unclaimedBlocks(html).missing).toEqual([]);
  });
});
