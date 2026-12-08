import { describe, expect, it } from "vitest";
import { buildWeekFor, isMonday, mondayOf, previousWeek, weekBounds, weekLabel } from "./week";

/** The Build tab's weeks: Monday to Monday, London time (docs/PLAN.md 6.5, 6.6). */

describe("weeks", () => {
  it("finds the Monday of a London date's week", () => {
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
    expect(mondayOf("2026-12-13")).toBe("2026-12-07");
    expect(mondayOf("2026-12-10")).toBe("2026-12-07");
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });

  it("synthesizes this week on Sunday night, and the week just ended on other days", () => {
    // The weekly cron, Sunday 21:00 UTC: still that week in London, summer and winter.
    expect(buildWeekFor(new Date("2026-12-13T21:00:00Z"))).toBe("2026-12-07");
    expect(buildWeekFor(new Date("2026-06-14T21:00:00Z"))).toBe("2026-06-08");
    // The daily cron's Monday catch-up, 06:00 UTC: the week that ended last night.
    expect(buildWeekFor(new Date("2026-12-14T06:00:00Z"))).toBe("2026-12-07");
    expect(buildWeekFor(new Date("2026-06-15T06:00:00Z"))).toBe("2026-06-08");
    // Sunday 23:30 UTC in summer is already Monday in London.
    expect(buildWeekFor(new Date("2026-06-14T23:30:00Z"))).toBe("2026-06-08");
  });

  it("bounds a week at London midnight, across the daylight saving change", () => {
    expect(weekBounds("2026-12-07")).toEqual({
      from: new Date("2026-12-07T00:00:00Z"),
      to: new Date("2026-12-14T00:00:00Z"),
    });
    // Summer time: London midnight is 23:00 UTC the day before.
    expect(weekBounds("2026-06-08")).toEqual({
      from: new Date("2026-06-07T23:00:00Z"),
      to: new Date("2026-06-14T23:00:00Z"),
    });
    // The week the clocks go back (25 Oct 2026).
    expect(weekBounds("2026-10-19")).toEqual({
      from: new Date("2026-10-18T23:00:00Z"),
      to: new Date("2026-10-26T00:00:00Z"),
    });
  });

  it("knows the week before, a Monday, and how to say a week", () => {
    expect(previousWeek("2026-12-07")).toBe("2026-11-30");
    expect(previousWeek("2027-01-04")).toBe("2026-12-28");
    expect(isMonday("2026-12-07")).toBe(true);
    expect(isMonday("2026-12-08")).toBe(false);
    expect(isMonday("not-a-date")).toBe(false);
    expect(isMonday("2026-02-30")).toBe(false);
    expect(weekLabel("2026-12-07")).toBe("Week of December 7, 2026");
  });
});
