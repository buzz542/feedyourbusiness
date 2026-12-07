import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { renderAuditReport } from "../../../../../emails/audit-report";
import { buildReport } from "@/server/audit/rules";
import { ReportView } from "./report-view";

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

describe("the report page", () => {
  const html = renderToStaticMarkup(<ReportView report={report} />);

  it("shows the run date, the answers-vary note and the engine", () => {
    expect(html).toContain("AI answers vary from run to run and by location.");
    expect(html).toContain("December 6, 2026");
    expect(html).toContain("test-engine");
  });

  it("shows how often the brand was named and marks the user's own brand and site", () => {
    expect(html).toContain("Ledgerly was named in 5 of 9 answers.");
    expect(html).toContain("(you)");
    expect(html).toContain("(your site)");
    expect(html).toContain("1 of your 10 questions got no answer.");
  });

  it("ends with the paywall card: the result again, the price and one link to create an account", () => {
    const card = html.slice(html.indexOf("data-audit-signup"));
    expect(card).toContain("Ledgerly was named in 5 of 9 answers.");
    expect(card).toContain('href="/signup?utm_source=ai-audit&amp;utm_medium=report"');
    expect(card).toContain("tax included where it applies.");
    expect(html.indexOf("Question by question")).toBeLessThan(html.indexOf("data-audit-signup"));
    expect(html).not.toContain("—");
  });

  it("marks the user's own brand with a defined token, not an unknown class", () => {
    expect(html).not.toContain("bg-wash");
  });

  it("links cited pages out safely and says we do not open them", () => {
    expect(html).toContain('href="https://www.reddit.com/r/freelance/comments/abc/x"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).toContain("We do not open these pages ourselves");
  });

  it("has no em dash and no author field", () => {
    expect(html).not.toContain("—");
    expect(html).not.toMatch(/author|handle/i);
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
