import { describe, expect, it } from "vitest";
import {
  dollars,
  entitlementsFor,
  isSellable,
  priceIdsFromEnv,
  RECHECK_FEATURE,
  tierById,
  tierFeatures,
  tierForPriceId,
  tierOfPlan,
  TIERS,
} from "./tiers";

describe("the tiers", () => {
  it("are the founder's four prices, in order", () => {
    expect(TIERS.map((t) => [t.id, dollars(t.unitAmount)])).toEqual([
      ["starter", "$29"],
      ["founder", "$69"],
      ["growth", "$149"],
      ["agency", "$349"],
    ]);
  });

  it("keep the Founder plan stored as 'pro', so existing customers keep everything", () => {
    expect(tierOfPlan("pro")?.id).toBe("founder");
    expect(entitlementsFor("pro")).toMatchObject({ findClients: true, getFound: true });
  });

  it("give Starter Find clients and never Get found", () => {
    expect(entitlementsFor("starter")).toMatchObject({ findClients: true, getFound: false });
  });

  it("give Starter no free trial and no suggested replies (the founder, 12 Dec 2026)", () => {
    expect(tierById("starter").trial).toBe(false);
    expect(entitlementsFor("starter").suggestedReplies).toBe(false);
    expect(tierById("starter").features.join(" ")).not.toMatch(/suggested repl/i);
    // Only Founder has the trial (the founder, 12 Dec 2026: "change that on the free trial").
    expect(TIERS.filter((t) => t.trial && t.built).map((t) => t.id)).toEqual(["founder"]);
    for (const plan of ["pro", "growth", "agency"])
      expect(entitlementsFor(plan).suggestedReplies).toBe(true);
    for (const plan of ["none", null, "platinum"])
      expect(entitlementsFor(plan).suggestedReplies).toBe(false);
  });

  it("never grant Get found for 'none', null or an unknown plan", () => {
    for (const plan of ["none", null, undefined, "platinum", ""]) {
      expect(entitlementsFor(plan).getFound).toBe(false);
    }
  });
});

describe("what Growth and Agency add (docs/TASKS.md GR1 to GR5)", () => {
  it("gives Growth and Agency CSV export, checks every 3 days, rivals over time and twice the feed", () => {
    for (const plan of ["growth", "agency"])
      expect(entitlementsFor(plan)).toEqual({
        findClients: true,
        suggestedReplies: true,
        getFound: true,
        csvExport: true,
        recheckEveryDays: 3,
        rivalTrend: true,
        feedBudgetFactor: 2,
      });
  });

  it("gives Founder, Starter and no plan none of it", () => {
    for (const plan of ["pro", "starter", "none", null, "platinum"]) {
      const e = entitlementsFor(plan);
      expect([e.csvExport, e.rivalTrend, e.recheckEveryDays, e.feedBudgetFactor]).toEqual([
        false,
        false,
        7,
        1,
      ]);
    }
  });
});

describe("selling a tier", () => {
  const all = {
    STRIPE_PRICE_ID_STARTER: "price_starter1",
    STRIPE_PRICE_ID_FOUNDER: "price_founder1",
    STRIPE_PRICE_ID_GROWTH: "price_growth1",
    STRIPE_PRICE_ID_AGENCY: "price_agency1",
  };

  it("reads each tier's price ID, and the Founder one from STRIPE_PRICE_ID as before", () => {
    expect(priceIdsFromEnv(all)).toEqual({
      starter: "price_starter1",
      founder: "price_founder1",
      growth: "price_growth1",
      agency: "price_agency1",
    });
    expect(priceIdsFromEnv({ STRIPE_PRICE_ID: "price_old" })).toEqual({ founder: "price_old" });
  });

  it("ignores a malformed price ID", () => {
    expect(priceIdsFromEnv({ STRIPE_PRICE_ID_STARTER: "prod_123" })).toEqual({});
  });

  it("sells Growth once priced (built 11 Dec 2026), never Agency: its core is not built", () => {
    const ids = priceIdsFromEnv(all);
    expect(isSellable(tierById("growth"), ids)).toBe(true);
    expect(isSellable(tierById("growth"), { founder: "price_f" })).toBe(false);
    expect(isSellable(tierById("agency"), ids)).toBe(false);
    expect(isSellable(tierById("starter"), ids)).toBe(true);
    expect(isSellable(tierById("founder"), ids)).toBe(true);
  });

  it("never sells a built tier without its price ID", () => {
    expect(isSellable(tierById("starter"), { founder: "price_f" })).toBe(false);
  });

  it("maps a Stripe price back to its tier, and an unknown price to none", () => {
    const ids = priceIdsFromEnv(all);
    expect(tierForPriceId("price_starter1", ids)?.plan).toBe("starter");
    expect(tierForPriceId("price_founder1", ids)?.plan).toBe("pro");
    expect(tierForPriceId("price_other", ids)).toBeNull();
    expect(tierForPriceId(null, ids)).toBeNull();
  });
});

describe("tierFeatures", () => {
  it("lists the every-3-days check only while the re-run is on", () => {
    const growth = tierById("growth");
    expect(tierFeatures(growth, { recheckOn: true })).toContain(RECHECK_FEATURE);
    expect(tierFeatures(growth, { recheckOn: false })).not.toContain(RECHECK_FEATURE);
    expect(tierFeatures(growth, { recheckOn: false })).toContain(
      "Your feed and your Get found history as CSV",
    );
  });
});
