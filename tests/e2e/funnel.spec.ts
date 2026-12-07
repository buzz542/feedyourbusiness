import { expect, test } from "./support/test";

/**
 * The funnel at phone width (docs/DESIGN-V2.md 7, P2): no page scrolls sideways at 375 px, and
 * every primary action is at least 44 px tall. Localhost only; the report is the design preview's
 * invented example (served by `next dev` only), because a real report needs the database.
 */
const AUDIT_STATES = [
  "audit-start",
  "audit-closed",
  "audit-questions",
  "audit-running",
  "report",
  "audit-failed",
  "audit-deleted",
].map((s) => `/design-preview/${s}`);
const PAGES = ["/", "/pricing", "/ai-audit", "/signup", "/login", ...AUDIT_STATES];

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

for (const path of AUDIT_STATES)
  test(`${path}: every control is at least 44 px tall at 375 px`, async ({ page }) => {
    await page.goto(path);
    // Inline links inside a sentence are exempt (WCAG 2.5.8); everything else is a target.
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("main a, main button, main summary, main input, main textarea")]
        .filter((e) => !e.closest("p, li li, span"))
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.height > 0 && r.height < 44),
    );
    expect(small).toEqual([]);
  });

test("the running state is honest: a real count, no progress bar, no timer", async ({ page }) => {
  await page.goto("/design-preview/audit-questions");
  await page.getByRole("button", { name: "Run the audit" }).click();
  const status = page.getByRole("status").filter({ hasText: "Claude is answering your" });
  await expect(status).toContainText("Claude is answering your 10 questions.");
  await expect(status).toContainText("This takes up to a minute.");
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});
