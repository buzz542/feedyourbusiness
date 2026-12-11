import { describe, expect, it } from "vitest";
import {
  competitorGaps,
  positionSummary,
  rivalTrend,
  questionHistory,
  sourceBreakdown,
  trendPoints,
} from "./insights";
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

describe("caps and older reports", () => {
  it("counts you separately when you are named below the first 6 brands", () => {
    const r = buildReport({
      engine: "e",
      brand: "Ledgerly",
      domain: "ledgerly.example",
      items: [ask("Many options here?", ["A1", "B2", "C3", "D4", "E5", "F6", "Ledgerly", "H8"])],
    });
    const p = positionSummary(r);
    expect(r.brandNamedIn).toBe(1);
    expect(p.questionsNamed).toBe(1);
    expect(p.unlisted).toBe(1);
    expect(p.perQuestion).toEqual([]);
    expect(p.average).toBeNull();
  });

  it("has no share of voice when the brand list is at its cap", () => {
    const brands = Array.from({ length: 15 }, (_, i) => ({
      name: `B${i}`,
      answers: 1,
      isYou: false,
    }));
    const run = (list: typeof brands): AuditRun => ({
      runAt: new Date("2026-12-01T00:00:00Z"),
      trigger: "weekly",
      asked: 10,
      named: 4,
      brands: list,
    });
    expect(trendPoints([run(brands)])[0]!.shareOfVoice).toBeNull();
    // You absent from the list: your count is the run's own `named`, not zero.
    expect(trendPoints([run(brands.slice(0, 2))])[0]!.shareOfVoice).toBe(67);
  });

  it("does not throw on a report without sources or per-question sources", () => {
    const old = JSON.parse(JSON.stringify(report));
    delete old.sources;
    for (const q of old.perQuestion) delete q.sources;
    expect(() => sourceBreakdown(old, "ledgerly.example")).not.toThrow();
    delete old.perQuestion;
    expect(() => competitorGaps(old)).not.toThrow();
    expect(() => positionSummary(old)).not.toThrow();
  });
});

describe("questionHistory", () => {
  const mk = (day: number, questions: AuditRun["questions"]): AuditRun => ({
    runAt: new Date(Date.UTC(2026, 11, day)),
    trigger: "weekly",
    asked: 4,
    named: 1,
    brands: [],
    questions,
  });
  const runs = [
    mk(20, [
      { i: 0, named: true, position: 1 },
      { i: 1, named: false, position: null },
    ]),
    mk(13, [
      { i: 0, named: true, position: 3 },
      { i: 1, named: false, position: null },
      { i: 2, named: true, position: null },
    ]),
    mk(6, []),
  ];
  const h = questionHistory(report, runs);

  it("gives each question its outcome per run, oldest run first, from the runs that have the data", () => {
    expect(h).not.toBeNull();
    expect(h!.runs.map((r) => r.getUTCDate())).toEqual([13, 20]);
    const first = h!.rows[0]!;
    expect(first.question).toBe("Best invoicing tool for freelancers?");
    expect(first.cells).toEqual([
      { state: "named", position: 3 },
      { state: "named", position: 1 },
    ]);
  });

  it("marks a question with no result in a run, and named below the listed brands", () => {
    const third = h!.rows[2]!;
    expect(third.cells).toEqual([{ state: "named", position: null }, { state: "no_answer" }]);
    expect(h!.rows[1]!.cells[0]).toEqual({ state: "not_named" });
  });

  it("is null with fewer than two runs that carry per-question data", () => {
    expect(questionHistory(report, [runs[0]!, runs[2]!])).toBeNull();
    expect(questionHistory(report, [])).toBeNull();
  });

  it("ignores indexes the report has no question for", () => {
    const odd = questionHistory(report, [
      mk(13, [{ i: 9, named: true, position: 1 }]),
      mk(20, [{ i: 0, named: true, position: 1 }]),
    ]);
    expect(odd!.rows.map((r) => r.question)).not.toContain(undefined);
    expect(odd!.rows).toHaveLength(report.perQuestion.length);
  });
});

describe("average position per run", () => {
  it("is the mean place among questions with a listed position, null without one", () => {
    const run: AuditRun = {
      runAt: new Date("2026-12-01T00:00:00Z"),
      trigger: "weekly",
      asked: 3,
      named: 3,
      brands: [],
      questions: [
        { i: 0, named: true, position: 1 },
        { i: 1, named: true, position: 2 },
        { i: 2, named: true, position: null },
      ],
    };
    expect(trendPoints([run])[0]!.averagePosition).toBe(1.5);
    expect(trendPoints([{ ...run, questions: [] }])[0]!.averagePosition).toBeNull();
  });
});

describe("rivalTrend (Growth and up, GR3)", () => {
  const run = (day: string, asked: number, brands: [string, number][]) => ({
    runAt: new Date(`${day}T09:00:00Z`),
    trigger: "weekly" as const,
    asked,
    named: 1,
    brands: [
      { name: "Ledgerly", answers: 1, isYou: true },
      ...brands.map(([name, answers]) => ({ name, answers, isYou: false })),
    ],
  });

  it("follows the 3 rivals named most in the latest run, as a share of answers per run, oldest first", () => {
    const out = rivalTrend([
      run("2026-12-08", 10, [
        ["Paydrift", 6],
        ["Billnest", 4],
        ["Wavely", 2],
        ["Tiny", 1],
      ]),
      run("2026-12-01", 8, [
        ["Paydrift", 2],
        ["Billnest", 4],
      ]),
    ]);
    expect(out.dates).toEqual(["2026-12-01", "2026-12-08"]);
    expect(out.rivals).toEqual([
      { name: "Paydrift", percents: [25, 60] },
      { name: "Billnest", percents: [50, 40] },
      { name: "Wavely", percents: [null, 20] },
    ]);
  });

  it("is empty with fewer than two runs", () => {
    expect(rivalTrend([run("2026-12-08", 10, [["Paydrift", 6]])]).rivals).toEqual([]);
  });
});
