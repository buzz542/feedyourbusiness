import { z } from "zod";
import { decodeEntities } from "@/lib/html-entities";
import { toExcerpt } from "./text";
import type { CollectContext, CollectedPost, CollectSource, RunState } from "./types";

/**
 * X (docs/PLAN.md 7.6): the official API v2 only, off by default. Recent search per term, billed
 * per post read, with a per-product daily budget that defaults to 0 (no calls even when switched
 * on). Read-only. X content is never used to train or fine-tune any model.
 *
 * Deletion compliance: X requires posts that are deleted or no longer public to be removed.
 * `checkDeleted` looks stored posts up by id (`GET /2/tweets?ids=`, up to 100 a request) during the
 * daily deletion sync; any id the API does not return (deleted, protected, or its account
 * suspended) is deleted here. Lookups are post reads, billed like search: about 0.5 cents per post
 * still live, once a day for each stored X post (7 days at most).
 *
 * Why lookups and not batch compliance jobs: on 31 Oct 2026 a web search of docs.x.com confirmed the
 * batch compliance flow (POST /2/compliance/jobs, then an upload and a download URL on a storage
 * host, which would be a new outbound host the plan does not list), and developers reported on
 * devcommunity.x.com in Aug and Sep 2026 that its upload URL returns 404 for pay-per-use apps.
 * Lookups need only api.x.com.
 *
 * Unverified: docs.x.com could not be fetched from the build session (the proxy refuses it; checked
 * 17 Oct and 31 Oct 2026), so the recent search parameters (`query`, `start_time`, `max_results` 10
 * to 100, `tweet.fields`), the lookup response shape and the per-read price follow docs/PLAN.md 7.6.
 * Confirming them in the X developer console is part of F18, before X is switched on.
 */

const SEARCH_URL = "https://api.x.com/2/tweets/search/recent";
const LOOKUP_URL = "https://api.x.com/2/tweets";
const LOOKUP_BATCH = 100;
const FIELDS = "created_at,author_id,lang,possibly_sensitive";
const MIN_RESULTS = 10;
const MAX_RESULTS = 100;
const PACE_MS = 1_000;
const DEFAULT_BACKOFF_MS = 5_000;
const MAX_BACKOFF_MS = 15_000;
/** Recent search reaches back 7 days; a minute's margin keeps start_time inside it. */
const WINDOW_MS = 7 * 24 * 60 * 60_000 - 60_000;

const Post = z.object({
  id: z.string().regex(/^\d{1,20}$/),
  text: z.string(),
  author_id: z.string().regex(/^\d{1,20}$/),
  created_at: z.string(),
  possibly_sensitive: z.boolean().optional(),
});
const SearchResponse = z.object({ data: z.array(Post).optional() });
/** Only the ids are read from a lookup; the text that comes with them is dropped unread. */
const LookupResponse = z.object({ data: z.array(z.object({ id: z.string() })).optional() });
const POST_ID = /^\d{1,20}$/;

const named = (name: string) => Object.assign(new Error(name), { name });

const backoffFrom = (response: Response) => {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1000, MAX_BACKOFF_MS)
    : DEFAULT_BACKOFF_MS;
};

/**
 * The words of a term for X's query, not the exact phrase (the founder, 3 Dec 2026): a quoted
 * phrase like "airport transfer for a group of six" matched nothing. Anything X could read as an
 * operator goes: punctuation (quotes, minus, colon, brackets, hash) and a bare "or" or "and" in any
 * case, which X rejects as ambiguous with a 400 for the whole query (seen live, 3 Dec 2026).
 */
export const searchWords = (term: string): string =>
  term
    .replace(/[^\p{L}\p{N}\s']/gu, "")
    .split(/\s+/)
    .filter((word) => word !== "" && !/^(or|and)$/i.test(word))
    .join(" ");

/**
 * On a 400, the names of the parameters X says it rejected, sorted ("Http400_query_start_time"),
 * so a failed run says what to fix. Only parameter names that look like names are kept; no message
 * or value from the body is ever kept (2.3.10).
 */
async function rejectedParameters(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { errors?: Array<{ parameters?: unknown }> };
    const names = new Set<string>();
    for (const error of body.errors ?? [])
      if (error.parameters && typeof error.parameters === "object")
        for (const name of Object.keys(error.parameters))
          if (/^[a-z_]{1,30}$/.test(name)) names.add(name);
    return names.size ? `Http400_${[...names].sort().join("_")}` : "Http400";
  } catch {
    return "Http400";
  }
}

/** The search itself. start() calls it only once deletion compliance exists. */
async function collectRecent(ctx: CollectContext): Promise<RunState> {
  const count = Math.min(ctx.terms.length, Math.floor(ctx.budget / MIN_RESULTS));
  if (count <= 0) return { kind: "done", posts: [], units: 0, searched: [] };
  const perTerm = Math.min(MAX_RESULTS, Math.floor(ctx.budget / count));
  const startTime = new Date(Math.max(ctx.since.getTime(), ctx.now.getTime() - WINDOW_MS));
  const posts = new Map<string, CollectedPost>();
  const searched: string[] = [];
  let units = 0;
  // A term X rejects (400) is skipped, not fatal: one odd term must not cost the others their run.
  // Only when every term was rejected does the run fail, with the parameters X named.
  let rejected: string | null = null;
  let answered = 0;
  try {
    const token = ctx.credential("X_BEARER_TOKEN");
    if (!token) throw named("MissingCredentials");
    const get = (url: string) =>
      ctx.fetch(url, {
        headers: {
          authorization: `Bearer ${token}`,
          "user-agent": ctx.userAgent,
          accept: "application/json",
        },
      });
    // The terms come least recently searched first (collect_terms), and only the ones searched are
    // reported back (`searched`), so every term gets its turn over the days (3 Dec 2026).
    for (const [index, term] of ctx.terms.slice(0, count).entries()) {
      const words = searchWords(term.term);
      if (!words) continue;
      searched.push(term.id);
      if (index > 0) await ctx.sleep(PACE_MS);
      const params = new URLSearchParams({
        query: `${words} -is:retweet lang:en`,
        start_time: startTime.toISOString(),
        max_results: String(perTerm),
        "tweet.fields": FIELDS,
      });
      const url = `${SEARCH_URL}?${params}`;
      let response = await get(url);
      if (response.status === 429) {
        await ctx.sleep(backoffFrom(response));
        response = await get(url);
        if (response.status === 429) break;
      }
      if (response.status === 400) {
        rejected = await rejectedParameters(response);
        continue;
      }
      if (!response.ok) throw named(`Http${response.status}`);
      answered++;
      const parsed = SearchResponse.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success) throw named("InvalidResponse");
      const found = (parsed.data.data ?? []).slice(0, perTerm);
      units += found.length;
      for (const post of found) {
        if (post.possibly_sensitive || posts.has(post.id)) continue;
        const posted = Date.parse(post.created_at);
        if (Number.isNaN(posted) || posted <= ctx.since.getTime()) continue;
        const excerpt = toExcerpt(decodeEntities(post.text));
        if (!excerpt) continue;
        posts.set(post.id, {
          externalId: post.id,
          url: `https://x.com/i/web/status/${post.id}`,
          excerpt,
          postedAt: new Date(Math.min(posted, ctx.now.getTime())),
          authorKey: post.author_id,
          community: "X",
          termId: term.id,
          nsfw: false,
        });
      }
    }
    if (rejected && answered === 0) throw named(rejected);
  } catch (error) {
    // The reads already made are billed: report them, so they are recorded (7.6, 2.1.3).
    return { kind: "failed", errorClass: error instanceof Error ? error.name : "Error", units };
  }
  return { kind: "done", posts: [...posts.values()], units, searched };
}

/**
 * Deletion sync (docs/PLAN.md 2.3.6, 7.6): the ids X no longer returns. A failed request throws,
 * so the job retries rather than treating every post as live; a second 429 stops the run with what
 * it found, and the next daily run checks the rest.
 */
async function checkDeleted(
  ctx: CollectContext,
  externalIds: readonly string[],
): Promise<string[]> {
  const ids = [...new Set(externalIds.filter((id) => POST_ID.test(id)))];
  if (ids.length === 0) return [];
  const token = ctx.credential("X_BEARER_TOKEN");
  if (!token) throw named("MissingCredentials");
  const gone: string[] = [];
  for (let i = 0; i < ids.length; i += LOOKUP_BATCH) {
    if (i > 0) await ctx.sleep(PACE_MS);
    const batch = ids.slice(i, i + LOOKUP_BATCH);
    const url = `${LOOKUP_URL}?${new URLSearchParams({ ids: batch.join(","), "tweet.fields": "id" })}`;
    const get = () =>
      ctx.fetch(url, {
        headers: {
          authorization: `Bearer ${token}`,
          "user-agent": ctx.userAgent,
          accept: "application/json",
        },
      });
    let response = await get();
    if (response.status === 429) {
      await ctx.sleep(backoffFrom(response));
      response = await get();
      if (response.status === 429) break;
    }
    if (!response.ok) throw named(`Http${response.status}`);
    const parsed = LookupResponse.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw named("InvalidResponse");
    const live = new Set((parsed.data.data ?? []).map((p) => p.id));
    gone.push(...batch.filter((id) => !live.has(id)));
  }
  return gone;
}

/**
 * The X source. `deletionComplianceReady` is true only together with a working, tested
 * `checkDeleted` (docs/PLAN.md 7.6); with it false the source refuses to start, makes no request
 * and reports why. The pipeline also refuses to collect X unless its deletion sync is scheduled.
 */
export function createXSource(options: { deletionComplianceReady: boolean }): CollectSource {
  async function start(ctx: CollectContext): Promise<RunState> {
    if (!options.deletionComplianceReady)
      return { kind: "failed", errorClass: "DeletionComplianceMissing" };
    if (ctx.budget <= 0 || ctx.terms.length === 0)
      return { kind: "done", posts: [], units: 0, searched: [] };
    return collectRecent(ctx);
  }

  return {
    id: "x",
    displayName: "X",
    mode: "collect",
    access: "official_api",
    termsUrl: "https://developer.x.com/en/developer-terms/agreement-and-policy",
    allowedHosts: ["api.x.com"],
    linkHosts: ["x.com"],
    // X_DAILY_READS_PER_PRODUCT, default 0 (docs/PLAN.md 7.6).
    dailyBudget: 0,
    retentionDays: 7,
    // About $0.005 per post read (pay-per-use); the founder confirms it in the developer console.
    costPerUnitUsd: 0.005,
    credentials: ["X_BEARER_TOKEN"],
    requiredCredentials: ["X_BEARER_TOKEN"],
    configProblems: () =>
      options.deletionComplianceReady
        ? []
        : ["refuses to start until deletion compliance is built (docs/PLAN.md 7.6)"],
    start,
    checkDeleted,
  };
}

/** Deletion compliance is built: checkDeleted looks stored posts up by id (tested in x.test.ts). */
export const x: CollectSource = createXSource({ deletionComplianceReady: true });

const UserLookup = z.object({ data: z.object({ id: z.string().regex(/^\d{1,20}$/) }).optional() });
const USERNAME = /^[A-Za-z0-9_]{1,15}$/;

/**
 * For the removal form (docs/PLAN.md 4.8): an X username to its user id, the stable id the author
 * hash is made from. `GET /2/users/by/username/:username` on this source's own host with the app's
 * bearer token, read-only. Null when there is no such user. `sourceFetch` is this source's bound fetch.
 */
export async function resolveXUsername(
  sourceFetch: CollectContext["fetch"],
  token: string,
  userAgent: string,
  username: string,
): Promise<string | null> {
  const name = username.trim().replace(/^@/, "");
  if (!USERNAME.test(name)) return null;
  const response = await sourceFetch(`https://api.x.com/2/users/by/username/${name}`, {
    headers: {
      authorization: `Bearer ${token}`,
      "user-agent": userAgent,
      accept: "application/json",
    },
  });
  if (response.status === 404) {
    await response.body?.cancel();
    return null;
  }
  if (!response.ok)
    throw Object.assign(new Error("lookup failed"), { name: `Http${response.status}` });
  const parsed = UserLookup.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw Object.assign(new Error("unreadable"), { name: "UnreadableResponse" });
  return parsed.data.data?.id ?? null;
}
