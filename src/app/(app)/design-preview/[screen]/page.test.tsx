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

  it("shows an invented report with its one Fix this button under next dev, labeled as an example", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const html = await render("report");
    expect(html).toContain("Example, invented");
    expect(html).toContain("data-audit-fix");
    expect(html).not.toContain("data-audit-signup");
    expect(html).not.toMatch(/xero|quickbooks|freshbooks/i);
  });

  it.each([
    "audit-start",
    "audit-closed",
    "audit-questions",
    "audit-running",
    "report",
    "audit-failed",
    "audit-deleted",
  ])(
    "shows the audit state %s, invented and labeled, with only .example links out",
    async (screen) => {
      vi.stubEnv("NODE_ENV", "development");
      const html = await render(screen);
      expect(html).toContain("Example, invented");
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).not.toMatch(/https?:\/\/(?![\w.-]+\.example\b)[\w.-]+\.[a-z]+\//);
      expect(html).not.toMatch(/xero|quickbooks|freshbooks/i);
    },
  );

  it("shows the questions form only where the audit is open, and no form while closed", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await render("audit-start")).toContain("<form");
    expect(await render("audit-questions")).toContain("<textarea");
    expect(await render("audit-closed")).not.toContain("<form");
  });

  it("shows an invented Reply list with no handles, and no suggested reply on Hacker News", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const html = await render("reply");
    expect(html).toContain("Example, invented");
    expect(html.match(/data-feed-card/g)).toHaveLength(3);
    // The cards carry no handle (the footer's contact address is ours).
    const cards = html.slice(html.indexOf("data-feed-card"), html.indexOf("Search it yourself"));
    expect(cards).not.toMatch(/@\w/);
    expect(html).toContain("Write this one yourself");
    expect(html.match(/<textarea/g)).toHaveLength(1);
    expect(html).not.toMatch(/https?:\/\/(?![\w.-]+\.example\b)[\w.-]+\.[a-z]+\//);
  });

  it("is not found for a screen it does not know", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await expect(render("nope")).rejects.toThrow();
  });
});
