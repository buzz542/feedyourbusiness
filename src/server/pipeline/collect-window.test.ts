import { describe, expect, it } from "vitest";
import { collectWindowHours, DAILY_WINDOW_HOURS, FIRST_RUN_WINDOW_HOURS } from "./collect";

/**
 * The first run reads a week, so a new feed opens on fresh posts (the founder, 5 Dec 2026; it read a
 * month from 24 Nov). A daily run reads two days.
 */
describe("collectWindowHours", () => {
  it("reads a week on a product's first run", () => {
    expect(collectWindowHours(true)).toBe(FIRST_RUN_WINDOW_HOURS);
    expect(FIRST_RUN_WINDOW_HOURS).toBe(7 * 24);
  });

  it("reads the last 48 hours on a daily run", () => {
    expect(collectWindowHours(false)).toBe(DAILY_WINDOW_HOURS);
    expect(DAILY_WINDOW_HOURS).toBe(48);
  });
});
