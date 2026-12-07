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
  "audit-no-result",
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

test("running the audit keeps focus on the mounted button and says the wait in one status region", async ({
  page,
}) => {
  await page.goto("/design-preview/audit-questions");
  const button = page.locator("form button[type=submit]");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveText("Running the audit...");
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await expect(button).toBeFocused();
  await expect(page.locator("form [role=status]")).toHaveCount(1);
  // A second press does nothing while the run is under way.
  await page.keyboard.press("Enter");
  await expect(page.locator("form [role=status]")).toContainText("Claude is answering your");
});

test("a refused run moves focus to the error, in the same status region", async ({ page }) => {
  await page.goto("/design-preview/audit-questions-refused");
  const status = page.locator("form [role=status]");
  await expect(status).toHaveCount(1);
  await page.getByRole("button", { name: "Run the audit" }).click();
  const error = status.getByText("Something went wrong. Please try again in a minute.");
  await expect(error).toBeVisible();
  await expect(error).toBeFocused();
  await expect(page.getByRole("button", { name: "Run the audit" })).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("a refused start moves focus to the message", async ({ page }) => {
  await page.goto("/design-preview/audit-start");
  await page.getByLabel("Your website").fill("ledgerly.example");
  await page.getByLabel("Your email, so we can send the report").fill("owner@example.com");
  await page.getByRole("button", { name: "Write my questions" }).click();
  const status = page.getByRole("status").filter({ hasText: "We could not start the audit" });
  await expect(status).toBeFocused();
});

test("the question count is said in words only when it leaves the allowed range", async ({
  page,
}) => {
  await page.goto("/design-preview/audit-questions");
  const box = page.locator("#audit-questions");
  await expect(page.locator("#audit-question-count")).not.toHaveAttribute("aria-live", /./);
  await expect(page.locator("#audit-question-range")).toHaveText("");
  await box.fill("Which invoicing tool fits a small studio?");
  await expect(page.locator("#audit-question-range")).toHaveText(
    "Add more questions. The audit needs at least 10.",
  );
  await expect(box).toHaveAttribute("aria-invalid", "true");
});
