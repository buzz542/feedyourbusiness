import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CurrencyPicker } from "./currency-picker";

describe("the currency picker", () => {
  const html = renderToStaticMarkup(<CurrencyPicker />);
  it("is a labelled select that starts on pounds before the browser has a say", () => {
    expect(html).toContain('aria-label="Currency"');
    expect(html).toMatch(/<option value="GBP" selected="">/);
  });
  it("offers pounds and the other currencies", () => {
    expect(html).toContain('value="USD"');
    expect(html).toContain('value="EUR"');
  });
});
