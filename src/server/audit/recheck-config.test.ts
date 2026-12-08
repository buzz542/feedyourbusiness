import { describe, expect, it } from "vitest";
import { loadRecheckConfig } from "./recheck-config";

describe("loadRecheckConfig", () => {
  it("is off unless AUDIT_RECHECK_ENABLED is exactly 1", () => {
    expect(loadRecheckConfig({}).enabled).toBe(false);
    for (const v of ["0", "true", "yes", "", " 1", "2"])
      expect(loadRecheckConfig({ AUDIT_RECHECK_ENABLED: v }).enabled, v).toBe(false);
    expect(loadRecheckConfig({ AUDIT_RECHECK_ENABLED: "1" }).enabled).toBe(true);
  });

  it("defaults to 50 runs a day and 40 percent of the daily model cap, and takes overrides in range", () => {
    expect(loadRecheckConfig({})).toEqual({ enabled: false, maxPerDay: 50, dailyShare: 0.4 });
    expect(
      loadRecheckConfig({ AUDIT_RECHECK_MAX_PER_DAY: "10", AUDIT_RECHECK_DAILY_SHARE: "0.25" }),
    ).toMatchObject({ maxPerDay: 10, dailyShare: 0.25 });
  });

  it("falls back to the defaults for a value that is not a number in range, never to no limit", () => {
    for (const v of ["0", "-5", "abc", "10000", "1.5"])
      expect(loadRecheckConfig({ AUDIT_RECHECK_MAX_PER_DAY: v }).maxPerDay, v).toBe(50);
    for (const v of ["0", "-1", "abc", "1.5", "0.01"])
      expect(loadRecheckConfig({ AUDIT_RECHECK_DAILY_SHARE: v }).dailyShare, v).toBe(0.4);
  });
});
