import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FULL_REFUND_HOURS,
  REMINDER_HOURS_BEFORE_CHARGE,
  TRIAL_DAYS,
} from "@/server/billing/constants";
import { dollars, TIERS } from "@/server/billing/tiers";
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
  afterEach(() => vi.unstubAllEnvs());

  it("shows every tier with its full price, tax included, and the trial terms", () => {
    expect(html).toContain("Prices in US dollars, tax included where it applies.");
    for (const [name, price] of [
      ["Starter", "$29"],
      ["Founder", "$69"],
      ["Growth", "$149"],
    ]) {
      expect(html).toContain(`${name}`);
      expect(html).toContain(`${price} a month`);
    }
    expect(html).toContain("A card is required to start it, and nothing is charged today.");
    expect(html).toContain("We email you at least 48 hours before the first charge.");
    expect(html).toContain("Cancel online in Settings in two clicks.");
  });

  it("sells a tier only when it is built and priced; the rest say Coming soon, with no checkout", () => {
    vi.stubEnv("STRIPE_PRICE_ID", "price_f1");
    vi.stubEnv("STRIPE_PRICE_ID_STARTER", "");
    vi.stubEnv("STRIPE_PRICE_ID_GROWTH", "price_g1");
    const raw = renderToStaticMarkup(<PricingPage />);
    expect(raw).toContain(`href="/login?next=${encodeURIComponent("/app/billing?tier=founder")}"`);
    expect(raw).not.toContain("tier%3Dstarter");
    // Growth is built (11 Dec 2026), so its price ID puts it on sale; Agency never is.
    expect(raw).toContain("tier%3Dgrowth");
    expect(raw).not.toContain("tier%3Dagency");
    // Only Starter, still unpriced here, says Coming soon; Agency is not listed at all.
    expect(raw.match(/Coming soon/g)?.length).toBe(1);
    expect(raw).not.toContain("Agency");
    expect(raw).not.toContain("$349");
    expect(raw).toContain("Email me when it is ready");
  });

  it("lists Growth's every-3-days check only while the re-run is on", () => {
    vi.stubEnv("AUDIT_RECHECK_ENABLED", "0");
    expect(renderToStaticMarkup(<PricingPage />)).not.toContain("checked every 3 days");
    vi.stubEnv("AUDIT_RECHECK_ENABLED", "1");
    expect(renderToStaticMarkup(<PricingPage />)).toContain("checked every 3 days");
  });

  it("sells Starter once its price is set", () => {
    vi.stubEnv("STRIPE_PRICE_ID", "price_f1");
    vi.stubEnv("STRIPE_PRICE_ID_STARTER", "price_s1");
    const raw = renderToStaticMarkup(<PricingPage />);
    expect(raw).toContain(encodeURIComponent("/app/billing?tier=starter"));
    expect(raw).not.toContain("Agency");
  });

  it("gives Starter a Start now button, not a trial, and says so (the founder, 12 Dec 2026)", () => {
    vi.stubEnv("STRIPE_PRICE_ID", "price_f1");
    vi.stubEnv("STRIPE_PRICE_ID_STARTER", "price_s1");
    vi.stubEnv("STRIPE_PRICE_ID_GROWTH", "price_g1");
    const text = renderToStaticMarkup(<PricingPage />).replace(/<[^>]+>/g, "|");
    expect(text.match(/\|Start now\|/g)?.length).toBe(2);
    expect(text.match(/Start your free 3-day trial/g)?.length).toBe(1);
    expect(text).toContain("Starter and Growth start today, with no trial.");
    expect(text).not.toContain("Every plan starts with a free");
  });

  it("never lists suggested replies under In every plan: Starter has none", () => {
    const section = html.slice(html.indexOf("In every plan"), html.indexOf("Questions"));
    expect(section.length).toBeGreaterThan(50);
    expect(section).not.toMatch(/suggest/i);
  });

  it("states the numbers the billing code uses", () => {
    for (const tier of TIERS.filter((t) => t.built))
      expect(html).toContain(`${dollars(tier.unitAmount)} a month`);
    expect(html).not.toContain("$349");
    expect(html).toContain(`free ${TRIAL_DAYS}-day trial`);
    expect(html).toContain(`${REMINDER_HOURS_BEFORE_CHARGE} hours`);
  });

  it("has a claims row with the exact wording of every list item and paragraph", () => {
    vi.stubEnv("STRIPE_PRICE_ID", "price_f1");
    vi.stubEnv("STRIPE_PRICE_ID_STARTER", "price_s1");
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

  it("states the full refund from the billing constants", () => {
    expect(html).toContain(
      `If you ask within ${FULL_REFUND_HOURS} hours of your first payment, we refund that payment in full.`,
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
