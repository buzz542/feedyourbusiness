import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/** The site navigation (the founder's brief, 27 Nov 2026; compliance review of the homepage). */
describe("the site navigation", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sends Start free trial to pricing, where the full terms sit beside the action", async () => {
    vi.stubEnv("LAUNCH_OPEN", "true");
    const { default: Layout } = await import("./layout");
    const html = renderToStaticMarkup(<Layout>{null}</Layout>);
    const nav = /<nav aria-label="Site"[\s\S]*?<\/nav>/.exec(html)![0];
    expect(nav).toMatch(/<a[^>]*href="\/pricing"[^>]*>Start free trial<\/a>/);
    expect(nav).not.toContain('href="/login?next=%2Fapp"');
  });

  it("keeps the trial button off phone widths, so it can never be clipped (375px and 390px)", async () => {
    vi.stubEnv("LAUNCH_OPEN", "true");
    const { default: Layout } = await import("./layout");
    const nav = /<nav aria-label="Site"[\s\S]*?<\/nav>/.exec(
      renderToStaticMarkup(<Layout>{null}</Layout>),
    )![0];
    const cls = /<a class="([^"]*)"[^>]*>Start free trial<\/a>/.exec(nav)![1]!;
    expect(cls.split(" ")).toEqual(expect.arrayContaining(["hidden", "md:inline-flex"]));
  });

  it("leads with the icon and name as one link home, with no second copy of the name", async () => {
    const { default: Layout } = await import("./layout");
    const nav = /<nav aria-label="Site"[\s\S]*?<\/nav>/.exec(
      renderToStaticMarkup(<Layout>{null}</Layout>),
    )![0];
    const home = /<a[^>]*aria-label="FeedYourBusiness, home"[^>]*>([\s\S]*?)<\/a>/.exec(nav)![1]!;
    expect(home).toContain("<svg");
    expect(home).toContain(">FeedYourBusiness</span>");
    expect(nav.indexOf("FeedYourBusiness</span>")).toBeLessThan(nav.indexOf("How it works"));
    expect(nav.replace(home, "")).not.toContain(">FeedYourBusiness<");
  });

  it("links the free AI audit only while it is open", async () => {
    const { default: Layout } = await import("./layout");
    const nav = () =>
      /<nav aria-label="Site"[\s\S]*?<\/nav>/.exec(
        renderToStaticMarkup(<Layout>{null}</Layout>),
      )![0];
    expect(nav()).not.toContain('href="/ai-audit"');
    vi.stubEnv("AI_AUDIT_ENABLED", "1");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    expect(nav()).toMatch(/<a[^>]*href="\/ai-audit"[^>]*>Free AI audit<\/a>/);
  });

  it("shows no trial button while sign-up is closed", async () => {
    vi.stubEnv("LAUNCH_OPEN", "");
    const { default: Layout } = await import("./layout");
    expect(renderToStaticMarkup(<Layout>{null}</Layout>)).not.toContain("Start free trial");
  });

  it("keeps a page's own width: its content sits in one readable column", async () => {
    const { default: Layout } = await import("./layout");
    const html = renderToStaticMarkup(
      <Layout>
        <form className="max-w-sm">x</form>
      </Layout>,
    );
    expect(html).toMatch(/<div class="[^"]*max-w-3xl[^"]*"><form class="max-w-sm">/);
    expect(html).not.toContain("not([data-wide])");
  });
});

describe("the skip link", () => {
  it("sits above the sticky navigation when it has focus", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("src/app/layout.tsx", "utf8")).toMatch(/Skip to content/);
    expect(readFileSync("src/app/layout.tsx", "utf8")).toContain("focus:z-50");
  });
});
