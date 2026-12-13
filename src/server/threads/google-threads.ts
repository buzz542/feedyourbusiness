import type { GoogleThread } from "@/sources/reddit-google";

/**
 * "Reddit threads Google ranks for your buyers" (the founder, 13 Dec 2026). For each of a product's
 * first few search terms, one Google search through the vendor; the Reddit threads it ranks are
 * listed, with their place. Nothing posts or replies: the user opens a thread and replies there
 * themselves, in their own words. Ports only; the vendor and the cache are wired in wiring.ts.
 */

/** Searches a product gets: its first five terms. One vendor request each, cached for a day. */
export const MAX_SEARCHES = 5;

export interface ThreadGroup {
  term: string;
  threads: GoogleThread[];
  /** True when this search failed (the others still show). */
  failed: boolean;
}

export type ThreadsView =
  | { kind: "off" }
  | { kind: "no_terms" }
  | { kind: "failed" }
  | { kind: "ready"; groups: ThreadGroup[] };

/** The terms searched: distinct, trimmed, at least 3 characters, the first five. */
export function threadTerms(terms: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of terms) {
    const t = raw.trim().replace(/\s+/g, " ");
    const key = t.toLowerCase();
    if (t.length < 3 || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length === MAX_SEARCHES) break;
  }
  return out;
}

/**
 * Searches each term, keeps each thread once (under the first search that found it). A failed
 * search is marked, not hidden; when every search fails the whole view is failed, so a vendor
 * problem never reads as "Google ranks nothing for you".
 */
export async function findThreads(
  terms: readonly string[],
  search: (term: string) => Promise<GoogleThread[]>,
): Promise<ThreadsView> {
  const picked = threadTerms(terms);
  if (picked.length === 0) return { kind: "no_terms" };
  const results = await Promise.allSettled(picked.map((t) => search(t)));
  if (results.every((r) => r.status === "rejected")) return { kind: "failed" };
  const seen = new Set<string>();
  const groups = picked.map((term, i) => {
    const r = results[i]!;
    if (r.status === "rejected") return { term, threads: [], failed: true };
    const threads = r.value.filter((t) => !seen.has(t.url));
    threads.forEach((t) => seen.add(t.url));
    return { term, threads, failed: false };
  });
  return { kind: "ready", groups };
}

/** Vendor searches a product may make a UTC day, reserved in the database before each one. */
export const DAILY_SEARCH_LIMIT = 10;

export class SearchBudgetSpent extends Error {
  override name = "SearchBudgetSpent";
}

/**
 * Every vendor search reserves a unit first (consume_budget, per product per UTC day), whatever the
 * cache does: editing terms, reloading during an outage or opening many tabs cannot buy more than
 * DAILY_SEARCH_LIMIT searches a product a day.
 */
export function withBudget(
  reserve: () => Promise<boolean>,
  search: (term: string) => Promise<GoogleThread[]>,
): (term: string) => Promise<GoogleThread[]> {
  return async (term) => {
    if (!(await reserve())) throw new SearchBudgetSpent();
    return search(term);
  };
}

/** Worth caching for a day: ready, with at least half the searches working. */
export function cacheable(view: ThreadsView): boolean {
  if (view.kind !== "ready") return view.kind !== "failed";
  const failed = view.groups.filter((g) => g.failed).length;
  return failed * 2 <= view.groups.length;
}
