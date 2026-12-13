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
  "/ai-audit",
  "/guides/check-if-chatgpt-recommends-you",
  "/guides/find-people-asking-for-your-product",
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
    [
      "/guides/check-if-chatgpt-recommends-you",
      () => import("./(marketing)/guides/check-if-chatgpt-recommends-you/page"),
    ],
    [
      "/guides/find-people-asking-for-your-product",
      () => import("./(marketing)/guides/find-people-asking-for-your-product/page"),
    ],
  ] as const)("%s has a canonical address and a description", async (path, load) => {
    const { metadata } = await load();
    expect(metadata.alternates?.canonical).toBe(path);
    expect(String(metadata.description ?? "").length).toBeGreaterThan(40);
  });
});

describe("structured data on the homepage", () => {
  it("describes FeedYourBusiness as a web app with its real price, and nothing invented", async () => {
    const { softwareApplication } = await import("@/lib/seo");
    const app = softwareApplication([
      { name: "Starter", price: 29 },
      { name: "Founder", price: 69 },
    ]);
    expect(app).toMatchObject({
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "FeedYourBusiness",
      url: "https://feedyourbusiness.app",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      offers: [
        { "@type": "Offer", name: "Starter", price: "29", priceCurrency: "USD" },
        { "@type": "Offer", name: "Founder", price: "69", priceCurrency: "USD" },
      ],
    });
    // No ratings, reviews or user counts: we have none to show.
    const json = JSON.stringify(app);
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

describe("FAQ and article structured data", () => {
  it("turns the visible questions into FAQPage data, and nothing else", async () => {
    const { faqSchema } = await import("@/lib/seo");
    const data = faqSchema([
      ["What does it do?", "It finds conversations."],
      ["Does it post?", "No."],
    ]);
    expect(data).toEqual({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "What does it do?",
          acceptedAnswer: { "@type": "Answer", text: "It finds conversations." },
        },
        {
          "@type": "Question",
          name: "Does it post?",
          acceptedAnswer: { "@type": "Answer", text: "No." },
        },
      ],
    });
  });

  it("describes a guide as an Article by the site, with its address and dates", async () => {
    const { articleSchema } = await import("@/lib/seo");
    const data = articleSchema({
      headline: "How to check it",
      description: "Steps.",
      path: "/guides/check",
      published: "2026-12-13",
      modified: "2026-12-13",
    });
    expect(data).toMatchObject({
      "@type": "Article",
      headline: "How to check it",
      mainEntityOfPage: "https://feedyourbusiness.app/guides/check",
      datePublished: "2026-12-13",
      dateModified: "2026-12-13",
      author: { "@type": "Organization", name: "FeedYourBusiness" },
      publisher: { "@type": "Organization", name: "FeedYourBusiness" },
    });
    expect(JSON.stringify(data)).not.toMatch(/aggregateRating|review/i);
  });
});

describe("llms.txt and the guides", () => {
  it("serves a plain-text map of the public pages, on the site's own address", async () => {
    const { GET } = await import("./llms.txt/route");
    const res = GET();
    expect(res.headers.get("content-type")).toContain("text/plain");
    const body = await res.text();
    expect(body).toContain("# FeedYourBusiness");
    for (const path of [
      "/guides/check-if-chatgpt-recommends-you",
      "/guides/find-people-asking-for-your-product",
      "/ai-audit",
      "/pricing",
    ])
      expect(body).toContain(`https://feedyourbusiness.app${path}`);
    // Public pages only, and no em dash.
    expect(body).not.toMatch(/\/app|\/admin|\/api|\u2014/);
  });

  it("gives each guide Article data and a visible heading that matches it", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    for (const load of [
      () => import("./(marketing)/guides/check-if-chatgpt-recommends-you/page"),
      () => import("./(marketing)/guides/find-people-asking-for-your-product/page"),
    ]) {
      const { default: Page, metadata } = await load();
      const html = renderToStaticMarkup(Page());
      const ld = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)?.[1] ?? "";
      const data = JSON.parse(ld.replace(/&quot;/g, '"'));
      expect(data["@type"]).toBe("Article");
      expect(html).toContain(`>${data.headline}</h1>`);
      expect(String(metadata.title)).toBe(data.headline);
      expect(html.match(/<h1/g)).toHaveLength(1);
    }
  });
});
