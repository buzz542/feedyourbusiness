import { describe, expect, it } from "vitest";
import { competitorGaps, positionSummary, sourceBreakdown, trendPoints } from "./insights";
import { buildReport } from "./rules";
import type { AuditRun } from "./runs";

/** Insights read from a report or the stored runs, with invented data. No model, no network. */

const at = new Date("2026-12-06T10:00:00Z");
const ask = (question: string, brands: string[], citations: string[] = []) => ({
  question,
  answer: { brands, citations, askedAt: at },
});

const report = buildReport({
  engine: "test-engine",
  brand: "Ledgerly",
  domain: "ledgerly.example",
  items: [
    ask(
      "Best invoicing tool for freelancers?",
      ["Paybook", "Ledgerly", "Billo"],
      [
        "https://www.reddit.com/r/freelance/comments/abc/x",
        "https://blog.example/best-invoicing-tools",
      ],
    ),
    ask(
      "Which invoicing app sends reminders?",
      ["Ledgerly", "Paybook"],
      ["https://blog.example/best-invoicing-tools"],
    ),
    ask(
      "Cheap invoicing for a one person shop?",
      ["Paybook", "Billo"],
      ["https://blog.example/best-invoicing-tools", "https://ledgerly.example/pricing"],
    ),
    ask("Invoicing that handles tax?", ["Billo"]),
    { question: "Unanswered one?", answer: null },
  ],
});

describe("trendPoints", () => {
  const run = (day: number, named: number, brands: AuditRun["brands"]): AuditRun => ({
    runAt: new Date(Date.UTC(2026, 11, day)),
    trigger: "weekly",
    asked: 10,
    named,
    brands,
  });
  const runs = [
    run(20, 6, [
      { name: "Ledgerly", answers: 6, isYou: true },
      { name: "Paybook", answers: 6, isYou: false },
    ]),
    run(13, 3, [
      { name: "Ledgerly", answers: 3, isYou: true },
      { name: "Paybook", answers: 9, isYou: false },
    ]),
  ];

  it("returns oldest first with whole-percent visibility and share of voice", () => {
    const points = trendPoints(runs);
    expect(points.map((p) => p.runAt.getUTCDate())).toEqual([13, 20]);
    expect(points.map((p) => p.namedPercent)).toEqual([30, 60]);
    expect(points.map((p) => p.shareOfVoice)).toEqual([25, 50]);
    expect(points[1]).toMatchObject({ named: 6, asked: 10 });
  });

  it("has no share of voice when no brand was named", () => {
    expect(
      trendPoints([run(1, 0, [{ name: "Ledgerly", answers: 0, isYou: true }])])[0]!.shareOfVoice,
    ).toBeNull();
  });

  it("is empty with no runs", () => {
    expect(trendPoints([])).toEqual([]);
  });
});

describe("sourceBreakdown", () => {
  const b = sourceBreakdown(report, "ledgerly.example");

  it("ranks cited sites by questions and splits named from not named", () => {
    const blog = b.rows.find((r) => r.domain === "blog.example")!;
    expect(blog).toMatchObject({ questions: 3, whenNamed: 2, whenNotNamed: 1 });
    expect(b.rows[0]!.domain).toBe("blog.example");
  });

  it("marks your own site and leaves it out of the gap column's targets", () => {
    const own = b.rows.find((r) => r.domain === "ledgerly.example")!;
    expect(own.isYours).toBe(true);
    expect(b.targets.map((t) => t.domain)).not.toContain("ledgerly.example");
    expect(b.targets.map((t) => t.domain)).toContain("blog.example");
  });

  it("counts the mix of page types among other sites, never a path", () => {
    expect(b.typeMix.reduce((n, t) => n + t.sites, 0)).toBe(2);
    expect(JSON.stringify(b)).not.toContain("/comments/");
    expect(JSON.stringify(b)).not.toContain("best-invoicing-tools");
  });
});

describe("positionSummary", () => {
  it("averages where you are named in the answers that name you", () => {
    const p = positionSummary(report);
    expect(p.questionsNamed).toBe(2);
    expect(p.average).toBe(1.5);
    expect(p.best).toBe(1);
    expect(p.perQuestion).toEqual([
      { question: "Best invoicing tool for freelancers?", position: 2, of: 3 },
      { question: "Which invoicing app sends reminders?", position: 1, of: 2 },
    ]);
  });

  it("has no average when you are never named", () => {
    const none = buildReport({
      engine: "e",
      brand: "Ledgerly",
      domain: "ledgerly.example",
      items: [ask("Q one here?", ["Paybook"])],
    });
    expect(positionSummary(none)).toMatchObject({ average: null, best: null, questionsNamed: 0 });
  });
});

describe("competitorGaps", () => {
  const g = competitorGaps(report);

  it("lists answered questions that named others but not you, with who", () => {
    expect(g.questions).toEqual([
      { question: "Cheap invoicing for a one person shop?", rivals: ["Paybook", "Billo"] },
      { question: "Invoicing that handles tax?", rivals: ["Billo"] },
    ]);
  });

  it("tallies rivals by how many gaps they fill, most first", () => {
    expect(g.rivals).toEqual([
      { name: "Billo", questions: 2 },
      { name: "Paybook", questions: 1 },
    ]);
  });

  it("skips unanswered questions and answers that named nobody", () => {
    expect(g.questions.map((q) => q.question)).not.toContain("Unanswered one?");
  });
});
