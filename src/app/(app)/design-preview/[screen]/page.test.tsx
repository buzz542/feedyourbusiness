import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import Page, { metadata } from "./page";

/**
 * The design preview (docs/DESIGN-V2.md 7): invented example screens for the screenshots, served
 * only by `next dev`. Every other build answers 404, so nothing here reaches a deployment.
 */
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => vi.unstubAllEnvs());

const render = async (screen: string) =>
  renderToStaticMarkup(await Page({ params: Promise.resolve({ screen }) }));

describe("the design preview", () => {
  it.each(["production", "test"])("is not found when NODE_ENV is %s", async (env) => {
    vi.stubEnv("NODE_ENV", env);
    await expect(render("report")).rejects.toThrow();
  });

  it("is never indexed", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("shows an invented report with the paywall card under next dev, labeled as an example", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const html = await render("report");
    expect(html).toContain("Example, invented");
    expect(html).toContain("data-audit-signup");
    expect(html).not.toMatch(/xero|quickbooks|freshbooks/i);
  });

  it("is not found for a screen it does not know", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await expect(render("nope")).rejects.toThrow();
  });
});
