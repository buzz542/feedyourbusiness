import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { unclaimedBlocks } from "../../../../../compliance/lib/claims-blocks";
import { loadDenylist } from "../../../../../compliance/lib/denylist.mjs";
import { checkCopy, claimNumbers } from "../../../../../compliance/lib/scan-copy";
import { AuditStart } from "../audit-start";
import { AuditFailed, AuditMissing, AuditNoResult, AuditRunning, AuditSteps } from "./audit-states";
import { AuditQuestionsClosed } from "./audit-views";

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
  running: renderToStaticMarkup(
    <AuditRunning token={"a".repeat(64)} questions={12} stalledAfterMinutes={5} />,
  ),
  failed: renderToStaticMarkup(<AuditFailed />),
  missing: renderToStaticMarkup(<AuditMissing />),
  noResult: renderToStaticMarkup(<AuditNoResult />),
  closed: renderToStaticMarkup(
    <AuditStart
      open={false}
      min={10}
      max={15}
      start={async () => ({ ok: false, error: "x" })}
      runDraft={async () => ({ ok: false, error: "x" })}
      emailRequired={false}
    />,
  ),
  questionsClosed: renderToStaticMarkup(<AuditQuestionsClosed domain="example.com" />),
};

describe("the audit states", () => {
  it.each(Object.entries(STATES))("%s has one heading and passes the copy gate", (_, html) => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(gate(html)).toEqual([]);
    expect(html).not.toContain("—");
  });

  it.each(Object.entries(STATES))("%s has a claims row for every fixed sentence", (_, html) => {
    // The running count and the audited domain are live data from the audit, not claims.
    const fixed = html
      .replace(/<p[^>]*data-live-count[^>]*>[\s\S]*?<\/p>/g, "")
      .replace("Audit for example.com", "");
    expect(unclaimedBlocks(fixed).missing).toEqual([]);
  });

  it("running shows the real number of questions and a plain wait, never a fake progress bar", () => {
    const html = STATES.running;
    expect(text(html)).toContain("Claude is answering your 12 questions.");
    expect(text(html)).toContain("This takes up to a minute.");
    // Honest about the slow case: a stopped run reads as failed only after the stall window.
    expect(text(html)).toContain(
      "If the run stops before it finishes, this page says so after 5 minutes.",
    );
    expect(html).toMatch(/<a\b[^>]*>Refresh this page<\/a>/);
    expect(html).not.toMatch(/progressbar|<progress|%/);
    expect(html).toMatch(/role="status"/);
    // Refresh is a plain link to the same page: no timer, no polling.
    expect(html).toContain(`href="/ai-audit/${"a".repeat(64)}"`);
    expect(html).not.toMatch(/setTimeout|setInterval|http-equiv/);
  });

  it("failed, missing and a done audit with no report each lead to one action: start a new audit", () => {
    for (const html of [STATES.failed, STATES.missing, STATES.noResult]) {
      expect(html.match(/<a\b/g)).toHaveLength(1);
      const link = /<a\b([^>]*)>Start a new audit<\/a>/.exec(html)?.[1] ?? "";
      expect(link).toContain('href="/ai-audit"');
      expect(link).toMatch(/\bmin-h-12\b/);
    }
  });

  it("closed says so and offers no form, at the start and at the questions", () => {
    for (const html of [STATES.closed, STATES.questionsClosed]) {
      expect(text(html)).toContain("The audit is not open yet. Check back soon.");
      expect(html).not.toContain("<form");
    }
  });

  it("a done audit with no report does not blame the answers", () => {
    expect(text(STATES.noResult)).not.toMatch(/enough answers/);
  });

  it("the step list marks exactly the current step, with no numbers in the copy", () => {
    const html = renderToStaticMarkup(<AuditSteps current="questions" />);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="step"[^>]*>[\s\S]*?Your questions/);
    expect(text(html)).not.toMatch(/\d/);
    expect(unclaimedBlocks(html).missing).toEqual([]);
  });
});

describe("AuditRunning with the customers step on (13 Dec 2026)", () => {
  it("says the Reddit search runs at the same time, only while the step is on", () => {
    const on = renderToStaticMarkup(
      <AuditRunning token={"c".repeat(64)} questions={15} stalledAfterMinutes={5} customers />,
    );
    const off = renderToStaticMarkup(
      <AuditRunning token={"c".repeat(64)} questions={15} stalledAfterMinutes={5} />,
    );
    expect(on).toContain("we are searching Reddit for people asking for what you built");
    expect(on).toContain("Your customers");
    expect(off).not.toContain("searching Reddit");
  });
});
