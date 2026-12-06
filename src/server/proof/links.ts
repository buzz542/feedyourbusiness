/**
 * Tracked links (the founder's brief, 6 Dec 2026, "proof it worked"). Pure rules: which destination
 * is allowed, the UTM tags, and which visits count. A click is one tick on a daily counter. No
 * cookie is set, and the visitor's address and browser are read only to decide whether to count
 * the visit, never stored.
 */

/** A bare "ledgerly.com/pricing" is read as a scheme-relative link against https (nothing is fetched). */
const HTTPS_BASE = "https://feedyourbusiness.app";
const CODE = /^[0-9a-f]{10}$/;
const MAX_DESTINATION = 500;
const NEUTRAL_SOURCE = "feedyourbusiness";

export const LINK_PLATFORMS = ["reddit", "x", "bluesky", "hackernews", "other"] as const;
export type LinkPlatform = (typeof LINK_PLATFORMS)[number];

export const isCode = (value: string): boolean => CODE.test(value);

export const shortLink = (siteUrl: string, code: string): string =>
  `${siteUrl.replace(/\/$/, "")}/go/${code}`;

const stripWww = (host: string) => host.replace(/^www\./, "");

/**
 * The destination as we keep it: https, on the product's own site or one of its subdomains, with no
 * credentials, no port and no fragment. Null for anything else. A bare "ledgerly.com/pricing" is
 * read as https. The database checks the same rule again.
 */
export function checkDestination(raw: string, productUrl: string | null): string | null {
  if (!productUrl) return null;
  let site: string;
  try {
    site = stripWww(new URL(productUrl).hostname.toLowerCase());
  } catch {
    return null;
  }
  const text = raw.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `//${text}`, HTTPS_BASE);
  } catch {
    return null;
  }
  if (url.protocol === "http:") url.protocol = "https:";
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = stripWww(url.hostname.toLowerCase());
  if (host !== site && !host.endsWith(`.${site}`)) return null;
  url.hash = "";
  return url.href.length <= MAX_DESTINATION ? url.href : null;
}

/** The destination with our UTM tags; any of the four the page already carried are replaced. */
export function withUtm(destination: string, platform: string | null, code: string): string {
  const url = new URL(destination);
  url.searchParams.set("utm_source", platform ?? NEUTRAL_SOURCE);
  url.searchParams.set("utm_medium", "reply");
  url.searchParams.set("utm_campaign", "feedyourbusiness");
  url.searchParams.set("utm_content", code);
  return url.href;
}

const NOT_A_PERSON =
  /bot|crawl|spider|slurp|preview|cardyb|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|curl|wget|python|go-http|java\/|headless|lighthouse|monitor|uptime|validator|scanner/i;

/**
 * Whether a visit counts as a click. Crawlers, link previews, prefetches and tools do not. The
 * user agent is read here and nowhere kept.
 */
export function countsAsVisit(visit: {
  method: string;
  userAgent: string | null;
  headers: Pick<Headers, "get">;
}): boolean {
  if (visit.method !== "GET") return false;
  const agent = (visit.userAgent ?? "").trim();
  if (!agent || NOT_A_PERSON.test(agent)) return false;
  for (const name of ["sec-purpose", "purpose", "x-purpose", "x-moz"])
    if (/prefetch|preview/i.test(visit.headers.get(name) ?? "")) return false;
  return true;
}

const PLAIN_HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;

/**
 * True when a stored destination is safe to follow: https, and the host a browser will use is the
 * plain host written in the address (no backslash, credentials, port or encoding that would make a
 * browser read another host). The redirect checks this again, so a bad row in the database still
 * cannot send anyone elsewhere.
 */
export function isSafeDestination(destination: string): boolean {
  const written = /^https:\/\/([^/?#]*)/.exec(destination)?.[1];
  if (!written || !PLAIN_HOST.test(written)) return false;
  try {
    const url = new URL(destination);
    return url.protocol === "https:" && url.hostname === written.toLowerCase();
  } catch {
    return false;
  }
}
