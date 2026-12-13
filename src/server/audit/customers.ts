/**
 * The free audit's customers step (the founder, 13 Dec 2026): after the audit, up to five public
 * Reddit posts where someone asks for what the visitor's site offers, before any sign-up.
 *
 * Reddit is reached only through the contracted data vendor (docs/PLAN.md D1). A vendor search
 * takes minutes whatever its size (src/sources/reddit-brightdata.ts), so this is two steps:
 * `beginCustomerSearch` reserves a place under a daily limit and starts the search, and
 * `customersView` (run on each view of the page) checks it, and when it is done rates the posts
 * with the cheap model, keeps the best five and stores only those. Nothing about an author is kept
 * and the model never sees a link. Ports only: the vendor, the model and the database are wired
 * in customers-wiring.ts.
 */

/** A candidate post as the vendor search returns it, reduced to what this step may use. */
export interface SearchPost {
  /** An opaque id for the rating call; the model sees this, never the link. */
  id: string;
  url: string;
  community: string | null;
  excerpt: string;
  postedAt: Date;
}

/** A post kept for the visitor: its link, its words and our own one-line reason. */
export interface CustomerRow {
  url: string;
  community: string | null;
  excerpt: string;
  postedAt: Date;
  reason: string;
}

export type CustomerState = "starting" | "searching" | "rating" | "ready" | "none" | "failed";

export interface CustomerStore {
  load(token: string): Promise<{
    state: CustomerState | null;
    handle: string | null;
    startedAt: Date | null;
    /** The last vendor check or rating claim (a short lease). */
    checkedAt: Date | null;
    posts: CustomerRow[];
  } | null>;
  reserve(
    token: string,
    now: Date,
    dailyLimit: number,
  ): Promise<"reserved" | "already" | "limit" | "not_found" | "not_ready">;
  setHandle(token: string, handle: string): Promise<boolean>;
  /** True for the one page view in `everySeconds` that may ask the vendor. */
  claimPoll(token: string, now: Date, everySeconds: number): Promise<boolean>;
  /** True for the one page view that may pay to rate the posts (a lease of `leaseSeconds`). */
  claimRating(token: string, now: Date, leaseSeconds: number): Promise<boolean>;
  finish(token: string, rows: CustomerRow[], now: Date): Promise<boolean>;
  fail(token: string): Promise<boolean>;
}

export interface RedditSearch {
  /** Starts the vendor search for these terms. The handle, or null when it would not start. */
  start(terms: string[], now: Date): Promise<string | null>;
  poll(
    handle: string,
    terms: string[],
    now: Date,
  ): Promise<{ kind: "pending" } | { kind: "failed" } | { kind: "done"; posts: SearchPost[] }>;
}

/** What the model may see of a post: an opaque id, the community and the excerpt. Never the link. */
export interface RatePost {
  id: string;
  community: string | null;
  excerpt: string;
}

export interface Rated {
  id: string;
  relevance: number;
  category: string;
  reason: string;
}

export interface CustomerDeps {
  /** False while the feature, Reddit, or the vendor's keys are off: nothing is spent or shown. */
  enabled: () => boolean;
  store: CustomerStore;
  search: RedditSearch;
  rate: (
    profile: { brand: string; domain: string; questions: string[] },
    posts: RatePost[],
  ) => Promise<Rated[]>;
  clock: { now: () => Date };
  dailyLimit: number;
}

export interface AuditRef {
  token: string;
  brand: string;
  domain: string;
  questions: string[];
}

export type CustomersView =
  | { kind: "off" }
  /** Today's free searches are spent; the next UTC day starts again. */
  | { kind: "busy" }
  | { kind: "searching" }
  | { kind: "ready"; posts: CustomerRow[] }
  | { kind: "none" }
  | { kind: "failed" };

/** Terms searched: the first three buyer questions, a vendor search of three posts' worth each. */
export const MAX_TERMS = 3;
/** A search that has run this long is given up on. */
const GIVE_UP_MS = 45 * 60_000;
/** A search still "starting" this long after it was reserved never got its vendor job. */
const START_GRACE_MS = 5 * 60_000;
/** A page view asks the vendor at most this often, whatever the number of views. */
export const POLL_EVERY_SECONDS = 10;
/** One view rates the posts; if it dies, another may take over after this. */
export const RATING_LEASE_SECONDS = 180;
const MIN_RELEVANCE = 50;
const KEEP = 5;
/** Categories that mean a person who could buy: asking, hurting, wishing, or comparing tools. */
const BUYING = new Set(["looking_for_tool", "pain_point", "wish", "mentions_competitor"]);

export function searchTerms(questions: readonly string[]): string[] {
  return questions
    .map((q) => q.trim().replace(/\?+$/, "").trim().slice(0, 100).trim())
    .filter((q) => q.length >= 8)
    .slice(0, MAX_TERMS);
}

const errorName = (e: unknown) => (e instanceof Error ? e.name : "Error");

export type BeginOutcome = "off" | "started" | "limit" | "already" | "failed";

/**
 * Reserve a place, then start the vendor search. Never throws: a failure marks the search failed
 * (the place is spent, so it is not tried again).
 */
export async function beginCustomerSearch(
  deps: CustomerDeps,
  audit: AuditRef,
): Promise<BeginOutcome> {
  if (!deps.enabled()) return "off";
  try {
    const now = deps.clock.now();
    const reserved = await deps.store.reserve(audit.token, now, deps.dailyLimit);
    if (reserved === "limit") return "limit";
    if (reserved !== "reserved") return "already";
    const terms = searchTerms(audit.questions);
    const handle = terms.length > 0 ? await deps.search.start(terms, now) : null;
    if (handle && (await deps.store.setHandle(audit.token, handle))) return "started";
    await deps.store.fail(audit.token);
    return "failed";
  } catch (error) {
    console.error(`[audit] customers start failed: ${errorName(error)}`);
    await deps.store.fail(audit.token).catch(() => undefined);
    return "failed";
  }
}

/** The best posts: a buying category and relevance 50 or more, best first, at most five. */
export function pickBest(posts: SearchPost[], rated: Rated[]): CustomerRow[] {
  const byId = new Map(posts.map((p) => [p.id, p]));
  return rated
    .filter((r) => byId.has(r.id) && r.relevance >= MIN_RELEVANCE && BUYING.has(r.category))
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, KEEP)
    .map((r) => {
      const p = byId.get(r.id)!;
      return {
        url: p.url,
        community: p.community,
        excerpt: p.excerpt,
        postedAt: p.postedAt,
        reason: r.reason,
      };
    });
}

/**
 * What the customers page shows, moving the search along when it can. Never throws. Parallel views
 * cannot multiply the spend: the vendor is asked at most once every few seconds and one view wins
 * the rating (both claims are made in the database). A hiccup (the database, the vendor, the model)
 * is not the end of a search the vendor was already paid for: the next view tries again, until the
 * give-up age.
 */
export async function customersView(deps: CustomerDeps, audit: AuditRef): Promise<CustomersView> {
  if (!deps.enabled()) return { kind: "off" };
  try {
    const now = deps.clock.now();
    const row = await deps.store.load(audit.token);
    if (!row) return { kind: "off" };
    if (row.state === "ready") return { kind: "ready", posts: row.posts };
    if (row.state === "none") return { kind: "none" };
    if (row.state === "failed") return { kind: "failed" };
    const age = row.startedAt ? now.getTime() - row.startedAt.getTime() : 0;
    if (row.state === null) {
      // Not started yet (the report page normally starts it): start it here, under the daily limit.
      const outcome = await beginCustomerSearch(deps, audit);
      if (outcome === "limit") return { kind: "busy" };
      return outcome === "failed" ? { kind: "failed" } : { kind: "searching" };
    }
    if (row.state === "starting") {
      // The vendor job never started (the request died after the place was reserved).
      if (age > START_GRACE_MS) {
        await deps.store.fail(audit.token);
        return { kind: "failed" };
      }
      return { kind: "searching" };
    }
    // Searching or rating: give up on an old one, else ask the vendor.
    if (!row.handle || age > GIVE_UP_MS) {
      await deps.store.fail(audit.token);
      return { kind: "failed" };
    }
    if (row.state === "rating") {
      const leased =
        row.checkedAt && now.getTime() - row.checkedAt.getTime() < RATING_LEASE_SECONDS * 1000;
      if (leased) return { kind: "searching" };
    } else if (!(await deps.store.claimPoll(audit.token, now, POLL_EVERY_SECONDS))) {
      return { kind: "searching" };
    }
    const run = await deps.search.poll(row.handle, searchTerms(audit.questions), now);
    if (run.kind === "pending") return { kind: "searching" };
    if (run.kind === "failed") {
      await deps.store.fail(audit.token);
      return { kind: "failed" };
    }
    // The vendor has the posts. One view pays to rate them; the others wait for it.
    if (!(await deps.store.claimRating(audit.token, now, RATING_LEASE_SECONDS)))
      return { kind: "searching" };
    const candidates = run.posts.slice(0, 30);
    const rated =
      candidates.length > 0
        ? await deps.rate(
            { brand: audit.brand, domain: audit.domain, questions: audit.questions },
            candidates.map(({ id, community, excerpt }) => ({ id, community, excerpt })),
          )
        : [];
    const best = pickBest(candidates, rated);
    if (await deps.store.finish(audit.token, best, now))
      return best.length > 0 ? { kind: "ready", posts: best } : { kind: "none" };
    const again = await deps.store.load(audit.token);
    return again?.state === "ready"
      ? { kind: "ready", posts: again.posts }
      : again?.state === "none"
        ? { kind: "none" }
        : again?.state === "failed"
          ? { kind: "failed" }
          : { kind: "searching" };
  } catch (error) {
    // Not final: the next view retries, and the give-up age ends a search that never recovers.
    console.error(`[audit] customers view failed: ${errorName(error)}`);
    return { kind: "searching" };
  }
}
