import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Search (the founder, 28 Nov 2026): the site is closed to search engines until the launch switch
 * is on, so the sitemap lists nothing while it is closed, and lists the public pages once it is open.
 * Nothing here turns the switch on.
 */
const PUBLIC = [
  "/",
  "/pricing",
  "/sources",
  "/terms",
  "/acceptable-use",
  "/privacy",
  "/cookies",
  "/remove-my-post",
];

describe("sitemap", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("lists nothing while the site is closed", async () => {
    vi.stubEnv("LAUNCH_OPEN", "");
    const { default: sitemap } = await import("./sitemap");
    expect(sitemap()).toEqual([]);
  });

  it("lists the public pages, on the site's own address, once it is open", async () => {
    vi.stubEnv("LAUNCH_OPEN", "true");
    const { default: sitemap } = await import("./sitemap");
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.sort()).toEqual(PUBLIC.map((p) => `https://feedyourbusiness.app${p}`).sort());
    // Nothing in the app, the admin pages or the API is listed.
    expect(urls.some((u) => /\/(app|admin|api)/.test(u))).toBe(false);
  });
});

describe("search description and name", () => {
  it("describes what the product does in plain words, with no numbers or promises", async () => {
    const { siteMetadata } = await import("@/lib/seo");
    const metadata = siteMetadata;
    const description = String(metadata.description);
    expect(description).toContain("public conversations");
    expect(description).toContain("in your own words");
    expect(description).not.toMatch(/\d/);
    expect(metadata.metadataBase?.toString()).toBe("https://feedyourbusiness.app/");
    expect(metadata.openGraph).toMatchObject({ siteName: "FeedYourBusiness" });
  });
});

describe("each public page names its own address on feedyourbusiness.app", () => {
  // The site also answers at vercel.app addresses: the canonical tag tells search engines which
  // address is the real one, so they never count the same page twice.
  it.each([
    ["/", () => import("./(home)/page")],
    ["/pricing", () => import("./(marketing)/pricing/page")],
    ["/sources", () => import("./(marketing)/sources/page")],
    ["/terms", () => import("./(marketing)/terms/page")],
    ["/privacy", () => import("./(marketing)/privacy/page")],
    ["/cookies", () => import("./(marketing)/cookies/page")],
    ["/acceptable-use", () => import("./(marketing)/acceptable-use/page")],
    ["/remove-my-post", () => import("./(marketing)/remove-my-post/page")],
  ] as const)("%s has a canonical address and a description", async (path, load) => {
    const { metadata } = await load();
    expect(metadata.alternates?.canonical).toBe(path);
    expect(String(metadata.description ?? "").length).toBeGreaterThan(40);
  });
});

describe("structured data on the homepage", () => {
  it("describes FeedYourBusiness as a web app with its real price, and nothing invented", async () => {
    const { SOFTWARE_APPLICATION } = await import("@/lib/seo");
    expect(SOFTWARE_APPLICATION).toMatchObject({
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "FeedYourBusiness",
      url: "https://feedyourbusiness.app",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      offers: { "@type": "Offer", price: "29", priceCurrency: "GBP" },
    });
    // No ratings, reviews or user counts: we have none to show.
    const json = JSON.stringify(SOFTWARE_APPLICATION);
    expect(json).not.toMatch(/aggregateRating|review|ratingValue|userInteractionCount/i);
  });
});

describe("site name for search engines", () => {
  it("tells search engines the site is FeedYourBusiness, also written as two words, and who runs it", async () => {
    const { SITE_NAME_SCHEMA } = await import("@/lib/seo");
    const [site, org] = SITE_NAME_SCHEMA;
    expect(site).toMatchObject({
      "@type": "WebSite",
      name: "FeedYourBusiness",
      alternateName: ["Feed Your Business", "feedyourbusiness.app"],
      url: "https://feedyourbusiness.app",
    });
    expect(org).toMatchObject({
      "@type": "Organization",
      name: "FeedYourBusiness",
      url: "https://feedyourbusiness.app",
      logo: "https://feedyourbusiness.app/icon.png",
    });
    expect(JSON.stringify(SITE_NAME_SCHEMA)).not.toMatch(/aggregateRating|review|sameAs|address/i);
  });
});
