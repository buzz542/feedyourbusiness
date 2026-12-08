import { OwnSiteError, type OwnSitePage } from "@/server/net/own-site";
import {
  extractSameSiteLinks,
  pageFacts,
  parseRobots,
  robotsAllows,
} from "@/server/onboarding/page-text";
import {
  SITE_CHECK_COPY,
  SITE_CHECK_LABELS,
  SITE_CHECK_STEPS,
  type SiteCheck,
  type SiteCheckId,
  type SiteCheckOutcome,
} from "./site-check-copy";

export * from "./site-check-copy";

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
