import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { renderAuditReport } from "../../../../../emails/audit-report";
import { buildReport } from "@/server/audit/rules";
import { pathOf, rankOf, ReportView } from "./report-view";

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

  it("leads with the result as the one heading, and marks the user's own brand and site", () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>(<[^>]+>)*Ledgerly was named in 5 of 9 answers\./);
    // Only the name truncates; the "you" badge sits outside the clipped element.
    expect(html).toMatch(
      /data-you=""[\s\S]*?<span class="[^"]*\btruncate\b[^"]*">Ledgerly<\/span><span[^>]*>you<\/span>/,
    );
    expect(html).toMatch(/ledgerly\.com<span[^>]*>your site<\/span>/);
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

  it("groups cited pages by site and folds the per-question detail away", () => {
    expect(html.match(/data-source=""/g)).toHaveLength(2);
    expect(html).toMatch(/<details\b(?![^>]*\bopen\b)[^>]*>\s*<summary/);
    expect(html.indexOf("<details")).toBeLessThan(html.indexOf("Question by question"));
  });

  it("ends with the paywall card: the price and one link to create an account, not the result again", () => {
    const card = html.slice(html.indexOf("data-audit-signup"));
    expect(card).not.toContain("Ledgerly was named in 5 of 9 answers.");
    expect(card).not.toContain("Your result");
    expect(card).toContain('href="/signup?utm_source=ai-audit&amp;utm_medium=report"');
    expect(card).toContain("tax included where it applies.");
    expect(html.indexOf("Question by question")).toBeLessThan(html.indexOf("data-audit-signup"));
    expect(html).not.toContain("—");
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

  it("shows a cited link's path with its query, the host for screen readers, and 44 px on phones", () => {
    expect(pathOf("https://www.example.com/compare?plan=pro&x=1")).toBe("/compare?plan=pro&x=1");
    expect(pathOf("https://www.example.com/")).toBe("example.com");
    expect(pathOf("https://example.com/?ref=a")).toBe("/?ref=a");
    expect(pathOf("https://example.com/a/b#part")).toBe("/a/b");
    const link = /<a\b[^>]*href="https:\/\/ledgerly.com\/pricing"[^>]*>([\s\S]*?)<\/a>/.exec(html)!;
    expect(link[0]).toMatch(/\bmin-h-11\b/);
    expect(link[0]).toMatch(/\bsm:min-h-8\b/);
    expect(link[1]).toMatch(/<span class="sr-only">ledgerly.com <\/span>\/pricing/);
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
