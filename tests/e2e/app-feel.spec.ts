import { expect, test } from "./support/test";

/**
 * The app's feel in a real browser (docs/DESIGN-V2.md 5, P3), on the design preview's invented Reply
 * list (served by `next dev` only; localhost only). The palette opens on Ctrl+K and goes places;
 * the Reply keys never fire while typing; s moves focus to the next card; a change shows at once
 * and Undo puts it back; the Hacker News card has no suggested reply; nothing scrolls sideways
 * at 375 px.
 */
const PATH = "/design-preview/reply";
const card = (page: import("@playwright/test").Page, n: number) =>
  page.locator("[data-feed-card]").nth(n);

test("Ctrl+K opens the palette; typing filters, Enter goes, Escape returns focus", async ({
  page,
}) => {
  await page.goto(PATH);
  await page.locator("body").click();
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", { name: "Go to" });
  await expect(input).toBeFocused();
  await input.fill("sett");
  await expect(
    page.getByRole("listbox", { name: "Places" }).getByRole("option").first(),
  ).toHaveText(/Settings/);
  await page.keyboard.press("Escape");
  await expect(input).toBeHidden();

  await page.getByRole("button", { name: "Go to", exact: true }).first().click();
  await page.keyboard.type("short");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Go to", exact: true }).first()).toBeFocused();
});

test("the Reply keys do nothing inside a text field", async ({ page }) => {
  await page.goto(PATH);
  const draft = card(page, 0).locator("textarea").first();
  await draft.click();
  await page.keyboard.type("shj");
  await expect(card(page, 0).locator('[data-action="save"]')).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(draft).toHaveValue(/shj/);
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: "Go to" })).toBeHidden();
});

test("s saves at once, focus moves to the next card, and Undo restores", async ({ page }) => {
  await page.goto(PATH);
  await page.locator("body").click();
  await page.keyboard.press("j");
  await expect(card(page, 0)).toBeFocused();
  await page.keyboard.press("s");
  const save = card(page, 0).locator('[data-action="save"]').first();
  // Optimistic: pressed before the fake server answers (400 ms).
  await expect(save).toHaveAttribute("aria-pressed", "true", { timeout: 200 });
  await expect(card(page, 1)).toBeFocused();
  await card(page, 0).getByRole("button", { name: "Undo" }).click();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("the Hacker News card offers no suggested reply", async ({ page }) => {
  await page.goto(PATH);
  const hn = page.locator("[data-feed-card]", { hasText: "follow up for me" });
  await expect(hn).toContainText("Write this one yourself");
  await expect(hn.locator("textarea")).toHaveCount(0);
  await expect(hn.getByRole("button", { name: /Suggest a reply/i })).toHaveCount(0);
});

test.describe("at 375 px", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("nothing scrolls sideways and the toggles are 44 px tall", async ({ page }) => {
    await page.goto(PATH);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const box = (await card(page, 0).locator('[data-action="save"]').first().boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  });
});
