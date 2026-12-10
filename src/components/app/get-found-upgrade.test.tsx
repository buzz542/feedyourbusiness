import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GetFoundUpgrade } from "./get-found-upgrade";

describe("Get found on the Starter plan", () => {
  it("says it is in the Founder plan, with the full price, and links to change plan", () => {
    const html = renderToStaticMarkup(<GetFoundUpgrade />);
    expect(html).toContain("Get found is in the Founder plan");
    expect(html).toContain("$69 a month, tax included where it applies");
    expect(html).toContain("Email us to change plan");
    expect(html).toContain('href="mailto:');
  });
});
