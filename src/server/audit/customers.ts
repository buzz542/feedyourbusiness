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

export type CustomerState = "starting" | "searching" | "ready" | "none" | "failed";

export interface CustomerStore {
  load(token: string): Promise<{
    state: CustomerState | null;
    handle: string | null;
    startedAt: Date | null;
    posts: CustomerRow[];
  } | null>;
  reserve(
    token: string,
    now: Date,
    dailyLimit: number,
  ): Promise<"reserved" | "already" | "limit" | "not_found" | "not_ready">;
  setHandle(token: string, handle: string): Promise<boolean>;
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
  | { kind: "searching" }
  | { kind: "ready"; posts: CustomerRow[] }
  | { kind: "none" }
  | { kind: "failed" };

/** Terms searched: the first three buyer questions, a vendor search of three posts' worth each. */
export const MAX_TERMS = 3;
/** A search that has run this long is given up on. */
const GIVE_UP_MS = 45 * 60_000;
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

/** Reserve a place, then start the vendor search. Never throws: a failure marks the search failed. */
export async function beginCustomerSearch(deps: CustomerDeps, audit: AuditRef): Promise<void> {
  if (!deps.enabled()) return;
  try {
    const now = deps.clock.now();
    const reserved = await deps.store.reserve(audit.token, now, deps.dailyLimit);
    if (reserved !== "reserved") return;
    const terms = searchTerms(audit.questions);
    const handle = terms.length > 0 ? await deps.search.start(terms, now) : null;
    if (handle) await deps.store.setHandle(audit.token, handle);
    else await deps.store.fail(audit.token);
  } catch (error) {
    console.error(`[audit] customers start failed: ${errorName(error)}`);
    await deps.store.fail(audit.token).catch(() => undefined);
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

/** What the customers page shows, moving the search along when it can. Never throws. */
export async function customersView(deps: CustomerDeps, audit: AuditRef): Promise<CustomersView> {
  if (!deps.enabled()) return { kind: "off" };
  try {
    const now = deps.clock.now();
    const row = await deps.store.load(audit.token);
    if (!row) return { kind: "off" };
    if (row.state === "ready") return { kind: "ready", posts: row.posts };
    if (row.state === "none") return { kind: "none" };
    if (row.state === "failed") return { kind: "failed" };
    if (row.state === null || row.state === "starting") return { kind: "searching" };
    // Searching: give up on an old one, else ask the vendor.
    if (!row.handle || (row.startedAt && now.getTime() - row.startedAt.getTime() > GIVE_UP_MS)) {
      await deps.store.fail(audit.token);
      return { kind: "failed" };
    }
    const run = await deps.search.poll(row.handle, searchTerms(audit.questions), now);
    if (run.kind === "pending") return { kind: "searching" };
    if (run.kind === "failed") {
      await deps.store.fail(audit.token);
      return { kind: "failed" };
    }
    const candidates = run.posts.slice(0, 30);
    const rated =
      candidates.length > 0
        ? await deps.rate(
            { brand: audit.brand, domain: audit.domain, questions: audit.questions },
            candidates.map(({ id, community, excerpt }) => ({ id, community, excerpt })),
          )
        : [];
    const best = pickBest(candidates, rated);
    const finished = await deps.store.finish(audit.token, best, now);
    if (finished) return best.length > 0 ? { kind: "ready", posts: best } : { kind: "none" };
    // Another view finished it first: read what it kept.
    const again = await deps.store.load(audit.token);
    return again?.state === "ready"
      ? { kind: "ready", posts: again.posts }
      : again?.state === "none"
        ? { kind: "none" }
        : { kind: "searching" };
  } catch (error) {
    console.error(`[audit] customers view failed: ${errorName(error)}`);
    await deps.store.fail(audit.token).catch(() => undefined);
    return { kind: "failed" };
  }
}
