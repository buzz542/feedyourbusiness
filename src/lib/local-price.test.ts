import { describe, expect, it } from "vitest";
import { estimateLocalPrice, regionFromLocale } from "./local-price";

describe("regionFromLocale", () => {
  it("reads the country from a browser locale", () => {
    expect(regionFromLocale("en-US")).toBe("US");
    expect(regionFromLocale("de-DE")).toBe("DE");
    expect(regionFromLocale("en-GB")).toBe("GB");
  });
  it("fills a missing country from the language's likely one, and gives up on nonsense", () => {
    expect(regionFromLocale("fr")).toBe("FR");
    expect(regionFromLocale("")).toBeNull();
    expect(regionFromLocale("not a locale!!")).toBeNull();
  });
});

describe("estimateLocalPrice", () => {
  it("shows nothing in the UK, where the price is already in pounds", () => {
    expect(estimateLocalPrice(2900, "GB")).toBeNull();
  });
  it("shows nothing when the country is unknown or has no listed currency", () => {
    expect(estimateLocalPrice(2900, null)).toBeNull();
    expect(estimateLocalPrice(2900, "ZZ")).toBeNull();
  });
  it("converts to a rounded whole amount in the visitor's currency", () => {
    const us = estimateLocalPrice(2900, "US");
    expect(us?.currency).toBe("USD");
    expect(us?.text).toMatch(/^\$\d+$/);
    expect(Number(us?.text.slice(1))).toBeGreaterThan(29);
  });
  it("maps euro-area countries to euros", () => {
    expect(estimateLocalPrice(2900, "DE")?.currency).toBe("EUR");
    expect(estimateLocalPrice(2900, "FR")?.currency).toBe("EUR");
  });
});

import { localPriceNote } from "./local-price";

describe("localPriceNote", () => {
  it("says it is an estimate and what is really charged", () => {
    const note = localPriceNote(2900, "US");
    expect(note).toMatch(/^About \$\d+ a month at recent exchange rates\./);
    expect(note).toContain("You are charged £29 in pounds sterling");
    expect(note).toContain("your bank may add a currency fee");
  });
  it("is null for the UK", () => {
    expect(localPriceNote(2900, "GB")).toBeNull();
  });
});
