import type { Metadata } from "next";

/** The site's address and the words search engines and link previews show (the founder, 28 Nov 2026). */
export const SITE_URL = "https://feedyourbusiness.app";

/** What the product does, in plain words, with no numbers or promises. */
export const SITE_DESCRIPTION =
  "FeedYourBusiness finds public conversations about the problem your product solves, shows why each one matches, and leaves the reply to you, in your own words.";

export const siteMetadata: Pick<Metadata, "metadataBase" | "description" | "openGraph"> = {
  metadataBase: new URL(SITE_URL),
  description: SITE_DESCRIPTION,
  openGraph: {
    siteName: "FeedYourBusiness",
    title: "FeedYourBusiness",
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    type: "website",
  },
};

/**
 * Structured data for the homepage (schema.org SoftwareApplication): what it is and the real price
 * of each plan on sale (docs/claims.md "tier-prices"). No ratings, reviews or user counts: we have
 * none to show.
 */
export function softwareApplication(plans: ReadonlyArray<{ name: string; price: number }>) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "FeedYourBusiness",
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    offers: plans.map((p) => ({
      "@type": "Offer",
      name: p.name,
      price: String(p.price),
      priceCurrency: "USD",
    })),
  };
}

/**
 * FAQPage data for the questions a page shows, word for word: only questions whose answer is plain
 * text (the page passes those), so the data never says anything the page does not.
 */
export function faqSchema(items: ReadonlyArray<readonly [string, string]>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(([q, a]) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };
}

/** Article data for a guide page: the site is the author, and the dates are the page's own. */
export function articleSchema(input: {
  headline: string;
  description: string;
  path: string;
  published: string;
  modified: string;
}) {
  const org = { "@type": "Organization", name: "FeedYourBusiness", url: SITE_URL } as const;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.headline,
    description: input.description,
    mainEntityOfPage: `${SITE_URL}${input.path}`,
    datePublished: input.published,
    dateModified: input.modified,
    author: org,
    publisher: org,
  };
}

/**
 * The site's name for search engines (WebSite and Organization). Google already treats the plain
 * phrase "feed your business" as other companies' names, so this says plainly that
 * FeedYourBusiness, also written as two words, is this site. No address, sameAs links, ratings or
 * counts: we list only what is true and public.
 */
export const SITE_NAME_SCHEMA = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "FeedYourBusiness",
    alternateName: ["Feed Your Business", "feedyourbusiness.app"],
    url: SITE_URL,
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "FeedYourBusiness",
    url: SITE_URL,
    logo: `${SITE_URL}/icon.png`,
  },
] as const;
