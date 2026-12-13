import { z } from "zod";
import { API, readCapped, VendorRequestRefused } from "./reddit-brightdata";
import { BRIGHTDATA_API_HOST } from "./reddit-vendor";
import { isProfileCommunity, isSensitiveCommunity } from "./sensitive-communities";

/**
 * Reddit threads that rank on Google (the founder, 13 Dec 2026). People who search "best X reddit"
 * land on these threads, and AI answers can cite them, so a helpful reply there is read for a long
 * time. The search runs through the contracted vendor's SERP API, the same account as Reddit
 * collection: we never fetch google.com or reddit.com ourselves. One request per search, pinned
 * here: POST /request with a Google search URL, parsed JSON (brd_json=1), nothing else.
 *
 * The vendor's request shape (zone, url, format "raw") and the parsed `organic` list with `link`,
 * `title` and `global_rank` are from Bright Data's own SERP API examples and blog, 13 Dec 2026.
 * Unverified: the price per 1,000 requests (the founder confirms on their account).
 */

const REQUEST_PATH = "/request";
const GOOGLE = "https://www.google.com/search";
/** A zone name as Bright Data's dashboard makes them: letters, digits and underscores. */
const ZONE = /^[a-z0-9_]{1,64}$/i;
const MAX_ANSWER_BYTES = 2 * 1024 * 1024;
const REDDIT_HOSTS = new Set(["www.reddit.com", "reddit.com", "old.reddit.com"]);
const THREAD_PATH = /^\/r\/([A-Za-z0-9_]{2,21})\/comments\/([A-Za-z0-9]{1,12})(?:\/([^/]*))?\/?$/;

export interface GoogleThread {
  /** The thread's link on www.reddit.com, with no query string. */
  url: string;
  community: string;
  /** Google's title for it, without the " : r/community" suffix. */
  title: string;
  /** Its place in Google's results for the search. */
  position: number;
}

/** The words searched, the way people look for Reddit advice: "best <term> reddit". */
export function googleSearchText(term: string): string {
  let q = term.trim().replace(/\s+/g, " ");
  if (!/\breddit\b/i.test(q)) q = `${q} reddit`;
  if (!/^best\b/i.test(q)) q = `best ${q}`;
  return q;
}

/** The Google search URL handed to the vendor, with SafeSearch on (no over-18 results). */
export function googleQuery(term: string): string {
  const url = new URL(GOOGLE);
  url.searchParams.set("q", googleSearchText(term));
  url.searchParams.set("safe", "active");
  url.searchParams.set("hl", "en");
  url.searchParams.set("num", "10");
  url.searchParams.set("brd_json", "1");
  return url.toString();
}

const RequestBody = z
  .object({ zone: z.string().regex(ZONE), url: z.string(), format: z.literal("raw") })
  .strict();

/** The only request this module may make. Checked on exactly what will be sent. */
export function assertGoogleRequest(raw: string, method: string, body: string): void {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new VendorRequestRefused("not a URL");
  }
  if (
    url.protocol !== "https:" ||
    url.host !== BRIGHTDATA_API_HOST ||
    url.pathname !== REQUEST_PATH ||
    url.search ||
    url.hash ||
    method !== "POST"
  )
    throw new VendorRequestRefused("not the pinned SERP request");
  let parsed: z.infer<typeof RequestBody>;
  try {
    parsed = RequestBody.parse(JSON.parse(body));
  } catch {
    throw new VendorRequestRefused("unexpected SERP request body");
  }
  let target: URL;
  try {
    target = new URL(parsed.url);
  } catch {
    throw new VendorRequestRefused("not a URL");
  }
  if (
    target.origin + target.pathname !== GOOGLE ||
    target.searchParams.get("brd_json") !== "1" ||
    target.searchParams.get("safe") !== "active" ||
    !target.searchParams.get("q")
  )
    throw new VendorRequestRefused("only a Google search may be requested");
}

const Answer = z.object({
  organic: z
    .array(
      z.object({
        link: z.string().optional(),
        title: z.string().optional(),
        global_rank: z.number().optional(),
        rank: z.number().optional(),
      }),
    )
    .optional(),
});

/** Reddit threads only, from public communities that are not sensitive, in Google's order. */
export function parseGoogleThreads(raw: unknown): GoogleThread[] {
  const answer = Answer.safeParse(raw);
  if (!answer.success) return [];
  const out: GoogleThread[] = [];
  const seen = new Set<string>();
  (answer.data.organic ?? []).forEach((item, i) => {
    let url: URL;
    try {
      url = new URL(item.link ?? "");
    } catch {
      return;
    }
    if (!REDDIT_HOSTS.has(url.host)) return;
    const m = THREAD_PATH.exec(url.pathname);
    if (!m) return;
    const community = m[1]!;
    if (isProfileCommunity(community) || isSensitiveCommunity(community)) return;
    const clean = `https://www.reddit.com/r/${community}/comments/${m[2]}/${m[3] ? `${m[3]}/` : ""}`;
    if (seen.has(clean)) return;
    seen.add(clean);
    const title = (item.title ?? "")
      .replace(/\s*[:|-]\s*r\/[A-Za-z0-9_]+\s*$/, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
    out.push({
      url: clean,
      community: `r/${community}`,
      title: title || "A Reddit thread",
      position: item.global_rank ?? item.rank ?? i + 1,
    });
  });
  return out;
}

export interface GoogleSearchDeps {
  /** safeFetch bound to the vendor's host (createSourceFetch). */
  fetch: (input: string, init?: Omit<RequestInit, "redirect" | "signal">) => Promise<Response>;
  token: string;
  zone: string;
  userAgent: string;
}

/** One Google search through the vendor. Throws on any vendor error: never a false "nothing". */
export async function searchGoogleThreads(
  deps: GoogleSearchDeps,
  term: string,
): Promise<GoogleThread[]> {
  const url = `${API}${REQUEST_PATH}`;
  const body = JSON.stringify({ zone: deps.zone, url: googleQuery(term), format: "raw" });
  assertGoogleRequest(url, "POST", body);
  const response = await deps.fetch(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${deps.token}`,
      "user-agent": deps.userAgent,
      accept: "application/json",
      "content-type": "application/json",
    },
    body,
  });
  if (!response.ok)
    throw Object.assign(new Error("The vendor answered with an error"), {
      name: `Http${response.status}`,
    });
  const text = await readCapped(response, MAX_ANSWER_BYTES);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw Object.assign(new Error("Not JSON"), { name: "SerpNotJson" });
  }
  return parseGoogleThreads(json);
}
