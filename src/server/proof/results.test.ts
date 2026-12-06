import { describe, expect, it } from "vitest";
import { formatMinor, parseAmount } from "./money";
import { buildResults } from "./results";

describe("revenue amounts", () => {
  it.each([
    ["49", 4900],
    ["49.5", 4950],
    ["49.50", 4950],
    ["1,200.00", 120000],
    ["0", 0],
    ["  12 ", 1200],
    ["£49", 4900],
    ["$1,000", 100000],
  ])("reads %s as %d minor units", (text, minor) => expect(parseAmount(text)).toBe(minor));

  it.each(["", "abc", "-5", "1.234", "1e3", "12.", "20000001", "49,5", "1 000"])(
    "refuses %s",
    (text) => expect(parseAmount(text)).toBeNull(),
  );

  it("formats minor units in the currency", () => {
    expect(formatMinor(4950, "GBP")).toBe("£49.50");
    expect(formatMinor(120000, "USD")).toBe("$1,200.00");
    expect(formatMinor(0, "EUR")).toBe("€0.00");
  });
});

const NOW = new Date("2026-12-06T12:00:00Z");
const link = (id: string, over = {}) => ({
  id,
  code: `${id}`.padEnd(10, "0"),
  label: null as string | null,
  platform: "reddit" as string | null,
  destination: "https://ledgerly.com/pricing",
  createdAt: new Date("2026-12-01T00:00:00Z"),
  clicks: 0,
  recentClicks: 0,
  ...over,
});
const customer = (id: string, over = {}) => ({
  id,
  productPostId: null as string | null,
  linkId: null as string | null,
  revenueMinor: null as number | null,
  currency: null as string | null,
  createdAt: new Date("2026-12-05T00:00:00Z"),
  ...over,
});

describe("the results", () => {
  const results = buildResults({
    now: NOW,
    replies: {
      reddit: { total: 9, recent: 4 },
      x: { total: 2, recent: 1 },
      bluesky: { total: 0, recent: 0 },
    },
    links: [
      link("a", { clicks: 30, recentClicks: 12 }),
      link("b", { clicks: 5, recentClicks: 0, platform: null, label: "Docs" }),
    ],
    customers: [
      customer("1", { linkId: "a", revenueMinor: 4900, currency: "GBP" }),
      customer("2", { linkId: "a", revenueMinor: 5100, currency: "GBP" }),
      customer("3", { revenueMinor: 2000, currency: "USD" }),
      customer("4"),
    ],
  });

  it("adds up replies posted, clicks and customers", () => {
    expect(results.replies).toEqual({
      total: 11,
      recent: 5,
      byPlatform: { reddit: 9, x: 2, bluesky: 0 },
    });
    expect(results.clicks).toEqual({ total: 35, recent: 12 });
    expect(results.customers.count).toBe(4);
  });

  it("keeps revenue in each currency, never converted, and counts marks with none", () => {
    expect(results.customers.revenue).toEqual([
      { currency: "GBP", minor: 10000 },
      { currency: "USD", minor: 2000 },
    ]);
    expect(results.customers.withRevenue).toBe(3);
  });

  it("gives each link its own clicks, customers and revenue", () => {
    const a = results.links.find((l) => l.id === "a")!;
    expect(a).toMatchObject({
      clicks: 30,
      recentClicks: 12,
      customers: 2,
      revenue: [{ currency: "GBP", minor: 10000 }],
    });
    expect(results.links.find((l) => l.id === "b")).toMatchObject({
      customers: 0,
      revenue: [],
      name: "Docs",
    });
  });

  it("names an unlabeled link by its page", () => {
    expect(results.links.find((l) => l.id === "a")!.name).toBe("/pricing");
  });

  it("orders links by clicks", () => {
    expect(results.links.map((l) => l.id)).toEqual(["a", "b"]);
  });

  it("is empty and honest with nothing yet", () => {
    const empty = buildResults({ now: NOW, replies: {}, links: [], customers: [] });
    expect(empty.replies.total).toBe(0);
    expect(empty.customers.revenue).toEqual([]);
    expect(empty.links).toEqual([]);
  });
});
