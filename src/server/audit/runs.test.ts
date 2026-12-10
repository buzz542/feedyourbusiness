import { describe, expect, it } from "vitest";
import { chartBars, compareLine, MAX_BARS, toAuditRun, topicQuery, type AuditRun } from "./runs";

/** The Get found chart's rules (docs/TASKS.md G5d), from invented runs. */

const run = (over: Partial<AuditRun> = {}): AuditRun => ({
  runAt: new Date("2026-12-08T06:00:00Z"),
  trigger: "weekly",
  asked: 12,
  named: 3,
  brands: [
    { name: "Paybook", answers: 9, isYou: false },
    { name: "Ledgerly", answers: 3, isYou: true },
    { name: "Fynn", answers: 5, isYou: false },
  ],
  ...over,
});

describe("toAuditRun", () => {
  const row = {
    run_at: "2026-12-08T06:00:00Z",
    trigger: "weekly",
    questions_asked: 12,
    questions_where_named: 3,
    brand_counts: [{ name: "Ledgerly", answers: 3, isYou: true }],
  };

  it("reads a stored row", () => {
    expect(toAuditRun(row)).toEqual({
      runAt: new Date("2026-12-08T06:00:00Z"),
      trigger: "weekly",
      asked: 12,
      named: 3,
      brands: [{ name: "Ledgerly", answers: 3, isYou: true }],
      questions: [],
    });
  });

  it("reads the per-question list, skipping entries of the wrong shape", () => {
    const out = toAuditRun({
      ...row,
      per_question: [
        { i: 0, named: true, position: 2 },
        { i: 1, named: false, position: null },
        { i: 2, named: true, position: null },
        { i: "3", named: true, position: 1 },
        { i: 4, named: "yes", position: 1 },
        { i: 5, named: true, position: 0 },
        { i: 20, named: true, position: 1 },
        null,
      ],
    });
    expect(out!.questions).toEqual([
      { i: 0, named: true, position: 2 },
      { i: 1, named: false, position: null },
      { i: 2, named: true, position: null },
    ]);
    expect(toAuditRun({ ...row, per_question: "x" })!.questions).toEqual([]);
  });

  it("drops a row it cannot read, and a brand entry with the wrong shape", () => {
    expect(toAuditRun({ ...row, run_at: "not a date" })).toBeNull();
    expect(toAuditRun({ ...row, brand_counts: "x" })).toBeNull();
    expect(toAuditRun({ ...row, trigger: "other" })).toBeNull();
    expect(toAuditRun({ ...row, questions_asked: 0 })).toBeNull();
    expect(
      toAuditRun({ ...row, brand_counts: [{ name: "A", answers: 1, isYou: false }, { x: 1 }] })
        ?.brands,
    ).toEqual([{ name: "A", answers: 1, isYou: false }]);
  });
});

describe("chartBars", () => {
  it("ranks brands by how many answers named them, most first", () => {
    expect(chartBars(run(), "Ledgerly").map((b) => b.name)).toEqual([
      "Paybook",
      "Fynn",
      "Ledgerly",
    ]);
  });

  it("marks your brand, and breaks ties by putting you first and then by name", () => {
    const bars = chartBars(
      run({
        brands: [
          { name: "Zed", answers: 4, isYou: false },
          { name: "Ledgerly", answers: 4, isYou: true },
          { name: "Abe", answers: 4, isYou: false },
        ],
      }),
      "Ledgerly",
    );
    expect(bars.map((b) => [b.name, b.isYou])).toEqual([
      ["Ledgerly", true],
      ["Abe", false],
      ["Zed", false],
    ]);
  });

  it("keeps at most 8 bars and still shows you when you rank below them", () => {
    const others = Array.from({ length: 10 }, (_, i) => ({
      name: `Brand ${String.fromCharCode(65 + i)}`,
      answers: 10 - i,
      isYou: false,
    }));
    const bars = chartBars(
      run({ asked: 12, brands: [...others, { name: "Ledgerly", answers: 1, isYou: true }] }),
      "Ledgerly",
    );
    expect(bars).toHaveLength(MAX_BARS);
    expect(bars.at(-1)).toMatchObject({ name: "Ledgerly", answers: 1, isYou: true });
    expect(bars.slice(0, -1).map((b) => b.name)).toEqual(others.slice(0, 7).map((b) => b.name));
  });

  it("shows your brand at zero when no answer named it", () => {
    const bars = chartBars(
      run({ named: 0, brands: [{ name: "Paybook", answers: 9, isYou: false }] }),
      "Ledgerly",
    );
    expect(bars).toEqual([
      { name: "Paybook", answers: 9, isYou: false },
      { name: "Ledgerly", answers: 0, isYou: true },
    ]);
  });

  it("labels each bar in whole answers out of the answers asked", () => {
    expect(chartBars(run(), "Ledgerly").every((b) => b.answers <= run().asked)).toBe(true);
  });
});

describe("compareLine", () => {
  const prev = run({ runAt: new Date("2026-12-01T06:00:00Z"), named: 2 });

  it("is empty with no earlier run", () => {
    expect(compareLine(run(), null)).toBeNull();
  });

  it("says the count in each run, plainly, and never a verdict", () => {
    expect(compareLine(run({ named: 3 }), prev)).toBe(
      "Named in 3 of 12 answers this run, and in 2 of 12 on December 1, 2026.",
    );
    expect(compareLine(run({ named: 2 }), prev)).toBe(
      "Named in 2 of 12 answers this run, and in 2 of 12 on December 1, 2026.",
    );
    expect(compareLine(run(), prev)).not.toMatch(/up|down|better|worse|improv|grow|drop|—/i);
  });

  it("uses each run's own number of answers", () => {
    expect(compareLine(run({ named: 3, asked: 12 }), { ...prev, asked: 10 })).toContain(
      "in 2 of 10 on December 1, 2026",
    );
  });
});

describe("topicQuery", () => {
  it("takes the topic word out of a question", () => {
    expect(topicQuery("Best invoicing tool for freelancers?")).toBe("invoicing");
    expect(topicQuery("Which invoicing app sends reminders?")).toBe("invoicing");
    expect(topicQuery("What is the best scheduling software for physiotherapists?")).toBe(
      "scheduling",
    );
  });

  it("is nothing when the question has no topic word", () => {
    expect(topicQuery("What is the best tool for this?")).toBeUndefined();
    expect(topicQuery("")).toBeUndefined();
  });

  it("is plain letters, so it is safe in an address and a search", () => {
    expect(topicQuery("Which CRM's invoices & quotes work?")).toMatch(/^[a-z]+$/);
  });
});
