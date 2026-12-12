import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CONSENT_WORDING } from "@/server/billing/consent";
import { TEST_PRICE } from "@/server/billing/fakes";
import { BillingOffer } from "./billing-offer";
import { formatChargeTime } from "./charge-date";

/** /app/billing before checkout (docs/PLAN.md 10.1). */

const NOW = new Date("2026-11-02T12:00:00Z");
const start = async () => ({ error: "test" });

describe("BillingOffer", () => {
  it("shows the full price with tax, renewal, first charge, reminder, how to cancel and consent", () => {
    const html = renderToStaticMarkup(
      <BillingOffer price={TEST_PRICE} now={NOW} startCheckout={start} />,
    );
    expect(html).toContain("$69.00 a month<span");
    expect(html).toContain(", tax included where it applies");
    expect(html).toContain("November 5, 2026 at 12:00 PM UTC");
    expect(html).toContain("at least 48 hours before the first $69.00 charge");
    expect(html).toContain("Cancel any time in Settings, in two clicks.");
    // No tick box (the founder, 12 Dec 2026): the wording sits above the buttons.
    expect(html).not.toContain('type="checkbox"');
    expect(html).toContain(CONSENT_WORDING);
    expect(html).toContain("then every month until you cancel");
  });

  it("offers two clear ways in: a free 3-day trial first (recommended), or straight into the plan", () => {
    // The founder, 2 Dec 2026: a choice, with the trial unmissable.
    const html = renderToStaticMarkup(
      <BillingOffer price={TEST_PRICE} now={NOW} startCheckout={start} />,
    );
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("Free 3-day trial");
    expect(text).toContain("Recommended");
    expect(text).toContain("$0 today");
    expect(text).toContain("Your 3-day trial is free. When it ends, your card is charged $69.00");
    expect(text).toContain("Start the plan now");
    expect(text).toContain("$69.00 is charged today, then every month until you cancel");
    expect(html).toContain("Start my free 3-day trial");
    expect(html).toContain("Start the plan now, $69.00 today");
    // One consent line covers both: pressing a button is the consent.
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain('disabled=""');
  });

  it("puts each option's own button inside it, outlines the chosen one, and states the refund rule (3 Dec 2026)", () => {
    const html = renderToStaticMarkup(
      <BillingOffer price={TEST_PRICE} now={NOW} startCheckout={start} />,
    );
    const card = (id: string) => {
      const from = html.indexOf(`data-option="${id}"`);
      return html.slice(from, html.indexOf("</section>", from));
    };
    expect(card("trial")).toContain("Start my free 3-day trial");
    expect(card("now")).toContain("Start the plan now, $69.00 today");
    // The trial is chosen to begin with, and only the chosen card has the strong outline.
    expect(card("trial")).toContain('data-selected="true"');
    expect(card("now")).toContain('data-selected="false"');
    const outline = (id: string) => /^[^>]*class="([^"]*)"/.exec(card(id))?.[1] ?? "";
    expect(outline("trial")).toContain("border-ink");
    expect(outline("now")).not.toContain("border-ink");
    // Honest about the law: a full refund within 24 hours, then the 14-day right, less days used.
    expect(CONSENT_WORDING).toContain(
      "full refund if you ask within 24 hours of your first payment",
    );
    expect(CONSENT_WORDING).toContain("within 14 days of your first payment");
    expect(CONSENT_WORDING).not.toMatch(/no refund|not eligible|ineligible/i);
  });

  it("names the zone of the charge time, and the browser shows the visitor's own (a US evening)", () => {
    // 9pm in New York on November 2 is 02:00 UTC on November 3.
    const evening = new Date("2026-11-03T02:00:00Z");
    const html = renderToStaticMarkup(
      <BillingOffer price={TEST_PRICE} now={evening} startCheckout={start} />,
    );
    expect(html).toContain("November 6, 2026 at 2:00 AM UTC");
    expect(formatChargeTime("2026-11-06T02:00:00.000Z", "America/New_York")).toBe(
      "November 5, 2026 at 9:00 PM EST",
    );
  });

  it("offers no checkout for a price that is not tax-inclusive, or no price", () => {
    for (const price of [
      { ...TEST_PRICE, taxBehavior: "exclusive" as const },
      { ...TEST_PRICE, unitAmount: 2500 },
      null,
    ]) {
      const html = renderToStaticMarkup(
        <BillingOffer price={price} now={NOW} startCheckout={start} />,
      );
      expect(html).toContain("Billing is not set up yet");
      expect(html).not.toContain('type="checkbox"');
    }
  });
});

describe("BillingOffer for a tier (10 Dec 2026)", () => {
  it("names the Starter tier and charges its $29 price", () => {
    const html = renderToStaticMarkup(
      <BillingOffer
        price={{ ...TEST_PRICE, unitAmount: 2900 }}
        tier="starter"
        now={NOW}
        startCheckout={start}
      />,
    );
    expect(html).toContain("Starter");
    expect(html).toContain("$29.00 a month<span");
    expect(html).not.toContain("$69.00");
  });

  it("offers Starter only the start now card: it has no trial (the founder, 12 Dec 2026)", () => {
    const html = renderToStaticMarkup(
      <BillingOffer
        price={{ ...TEST_PRICE, unitAmount: 2900 }}
        tier="starter"
        now={NOW}
        startCheckout={start}
      />,
    );
    expect(html).toContain('data-option="now"');
    expect(html).not.toContain('data-option="trial"');
    expect(html).not.toContain("trial</");
    expect(html).toContain("Start the plan now, $29.00 today");
  });

  it("refuses a price that is not the tier's advertised one", () => {
    const html = renderToStaticMarkup(
      <BillingOffer price={TEST_PRICE} tier="starter" now={NOW} startCheckout={start} />,
    );
    expect(html).toContain("Billing is not set up yet");
  });
});
