import { describe, expect, it } from "vitest";
import {
  auditDailyUsd,
  auditEmailOptional,
  auditEnabled,
  auditLimits,
  customersDailyLimit,
  customersEnabled,
} from "./config";

describe("audit config", () => {
  it("is off unless AI_AUDIT_ENABLED is exactly 1", () => {
    expect(auditEnabled({})).toBe(false);
    expect(auditEnabled({ AI_AUDIT_ENABLED: "true" })).toBe(false);
    expect(auditEnabled({ AI_AUDIT_ENABLED: "0" })).toBe(false);
    expect(auditEnabled({ AI_AUDIT_ENABLED: "1" })).toBe(true);
  });

  it("defaults to 3 per IP, 2 per email and 40 a day, and ignores bad values", () => {
    expect(auditLimits({})).toEqual({ ip: 3, email: 2, global: 40 });
    expect(auditLimits({ AI_AUDIT_PER_IP_DAILY: "5", AI_AUDIT_DAILY_CAP: "100" })).toEqual({
      ip: 5,
      email: 2,
      global: 100,
    });
    expect(
      auditLimits({
        AI_AUDIT_PER_IP_DAILY: "0",
        AI_AUDIT_PER_EMAIL_DAILY: "abc",
        AI_AUDIT_DAILY_CAP: "-4",
      }),
    ).toEqual({
      ip: 3,
      email: 2,
      global: 40,
    });
  });
});

describe("the audit's own daily dollars", () => {
  it("is off unless set, and takes a sensible override only", () => {
    expect(auditDailyUsd({})).toBeNull();
    expect(auditDailyUsd({ AI_AUDIT_DAILY_USD: "3.5" })).toBe(3.5);
    for (const bad of ["0", "-1", "abc", "5000", ""])
      expect(auditDailyUsd({ AI_AUDIT_DAILY_USD: bad })).toBeNull();
  });
});

describe("the optional email switch", () => {
  it("is on only for exactly 1", () => {
    expect(auditEmailOptional({ AI_AUDIT_EMAIL_OPTIONAL: "1" })).toBe(true);
    for (const v of [undefined, "", "0", "true"])
      expect(auditEmailOptional({ AI_AUDIT_EMAIL_OPTIONAL: v })).toBe(false);
  });
});

describe("the customers step's switches (the founder, 13 Dec 2026)", () => {
  it("is off until AI_AUDIT_CUSTOMERS_ENABLED is exactly 1", () => {
    expect(customersEnabled({})).toBe(false);
    expect(customersEnabled({ AI_AUDIT_CUSTOMERS_ENABLED: "true" })).toBe(false);
    expect(customersEnabled({ AI_AUDIT_CUSTOMERS_ENABLED: "1" })).toBe(true);
  });

  it("limits the searches a day to 40 unless set, and ignores a nonsense value", () => {
    expect(customersDailyLimit({})).toBe(40);
    expect(customersDailyLimit({ AI_AUDIT_CUSTOMERS_DAILY: "25" })).toBe(25);
    for (const bad of ["0", "-3", "1.5", "lots", "100000"])
      expect(customersDailyLimit({ AI_AUDIT_CUSTOMERS_DAILY: bad })).toBe(40);
  });
});
