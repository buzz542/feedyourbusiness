import { describe, expect, it } from "vitest";
import { conversationsWaiting, waitingTerms } from "./leads";
import type { AuditReport } from "./rules";

const NOW = new Date("2026-12-10T12:00:00Z");
const report = (brands: AuditReport["brands"]): AuditReport => ({
  engine: "e",
  runDate: "2026-12-10",
  note: "n",
  brand: "Ledgerly",
  questionCount: 10,
  answered: 10,
  brandNamedIn: 1,
  brands,
  perQuestion: [],
  sources: [],
});

describe("conversationsWaiting", () => {
  const brands = [
    { name: "Wave", answers: 2, isYou: false },
    { name: "Ledgerly", answers: 1, isYou: true },
    { name: "Xero", answers: 7, isYou: false },
    { name: "FreshBooks", answers: 4, isYou: false },
    { name: "QuickBooks", answers: 3, isYou: false },
    { name: "Zo", answers: 9, isYou: false },
  ];

  it("searches the 3 brands named most, never the visitor's own or a 2-letter name", () => {
    expect(waitingTerms(report(brands))).toEqual(["Xero", "FreshBooks", "QuickBooks"]);
  });

  it("counts over the last 30 days and labels the platform", async () => {
    let asked: { terms: string[]; since: Date } | null = null;
    const out = await conversationsWaiting(
      report(brands),
      async (terms, since) => {
        asked = { terms, since };
        return { count: 42, terms };
      },
      NOW,
    );
    expect(out).toEqual({
      count: 42,
      platform: "Hacker News",
      terms: ["Xero", "FreshBooks", "QuickBooks"],
    });
    expect(asked!.since.toISOString()).toBe("2026-11-10T12:00:00.000Z");
  });

  it("names only the brands the search answered for", async () => {
    const out = await conversationsWaiting(
      report(brands),
      async () => ({ count: 5, terms: ["Xero"] }),
      NOW,
    );
    expect(out?.terms).toEqual(["Xero"]);
  });

  it("is null with no rival named, or when the search fails", async () => {
    const never = async () => ({ count: 1, terms: ["x"] });
    expect(
      await conversationsWaiting(
        report([{ name: "Ledgerly", answers: 1, isYou: true }]),
        never,
        NOW,
      ),
    ).toBeNull();
    expect(await conversationsWaiting(report(brands), async () => null, NOW)).toBeNull();
    expect(
      await conversationsWaiting(
        report(brands),
        async () => {
          throw new Error("down");
        },
        NOW,
      ),
    ).toBeNull();
  });
});
