import { describe, expect, it } from "vitest";
import { buildFixes, publicFixes, visibilityScore } from "./fixes";
import type { AuditReport } from "./rules";
import { SITE_CHECK_STEPS, type SiteCheckOutcome } from "./site-check-copy";

const report = (over: Partial<AuditReport> = {}): AuditReport => ({
  engine: "Claude web search",
  runDate: "2026-12-10",
  note: "AI answers vary.",
  brand: "Ledgerly",
  questionCount: 4,
  answered: 4,
  brandNamedIn: 1,
  brands: [
    { name: "Xero", answers: 3, isYou: false },
    { name: "Ledgerly", answers: 1, isYou: true },
  ],
  perQuestion: [
    {
      question: "What is a good invoicing app for freelancers?",
      answered: true,
      brands: ["Xero", "Ledgerly"],
      youNamed: true,
      citations: 2,
      sources: [],
    },
    {
      question: "How do I stop chasing late invoices?",
      answered: true,
      brands: ["Xero"],
      youNamed: false,
      citations: 2,
      sources: [
        { domain: "reviews.example.test", type: "review" },
        { domain: "ledgerly.test", type: "company" },
      ],
    },
    {
      question: "Which invoicing tool is cheapest?",
      answered: true,
      brands: [],
      youNamed: false,
      citations: 0,
      sources: [],
    },
    {
      question: "Unanswered?",
      answered: false,
      brands: [],
      youNamed: false,
      citations: 0,
      sources: [],
    },
  ],
  sources: [],
  ...over,
});

const site = (failing: { id: string; steps: string[] }[]): SiteCheckOutcome => ({
  kind: "checked",
  site: "https://ledgerly.test/",
  checks: failing.map((f) => ({
    id: f.id as never,
    label: f.id,
    ok: false,
    steps: f.steps,
  })),
});

describe("visibilityScore", () => {
  it("is the share of answered questions that named you, out of 100", () => {
    expect(visibilityScore(report())).toBe(25);
    expect(visibilityScore(report({ answered: 3, brandNamedIn: 2 }))).toBe(67);
    expect(visibilityScore(report({ answered: 0, brandNamedIn: 0 }))).toBe(0);
  });
});

describe("buildFixes", () => {
  it("makes one fix per failing site check and per answered question that did not name you", () => {
    const fixes = buildFixes(
      report(),
      "ledgerly.test",
      site([
        { id: "indexable", steps: [SITE_CHECK_STEPS.noindex] },
        { id: "h1", steps: [SITE_CHECK_STEPS.h1None] },
      ]),
    );
    expect(fixes.map((f) => f.id)).toEqual(["site:indexable", "answer:1", "answer:2", "site:h1"]);
    expect(fixes.map((f) => f.impact)).toEqual(["high", "high", "medium", "low"]);
  });

  it("ranks an answer that named a rival above one that named no one", () => {
    const fixes = buildFixes(report(), "ledgerly.test", null);
    expect(fixes.find((f) => f.id === "answer:1")!.impact).toBe("high");
    expect(fixes.find((f) => f.id === "answer:2")!.impact).toBe("medium");
  });

  it("gives an answer fix its places to start, never the user's own site", () => {
    const fix = buildFixes(report(), "ledgerly.test", null).find((f) => f.id === "answer:1")!;
    expect(fix.title).toBe('Not named for "How do I stop chasing late invoices?"');
    expect(fix.steps.join(" ")).toContain("reviews.example.test (review site)");
    expect(fix.steps.join(" ")).not.toContain("ledgerly.test (");
    expect(fix.steps.join(" ")).toContain("Named instead: Xero.");
  });

  it("uses the fixed site-check steps, word for word", () => {
    const fix = buildFixes(
      report(),
      "ledgerly.test",
      site([{ id: "sitemap", steps: [SITE_CHECK_STEPS.sitemap] }]),
    ).find((f) => f.id === "site:sitemap")!;
    expect(fix.title).toBe("Search engines cannot find your sitemap");
    expect(fix.steps).toEqual([SITE_CHECK_STEPS.sitemap]);
  });

  it("works without site checks (unreachable or not run)", () => {
    expect(
      buildFixes(report(), "ledgerly.test", { kind: "unreachable", message: "x" }),
    ).toHaveLength(2);
  });
});

describe("publicFixes: what a visitor without an account is sent", () => {
  const all = () =>
    buildFixes(
      report(),
      "ledgerly.test",
      site([
        { id: "indexable", steps: [SITE_CHECK_STEPS.noindex] },
        { id: "sitemap", steps: [SITE_CHECK_STEPS.sitemap] },
      ]),
    );

  it("sends only the title and impact of every fix, none in full", () => {
    const out = publicFixes(all());
    expect(out.sample).toBeNull();
    expect(out.locked.map((f) => f.id)).toEqual([
      "site:indexable",
      "answer:1",
      "site:sitemap",
      "answer:2",
    ]);
    for (const f of out.locked) expect(Object.keys(f).sort()).toEqual(["id", "impact", "title"]);
  });

  it("carries no step text of a locked fix anywhere in what it returns", () => {
    const out = JSON.stringify(publicFixes(all()));
    expect(out).not.toContain(SITE_CHECK_STEPS.sitemap);
    expect(out).not.toContain(SITE_CHECK_STEPS.noindex);
    expect(out).not.toContain("reviews.example.test");
  });

  it("is empty when there is nothing to fix", () => {
    expect(publicFixes([])).toEqual({ sample: null, locked: [] });
  });
});
