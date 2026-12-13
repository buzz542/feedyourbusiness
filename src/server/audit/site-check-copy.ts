/**
 * The Get found own-site check's fixed copy and result shapes. Pure data with no imports, so the
 * client view can import it without pulling the server-only site reader into the browser bundle.
 */

export const SITE_CHECK_COPY = {
  heading: "Your own site",
  intro:
    "We read your home page, robots.txt and sitemap once, when you open this tab or press the button. We store nothing from them.",
  honest:
    "These are the basics that help search engines read and list your site. There is no good evidence that structured data or an llms.txt file changes what AI assistants say, and no one can promise a ranking or a recommendation.",
  limits:
    "We cannot see response headers such as X-Robots-Tag, or what scripts change after the page loads.",
  pending: "Checking your site.",
  unreachable:
    "We could not reach your site just now, so we could not check it. Try again in a minute, and make sure it loads over https for everyone.",
  notCheckable:
    "This address is not a site we can check. Get found reads your own website over https.",
  allPassed: "Every basic check passed.",
  button: "Check my site",
} as const;

export type SiteCheckId =
  | "indexable"
  | "canonical"
  | "title"
  | "description"
  | "h1"
  | "sitemap"
  | "structured"
  | "plain_text"
  | "pricing";

export const SITE_CHECK_LABELS: Readonly<Record<SiteCheckId, string>> = {
  indexable: "Search engines may index your home page",
  canonical: "Your home page names its canonical address",
  title: "Your page title is a sensible length",
  description: "Your meta description is a sensible length",
  h1: "Your home page has exactly one main heading",
  sitemap: "Your sitemap can be reached",
  structured: "Your home page has structured data",
  plain_text: "Your page text is in the HTML your server sends",
  pricing: "A pricing or what-it-does page can be reached",
};

export const SITE_CHECK_STEPS = {
  noindex: "Remove the noindex tag from your home page, or the setting that adds it.",
  robots:
    "Change robots.txt so it does not disallow your home page for all crawlers, then check it loads at your-site/robots.txt.",
  canonical:
    "Add a canonical link tag in the head of your home page that points to the page's own address.",
  title: "Write a page title of 10 to 70 characters that says what your product is.",
  description:
    "Write a meta description of 50 to 160 characters that says who the product is for and what it does.",
  h1None: "Add one h1 heading to your home page that says what your product does.",
  h1Many: "Keep one h1 on your home page and make the other headings h2 or lower.",
  sitemap:
    "Publish a sitemap.xml at the root of your site and add a Sitemap line for it to robots.txt.",
  structured:
    "Add JSON-LD for your organization or product to your home page. It helps search engines understand the page. It is not a way to change what AI assistants say.",
  plainText:
    "Make sure the main text of your home page is in the HTML your server sends, not only added by scripts after it loads. Many crawlers do not run scripts.",
  pricing:
    "Link a page about your pricing or what your product does from your home page, so people and crawlers can find it.",
} as const;

export interface SiteCheck {
  id: SiteCheckId;
  label: string;
  ok: boolean;
  /** Fixed plain-English steps; empty when the check passed. */
  steps: readonly string[];
}

export type SiteCheckOutcome =
  { kind: "checked"; site: string; checks: SiteCheck[] } | { kind: "unreachable"; message: string };

/** What Get found shows for the own-site checks: a result, still running, or none. */
export type SiteState = SiteCheckOutcome | "pending" | null;

/**
 * How many checks need a fix, or null when there is no result to count. Lives here, not in the
 * client view, so server components can call it (tests/deploy/client-boundary.test.ts).
 */
export function fixCount(site: SiteState): number | null {
  return site && site !== "pending" && site.kind === "checked"
    ? site.checks.filter((c) => !c.ok).length
    : null;
}
