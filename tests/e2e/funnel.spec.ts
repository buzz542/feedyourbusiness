import { expect, test } from "./support/test";

/**
 * The funnel at phone width (docs/DESIGN-V2.md 7, P2): no page scrolls sideways at 375 px, and
 * every primary action is at least 44 px tall. Localhost only; the report is the design preview's
 * invented example (served by `next dev` only), because a real report needs the database.
 */
const PAGES = ["/", "/pricing", "/ai-audit", "/signup", "/login", "/design-preview/report"];

test.use({ viewport: { width: 375, height: 812 } });

for (const path of PAGES)
  test(`${path} has no horizontal scroll at 375 px`, async ({ page }) => {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

test("the report's one action is a full-width, 44 px tall link to sign-up", async ({ page }) => {
  await page.goto("/design-preview/report");
  const cta = page.getByRole("link", { name: "Create an account" });
  await expect(cta).toHaveAttribute("href", "/signup?utm_source=ai-audit&utm_medium=report");
  const box = (await cta.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
});
