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
 * Structured data for the homepage (schema.org SoftwareApplication): what it is and its real
 * price (docs/claims.md "price"). No ratings, reviews or user counts: we have none to show.
 */
export const SOFTWARE_APPLICATION = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "FeedYourBusiness",
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  offers: { "@type": "Offer", price: "29", priceCurrency: "GBP" },
} as const;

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
