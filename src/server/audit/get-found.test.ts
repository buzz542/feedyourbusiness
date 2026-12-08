import { describe, expect, it } from "vitest";
import { buildReport } from "./rules";
import { ACTIONS, getFoundPlan, TYPE_LABELS } from "./get-found";

/**
 * Get found (the founder, 8 Dec 2026): from the latest claimed audit, each question where the
 * brand was not named, the sites its answer cited with their plain page type, and a fixed checklist
 * per type. Fixed rules, no model, no fetch.
 */

const at = new Date("2026-12-06T10:00:00Z");
const report = buildReport({
  engine: "test-engine",
  brand: "Ledgerly",
  domain: "ledgerly.example",
  items: [
    {
      question: "Best invoicing tool for freelancers?",
      answer: {
        brands: ["Paybook"],
        citations: [
          "https://www.reddit.com/r/freelance/comments/abc/x",
          "https://www.g2.com/categories/invoicing",
          "https://blog.example/best-invoicing-tools",
          "https://paybook.example/pricing",
          "https://ledgerly.example/features",
        ],
        askedAt: at,
      },
    },
    {
      question: "Which invoicing app sends reminders?",
      answer: { brands: ["Ledgerly", "Paybook"], citations: [], askedAt: at },
    },
    { question: "Cheapest invoicing tool?", answer: null },
    {
      question: "Invoicing tool with no cited pages?",
      answer: { brands: ["Paybook"], citations: [], askedAt: at },
    },
  ],
});

describe("getFoundPlan", () => {
  const plan = getFoundPlan(report, "ledgerly.example");

  it("leads with the same headline as the report", () => {
    expect(plan.brand).toBe("Ledgerly");
    expect(plan.named).toBe(1);
    expect(plan.answered).toBe(3);
    expect(plan.runDate).toBe("2026-12-06");
  });

  it("lists only answered questions that did not name the brand", () => {
    expect(plan.gaps.map((g) => g.question)).toEqual([
      "Best invoicing tool for freelancers?",
      "Invoicing tool with no cited pages?",
    ]);
  });

  it("gives each cited site its plain page type, domains only, never the user's own site", () => {
    expect(plan.gaps[0]!.sites).toEqual([
      { domain: "reddit.com", type: "community", label: "community" },
      { domain: "g2.com", type: "review", label: "review site" },
      { domain: "blog.example", type: "roundup", label: "roundup" },
      { domain: "paybook.example", type: "company", label: "company site" },
    ]);
    expect(JSON.stringify(plan)).not.toContain("/r/freelance");
  });

  it("pairs each gap with the fixed actions for the page types it cited, each once, in order", () => {
    expect(plan.gaps[0]!.actions).toEqual([
      ACTIONS.community,
      ACTIONS.review,
      ACTIONS.roundup,
      ACTIONS.company,
    ]);
    // No cited sites: improving your own page is still something you can do.
    expect(plan.gaps[1]!.actions).toEqual([ACTIONS.company]);
  });

  it("has fixed copy that never promises a change in what AI says, with no em dash", () => {
    const all = [...Object.values(ACTIONS), ...Object.values(TYPE_LABELS)].join(" ");
    expect(all).not.toMatch(/will (rank|get recommended|be recommended|appear)|guarantee/i);
    expect(all).not.toContain("—");
    expect(ACTIONS.community).toMatch(/say you built it/i);
    expect(ACTIONS.review).toMatch(/never reward or filter/i);
  });

  it("has no gaps when every answer named the brand", () => {
    const all = buildReport({
      engine: "e",
      brand: "Ledgerly",
      domain: "ledgerly.example",
      items: [{ question: "q?", answer: { brands: ["Ledgerly"], citations: [], askedAt: at } }],
    });
    expect(getFoundPlan(all, "ledgerly.example").gaps).toEqual([]);
  });
});
