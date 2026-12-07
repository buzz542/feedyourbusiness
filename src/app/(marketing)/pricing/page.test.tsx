import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ADVERTISED_PRICE,
  FULL_REFUND_HOURS,
  REMINDER_HOURS_BEFORE_CHARGE,
  TRIAL_DAYS,
} from "@/server/billing/constants";
import { formatMoney } from "@/server/billing/terms";
import { sources } from "@/sources/registry";
import { unclaimedBlocks } from "../../../../compliance/lib/claims-blocks";
import PricingPage, { metadata } from "./page";

/** Public pricing (docs/PLAN.md 2.4, 9.6, M8). The copy gate checks every number has a claims row. */

const html = renderToStaticMarkup(<PricingPage />)
  .replace(/<[^>]+>/g, "")
  .replace(/\s+/g, " ");
const claims = readFileSync(
  path.resolve(import.meta.dirname, "../../../../docs/claims.md"),
  "utf8",
);

describe("pricing page", () => {
  it("shows the full price with tax, the trial, the card, the reminder and two-click cancel", () => {
    expect(html).toContain("$69 a month, tax included where it applies.");
    expect(html).toContain("A card is required to start it, and nothing is charged today.");
    expect(html).not.toContain("£1");
    expect(html).toContain("at least 48 hours before the first $69 charge");
    expect(html).toContain("Cancel online in Settings in two clicks.");
  });

  it("offers two ways in, the free trial first and unmissable, or straight into the plan (2 Dec 2026)", () => {
    expect(html).toContain("Recommended");
    expect(html).toContain("Free 3-day trial");
    expect(html).toContain("$0 today");
    expect(html).toContain("Start the plan now");
    expect(html).toContain("$69 today");
    expect(html).toContain("$69 is charged today, then $69 every month until you cancel.");
    expect(html).toContain("No trial: your first month starts today.");
    // Both ways in start at sign-in; the choice is confirmed on the billing page.
    expect(
      renderToStaticMarkup(<PricingPage />).match(/href="\/login\?next=%2Fapp"/g)?.length,
    ).toBeGreaterThanOrEqual(2);
    expect(html).toContain("Start your free 3-day trial");
  });

  it("states the numbers the billing code uses", () => {
    const whole = formatMoney(ADVERTISED_PRICE.unitAmount, ADVERTISED_PRICE.currency).replace(
      /\.00$/,
      "",
    );
    expect(whole).toBe("$69");
    expect(html).toContain(`${whole} a ${ADVERTISED_PRICE.interval}`);
    expect(html).toContain(`free ${TRIAL_DAYS}-day trial`);
    expect(html).toContain(`${REMINDER_HOURS_BEFORE_CHARGE} hours`);
  });

  it("has a claims row with the exact wording of every list item and paragraph", () => {
    const { blocks, missing } = unclaimedBlocks(renderToStaticMarkup(<PricingPage />));
    expect(blocks.length).toBeGreaterThanOrEqual(10);
    expect(missing).toEqual([]);
    expect(claims).toContain(metadata.description as string);
  });

  it("names exactly the link sources in the registry as searches", () => {
    const names = sources.filter((s) => s.mode === "link").map((s) => s.displayName);
    const sentence = /One-tap searches on (.+), opened in your browser\./.exec(html)?.[1] ?? "";
    expect(sentence.split(/, | and /).sort()).toEqual([...new Set(names)].sort());
  });

  it("states the full refund from the billing constants, beside the price (docs/DESIGN-V2.md 4.1)", () => {
    expect(html).toContain(
      `If you ask within ${FULL_REFUND_HOURS} hours of your first $69 payment, we refund that payment in full.`,
    );
  });

  it("answers cancellation and tax in a short list of questions you can open", () => {
    const raw = renderToStaticMarkup(<PricingPage />);
    expect(raw.match(/<details/g)?.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain("How do I cancel?");
    expect(html).toContain("Is tax included in the price?");
    expect(html).toContain("Can I get a refund?");
  });
});
