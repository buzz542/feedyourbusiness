import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FULL_REFUND_HOURS } from "@/server/billing/constants";
import { CONSENT_WORDING } from "@/server/billing/consent";
import Terms from "./page";

/** The full-refund promise has one source, so the terms, pricing, paywall and checkout cannot drift. */
describe("terms page", () => {
  const html = renderToStaticMarkup(<Terms />)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

  it("states the full refund in the hours the billing constant and checkout consent use", () => {
    expect(CONSENT_WORDING).toContain(`within ${FULL_REFUND_HOURS} hours of your first payment`);
    expect(html).toContain(
      `If you ask within ${FULL_REFUND_HOURS} hours of your first payment, we refund that payment in full.`,
    );
  });
});

/** The terms name every plan on sale at its price, and nothing else (10 Dec 2026). */
describe("terms page, price per tier", () => {
  afterEach(() => vi.unstubAllEnvs());
  const text = () =>
    renderToStaticMarkup(<Terms />)
      .replace(/<[^>]+>/g, " ")
      .replace(/&#x27;/g, "'")
      .replace(/\s+/g, " ");

  it("names the Founder plan alone while it is the only one on sale", () => {
    vi.stubEnv("STRIPE_PRICE_ID", "price_f1");
    vi.stubEnv("STRIPE_PRICE_ID_STARTER", "");
    const t = text();
    expect(t).toContain("Founder, $69 a month");
    expect(t).not.toContain("$29");
    expect(t).not.toContain("One plan");
  });

  it("adds Starter at $29 once it is on sale, and never a coming-soon plan", () => {
    vi.stubEnv("STRIPE_PRICE_ID", "price_f1");
    vi.stubEnv("STRIPE_PRICE_ID_STARTER", "price_s1");
    vi.stubEnv("STRIPE_PRICE_ID_AGENCY", "price_a1");
    const t = text();
    expect(t).toContain("Starter, $29 a month; Founder, $69 a month");
    expect(t).not.toContain("$349");
    expect(t).toContain(
      "When the trial ends your card is charged your plan's monthly price, then the same price every month until you cancel.",
    );
  });

  it("points to the pricing page when no plan is on sale, never an empty list", () => {
    vi.stubEnv("STRIPE_PRICE_ID", "");
    vi.stubEnv("STRIPE_PRICE_ID_FOUNDER", "");
    vi.stubEnv("STRIPE_PRICE_ID_STARTER", "");
    const t = text();
    expect(t).not.toContain("Plans: .");
    expect(t).toContain("Plans and their prices are on our pricing page");
  });
});
