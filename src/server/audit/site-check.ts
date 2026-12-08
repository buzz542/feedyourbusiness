import { OwnSiteError, type OwnSitePage } from "@/server/net/own-site";
import {
  extractSameSiteLinks,
  pageFacts,
  parseRobots,
  robotsAllows,
} from "@/server/onboarding/page-text";

/**
 * The Get found own-site check (the founder, 8 Dec 2026; docs/TASKS.md G4). A fixed set of basics
 * that help search engines read and list a site, read from the user's OWN site through
 * fetchOwnSite() (injected here, so tests never touch the network) and nowhere else.
 *
 *   * No model, no new table, no cron: it runs when the user opens the tab or presses "Check my
 *     site", and nothing it reads is stored or logged.
 *   * At most 5 requests, one at a time, all to the site's own host: the home page, robots.txt, a
 *     sitemap, and up to 2 tries for a pricing or what-it-does page.
 *   * Honest framing: these are basics for search engines. There is no good evidence that
 *     structured data or an llms.txt file changes what AI assistants say, so no sentence here
 *     promises a ranking or a recommendation.
 *
 * Limits we state rather than hide: fetchOwnSite() reads pages as text, so a response header such
 * as X-Robots-Tag, and what scripts change after the page loads, are not seen.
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

export interface SiteCheckDeps {
  /** fetchOwnSite(), injected. */
  fetchPage: (url: string) => Promise<OwnSitePage>;
}

const TITLE_CHARS = { min: 10, max: 70 };
const DESCRIPTION_CHARS = { min: 50, max: 160 };
/** Visible characters a page needs for its text to count as sent by the server. */
const MIN_BODY_CHARS = 300;
const PRICING_PATH = /(^|\/)(pricing|plans?|features?|how-it-works|product|solutions?)(\/|$)/i;
const NOT_CHECKABLE = new Set([
  "invalid_url",
  "insecure_scheme",
  "credentials_in_url",
  "non_default_port",
  "invalid_host",
  "ip_literal",
  "platform_host",
  "third_party_host",
  "profile_path",
  "private_address",
]);

const unreachable = (message: string): SiteCheckOutcome => ({ kind: "unreachable", message });
const within = (n: number, range: { min: number; max: number }) => n >= range.min && n <= range.max;

/** A page, or null when it could not be fetched (never throws). */
async function tryFetch(
  deps: SiteCheckDeps,
  url: string,
): Promise<OwnSitePage | OwnSiteError | null> {
  try {
    return await deps.fetchPage(url);
  } catch (error) {
    return error instanceof OwnSiteError ? error : null;
  }
}

const isPage = (r: OwnSitePage | OwnSiteError | null): r is OwnSitePage =>
  r !== null && !(r instanceof OwnSiteError);

/** A sitemap is fetched as text, so an XML answer arrives as "unsupported_type": reachable. */
const reachedFile = (r: OwnSitePage | OwnSiteError | null): boolean =>
  isPage(r) || (r instanceof OwnSiteError && r.code === "unsupported_type");

function sitemapFromRobots(robots: string, origin: string): string | null {
  for (const line of robots.slice(0, 100_000).split(/\r\n|\r|\n/)) {
    const m = /^\s*sitemap\s*:\s*(\S+)/i.exec(line);
    if (!m?.[1] || !URL.canParse(m[1])) continue;
    const url = new URL(m[1]);
    if (url.origin === origin) return url.href;
  }
  return null;
}

export async function checkSite(siteUrl: string, deps: SiteCheckDeps): Promise<SiteCheckOutcome> {
  if (!URL.canParse(siteUrl) || new URL(siteUrl).protocol !== "https:") {
    return unreachable(SITE_CHECK_COPY.notCheckable);
  }
  const home = await tryFetch(deps, new URL("/", siteUrl).href);
  if (home instanceof OwnSiteError) {
    return unreachable(
      NOT_CHECKABLE.has(home.code) ? SITE_CHECK_COPY.notCheckable : SITE_CHECK_COPY.unreachable,
    );
  }
  if (!home) return unreachable(SITE_CHECK_COPY.unreachable);

  const origin = new URL(home.url).origin;
  const facts = pageFacts(home.contentType === "text/html" ? home.body : "");

  // robots.txt: a missing or unreadable file blocks nothing we can see.
  const robotsPage = await tryFetch(deps, `${origin}/robots.txt`);
  const robots = isPage(robotsPage) ? robotsPage.body : "";
  const robotsBlocks = !robotsAllows(parseRobots(robots, ["googlebot"]), "/");
  const noindex = facts.robotsMeta.some((v) => /(^|[\s,])(noindex|none)([\s,]|$)/.test(v));
  const indexableSteps = [
    ...(noindex ? [SITE_CHECK_STEPS.noindex] : []),
    ...(robotsBlocks ? [SITE_CHECK_STEPS.robots] : []),
  ];

  const sitemapUrl = sitemapFromRobots(robots, origin) ?? `${origin}/sitemap.xml`;
  const sitemapOk = reachedFile(await tryFetch(deps, sitemapUrl));

  const homePath = new URL(home.url).pathname;
  const linked = extractSameSiteLinks(home.body, home.url).filter((href) => {
    const path = new URL(href).pathname;
    return path !== homePath && PRICING_PATH.test(path);
  });
  const candidates = [...new Set([linked[0], `${origin}/pricing`].filter((u): u is string => !!u))];
  let pricingOk = false;
  for (const url of candidates) {
    const page = await tryFetch(deps, url);
    // A missing page that redirects home is not a pricing page.
    if (isPage(page) && new URL(page.url).pathname !== homePath) {
      pricingOk = true;
      break;
    }
  }

  const titleOk = within(facts.title.length, TITLE_CHARS);
  const descriptionOk = within(facts.description.length, DESCRIPTION_CHARS);
  const h1Steps =
    facts.h1Count === 1
      ? []
      : [facts.h1Count === 0 ? SITE_CHECK_STEPS.h1None : SITE_CHECK_STEPS.h1Many];

  const make = (id: SiteCheckId, steps: readonly string[]): SiteCheck => ({
    id,
    label: SITE_CHECK_LABELS[id],
    ok: steps.length === 0,
    steps,
  });
  const when = (ok: boolean, step: string) => (ok ? [] : [step]);

  return {
    kind: "checked",
    site: origin,
    checks: [
      make("indexable", indexableSteps),
      make("canonical", when(facts.canonical !== null, SITE_CHECK_STEPS.canonical)),
      make("title", when(titleOk, SITE_CHECK_STEPS.title)),
      make("description", when(descriptionOk, SITE_CHECK_STEPS.description)),
      make("h1", h1Steps),
      make("sitemap", when(sitemapOk, SITE_CHECK_STEPS.sitemap)),
      make("structured", when(facts.hasStructuredData, SITE_CHECK_STEPS.structured)),
      make("plain_text", when(facts.bodyChars >= MIN_BODY_CHARS, SITE_CHECK_STEPS.plainText)),
      make("pricing", when(pricingOk, SITE_CHECK_STEPS.pricing)),
    ],
  };
}
