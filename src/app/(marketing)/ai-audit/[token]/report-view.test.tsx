import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { unclaimedBlocks } from "../../../../../compliance/lib/claims-blocks";
import { loadDenylist } from "../../../../../compliance/lib/denylist.mjs";
import { checkCopy, claimNumbers } from "../../../../../compliance/lib/scan-copy";
import { renderAuditReport } from "../../../../../emails/audit-report";
import { buildReport } from "@/server/audit/rules";
import { safeNextPath } from "@/server/auth/next-path";
import { TRIAL_DAYS } from "@/server/billing/constants";
import { PRICE } from "../../_components/price";
import { SIGNUP_FROM_REPORT, signupFromReport } from "./paywall";
import { rankOf, ReportView } from "./report-view";

const TOKEN = "a".repeat(64);
const questions = Array.from(
  { length: 10 },
  (_, i) => `What is the best invoicing tool for case ${i}?`,
);
const report = buildReport({
  engine: "test-engine",
  brand: "Ledgerly",
  domain: "ledgerly.com",
  items: questions.map((question, i) => ({
    question,
    answer:
      i === 9
        ? null
        : {
            brands: i % 2 ? ["Xero"] : ["Xero", "Ledgerly"],
            citations: [
              "https://www.reddit.com/r/freelance/comments/abc/x",
              "https://ledgerly.com/pricing",
            ],
            askedAt: new Date("2026-12-06T10:00:00Z"),
          },
  })),
});

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const links = (html: string) => [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);

describe("the report page", () => {
  const html = renderToStaticMarkup(<ReportView report={report} token={TOKEN} />);

  it("shows the run date, the answers-vary note and the engine", () => {
    expect(html).toContain("AI answers vary from run to run and by location.");
    expect(html).toContain("December 6, 2026");
    expect(html).toContain("test-engine");
  });

  it("leads with the result as the one heading, and marks the user's own brand", () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>(<[^>]+>)*Ledgerly was named in 5 of 9 answers\./);
    // Only the name truncates; the "you" badge sits outside the clipped element.
    expect(html).toMatch(
      /data-you=""[\s\S]*?<span class="[^"]*\btruncate\b[^"]*">Ledgerly<\/span><span[^>]*>you<\/span>/,
    );
    expect(html).toContain("1 of your 10 questions got no answer.");
    expect(renderToStaticMarkup(<ReportView report={report} domain="ledgerly.com" />)).toContain(
      "Audit for ledgerly.com",
    );
  });

  it("ranks the brands with bars that are decoration, the count in words beside each", () => {
    const start = html.indexOf("data-brand-list");
    const list = html.slice(start, html.indexOf("</ol>", start));
    const rows = [...list.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => m[0]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Xero");
    expect(rows[0]).toContain("9 of 9 answers");
    expect(rows[1]).toContain("5 of 9 answers");
    for (const row of rows) {
      // The bar is hidden from assistive technology; the text beside it says the same number.
      expect(row).toMatch(/<span aria-hidden="true"[^>]*><span[^>]*style="width:[\d.]+%"/);
    }
    expect(rows[0]).toContain("width:100%");
  });

  it("shows one mark per answer, hidden from screen readers because the heading says it", () => {
    const marks = /<div aria-hidden="true" data-answer-marks=""[^>]*>([\s\S]*?)<\/div>/.exec(
      html,
    )![1]!;
    expect(marks.match(/<span/g)).toHaveLength(9);
    expect(marks.match(/data-named=""/g)).toHaveLength(5);
  });

  it("shows only the headline result: no cited pages, no question-by-question detail, no paywall card", () => {
    expect(html).not.toContain("Pages the engine cited");
    expect(html).not.toContain("Question by question");
    expect(html).not.toContain("data-source");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("data-audit-signup");
    expect(html).not.toContain("How the trial works");
    expect(html).not.toContain("reddit.com");
    expect(html).not.toContain("ledgerly.com/pricing");
  });

  it("has exactly one action, Fix this, which goes to sign-up carrying the claim step", () => {
    const all = links(html);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatch(/>Fix this<\/a>$/);
    expect(all[0]).toContain("data-audit-fix");
    const href = signupFromReport(TOKEN);
    expect(all[0]).toContain(`href="${href.replace(/&/g, "&amp;")}"`);
    const next = new URL(href, "https://app.example.test").searchParams.get("next");
    expect(safeNextPath(next)).toBe(`/app/claim-audit/${TOKEN}`);
    expect(html.indexOf("data-brand-list")).toBeLessThan(html.indexOf("Fix this"));
  });

  it("shows the full price beside Fix this, tax included, so nothing is dripped", () => {
    if (TRIAL_DAYS > 0) {
      expect(text(html)).toContain(
        `The audit is free. The product has a free ${TRIAL_DAYS}-day trial, then ${PRICE} a month, tax included where it applies.`,
      );
    }
    const none = text(
      renderToStaticMarkup(<ReportView report={report} token={TOKEN} trialDays={0} />),
    );
    expect(none).toContain(
      `The audit is free. The product is ${PRICE} a month, tax included where it applies.`,
    );
    expect(none).not.toMatch(/trial/i);
  });

  it("has a claims row for every fixed sentence of the action and passes the copy gate", () => {
    // The result above the action is live data from the run, not a claim.
    const claims = readFileSync("docs/claims.md", "utf8");
    const action = (out: string) => out.slice(out.indexOf("data-audit-action"));
    for (const page of [
      html,
      renderToStaticMarkup(<ReportView report={report} token={TOKEN} trialDays={0} />),
      renderToStaticMarkup(<ReportView report={report} token={TOKEN} claimed owner />),
    ]) {
      const out = action(page);
      expect(out).not.toBe("");
      expect(unclaimedBlocks(out).missing).toEqual([]);
      expect(
        checkCopy([{ text: text(out), line: 1 }], "report", loadDenylist(), claimNumbers(claims)),
      ).toEqual([]);
    }
    expect(claims).toMatch(/\| audit-report-fix +\|/);
  });

  it("without a valid token, Fix this still goes to plain sign-up", () => {
    const out = renderToStaticMarkup(<ReportView report={report} />);
    expect(out).toContain(`href="${SIGNUP_FROM_REPORT.replace(/&/g, "&amp;")}"`);
    expect(signupFromReport("../../admin")).toBe(SIGNUP_FROM_REPORT);
  });

  it("a claimed report shows its owner the way to Get found instead of Fix this", () => {
    const out = renderToStaticMarkup(<ReportView report={report} token={TOKEN} claimed owner />);
    const all = links(out);
    expect(all).toHaveLength(1);
    expect(all[0]).toContain('href="/app/get-found"');
    expect(out).not.toContain("Fix this");
    expect(out).not.toContain("/signup");
    expect(out).not.toContain("tax included");
  });

  it("a claimed report shows anyone else no action at all", () => {
    const out = renderToStaticMarkup(<ReportView report={report} token={TOKEN} claimed />);
    expect(links(out)).toHaveLength(0);
    expect(out).not.toContain("Fix this");
  });

  it("ranks ties the same (competition ranking) and leaves brands with no answers unranked", () => {
    const counts = [5, 3, 3, 1, 0];
    expect(counts.map((n) => rankOf(n, counts))).toEqual([1, 2, 2, 4, null]);
    const tied = buildReport({
      engine: "test-engine",
      brand: "Ledgerly",
      domain: "ledgerly.com",
      items: questions.map((question) => ({
        question,
        answer: { brands: ["Xero", "Ledgerly"], citations: [], askedAt: new Date() },
      })),
    });
    const out = renderToStaticMarkup(<ReportView report={tied} />);
    const start = out.indexOf("data-brand-list");
    const list = out.slice(start, out.indexOf("</ol>", start));
    const ranks = [...list.matchAll(/<li\b[^>]*><span[^>]*>(\d*)<\/span>/g)].map((m) => m[1]);
    expect(ranks).toEqual(["1", "1"]);
  });

  it("marks the user's own brand with a defined token, not an unknown class", () => {
    expect(html).not.toContain("bg-wash");
  });

  it("has no em dash, no author field and no outcome promise", () => {
    expect(html).not.toContain("—");
    expect(html).not.toMatch(/author|handle/i);
    expect(text(html)).not.toMatch(/will (rank|get recommended|be recommended)/i);
  });
});

describe("the report email", () => {
  const email = renderAuditReport({
    brand: "Ledgerly",
    reportUrl: "https://app.example.test/ai-audit/abc",
    runDateText: "6 December 2026",
    named: 5,
    answered: 9,
  });

  it("carries the link, the counts and the answers-vary note, and nothing else", () => {
    expect(email.text).toContain("https://app.example.test/ai-audit/abc");
    expect(email.text).toContain("5");
    expect(email.text).toMatch(/vary from run to run/);
    expect(email.html).toContain('href="https://app.example.test/ai-audit/abc"');
    expect(email.text + email.html).not.toContain("—");
    expect(email.html).not.toMatch(/<img/i);
  });

  it("escapes a brand name in the html", () => {
    const e = renderAuditReport({
      brand: '<script>alert("x")</script>',
      reportUrl: "https://app.example.test/ai-audit/abc",
      runDateText: "6 December 2026",
      named: 0,
      answered: 5,
    });
    expect(e.html).not.toContain("<script>");
  });
});
