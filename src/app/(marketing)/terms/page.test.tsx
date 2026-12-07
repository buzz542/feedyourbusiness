import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FULL_REFUND_HOURS } from "@/server/billing/constants";
import { CONSENT_WORDING } from "@/server/billing/consent";
import { PRICE } from "../_components/price";
import Terms from "./page";

/** The full-refund promise has one source, so the terms, pricing, paywall and checkout cannot drift. */
describe("terms page", () => {
  const html = renderToStaticMarkup(<Terms />)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

  it("states the full refund in the hours the billing constant and checkout consent use", () => {
    expect(CONSENT_WORDING).toContain(`within ${FULL_REFUND_HOURS} hours of my first payment`);
    expect(html).toContain(
      `If you ask within ${FULL_REFUND_HOURS} hours of your first ${PRICE} payment, we refund that payment in full.`,
    );
  });
});
