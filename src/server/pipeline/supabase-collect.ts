import "server-only";
import type { AdminClient } from "@/server/supabase/admin";
import { DEFAULT_THRESHOLD, NICHE_THRESHOLD, RECENT_DAYS, STRONG_SCORE } from "./breadth";
import type { FirstRunDeps } from "./collect";
import type { CollectStore } from "./collect-step";
import type { DeletionStore } from "./deletion-sync";
import type { CollectTerm } from "@/sources/types";

class CollectStoreError extends Error {
  override name = "CollectStoreError";
}

/** Errors carry the Postgres code only (2.3.10). */
const fail = (error: { code?: string } | null) => {
  if (error) throw new CollectStoreError(`Supabase error ${error.code ?? "unknown"}`);
};

/** `.in()` lists go in the query string: chunks of 50 keep each URL well under gateway limits. */
const CHUNK = 50;
const chunks = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) =>
    items.slice(i * CHUNK, (i + 1) * CHUNK),
  );

/**
 * The collect step's store through the service role (docs/PLAN.md 7.3). Posts go in only through
 * ingest_post, which checks the suppression list in the same statement; links use on conflict do
 * nothing, with every label column of the classification migration (6.4).
 */
export function createSupabaseCollectStore(admin: AdminClient): CollectStore {
  return {
    async suppressed(source, hashes) {
      const found = new Set<string>();
      for (const part of chunks(hashes)) {
        const { data, error } = await admin
          .from("suppression")
          .select("author_hash")
          .eq("source", source)
          .in("author_hash", part);
        fail(error);
        for (const r of data ?? []) found.add(r.author_hash);
      }
      return found;
    },

    async linked(productId, source, externalIds) {
      const found = new Set<string>();
      for (const part of chunks(externalIds)) {
        const { data, error } = await admin
          .from("product_posts")
          .select("posts!inner(external_id, source)")
          .eq("product_id", productId)
          .eq("posts.source", source)
          .in("posts.external_id", part);
        fail(error);
        for (const row of data ?? []) {
          const post = (row as { posts: { external_id: string } | { external_id: string }[] })
            .posts;
          for (const p of Array.isArray(post) ? post : [post]) found.add(p.external_id);
        }
      }
      return found;
    },

    async ingest(post, now) {
      const { data, error } = await admin.rpc("ingest_post", {
        p_source: post.source,
        p_external_id: post.externalId,
        p_url: post.url,
        p_excerpt: post.excerpt,
        p_posted_at: post.postedAt.toISOString(),
        p_author_hash: post.authorHash,
        p_community: post.community,
        p_now: now.toISOString(),
      });
      fail(error);
      return typeof data === "string" ? data : null;
    },

    async link(productId, postId, label) {
      const { error } = await admin.from("product_posts").upsert(
        {
          product_id: productId,
          post_id: postId,
          relevance: label.relevance,
          category: label.category,
          reason: label.reason,
          highlight_start: label.highlight?.start ?? null,
          highlight_end: label.highlight?.end ?? null,
          tool_mentioned: label.toolMentioned,
          competitor_id: label.competitorId,
          rival_issue: label.rival?.issue ?? null,
          rival_sentiment: label.rival?.sentiment ?? null,
          rival_summary: label.rival?.summary ?? null,
          switching: label.rival?.switching ?? false,
          rival_intent: label.rival?.intent ?? null,
          rival_intent_score: label.rival ? label.rival.intentScore : null,
          term_id: label.termId,
        },
        { onConflict: "product_id,post_id", ignoreDuplicates: true },
      );
      fail(error);
    },

    async recordTermStats(jobId, day, source, stats) {
      const { error } = await admin.rpc("record_term_stats", {
        p_job_id: jobId,
        p_day: day,
        p_source: source,
        p_stats: stats.map((s) => ({
          term_id: s.termId,
          fetched: s.fetched,
          relevant: s.relevant,
        })),
      });
      fail(error);
    },
  };
}

/** Owner emails for the pre-launch allowlist filter (12.10), through the auth admin API. */
export function createOwnerEmailLookup(admin: AdminClient) {
  return async (ownerId: string): Promise<string | null> => {
    const { data, error } = await admin.auth.admin.getUserById(ownerId);
    if (error) throw new CollectStoreError("owner lookup failed");
    return data.user?.email ?? null;
  };
}

/** Deletion sync's store (docs/PLAN.md 2.3.6): stored posts by source, removals, re-checks due. */
export function createSupabaseDeletionStore(admin: AdminClient): DeletionStore {
  return {
    async stored(source, afterId, limit, now) {
      let query = admin
        .from("posts")
        .select("id, external_id")
        .eq("source", source)
        .gt("delete_after", now.toISOString())
        .order("id")
        .limit(limit);
      if (afterId) query = query.gt("id", afterId);
      const { data, error } = await query;
      fail(error);
      return (data ?? []).map((r) => ({ id: r.id, externalId: r.external_id }));
    },

    async remove(source, externalIds) {
      if (externalIds.length === 0) return 0;
      const { data, error } = await admin.rpc("delete_posts_at_source", {
        p_source: source,
        p_external_ids: [...externalIds],
      });
      fail(error);
      return typeof data === "number" ? data : 0;
    },

    async recheckDue(productId, from, to, limit) {
      const { data, error } = await admin.rpc("reddit_recheck_posts", {
        p_product_id: productId,
        p_from: from.toISOString(),
        p_to: to.toISOString(),
        p_limit: limit,
      });
      fail(error);
      return (data ?? []).map((r) => ({ externalId: r.external_id, url: r.url }));
    },
  };
}

/** Products with Reddit posts due for their one-time re-check (reddit_recheck_products). */
export async function recheckProducts(admin: AdminClient, from: Date, to: Date): Promise<string[]> {
  const { data, error } = await admin.rpc("reddit_recheck_products", {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  fail(error);
  return (data ?? []).map((r) => r.id);
}

/** Reddit takes the 12 least recently collected terms a day; free sources take them all (7.3). */
export const termsPerRun = (sourceId: string) => (sourceId === "reddit" ? 12 : 40);

/**
 * Step 1 of 7.3: the product's active terms for one source, least recently collected first, or
 * null when the product is no longer collectable (paused, unconfirmed, owner not entitled, or off
 * the pre-launch allowlist) since the job was enqueued.
 */
export async function collectTermsFor(
  admin: AdminClient,
  productId: string,
  sourceId: string,
  allowed: (row: { id: string; owner_id: string }) => Promise<boolean>,
): Promise<CollectTerm[] | null> {
  const { data: rows, error } = await admin
    .rpc("collectable_products")
    .eq("id", productId)
    .limit(1);
  fail(error);
  const row = rows?.[0];
  if (!row || !(await allowed(row))) return null;
  const { data, error: termsError } = await admin.rpc("collect_terms", {
    p_product_id: productId,
    p_source: sourceId,
    p_limit: termsPerRun(sourceId),
  });
  fail(termsError);
  return (data ?? []).map((t) => ({ id: t.id, term: t.term }));
}

/**
 * The first run's judgment of how niche a product is (src/server/pipeline/breadth.ts): whether
 * another first-run source is still going, how many strong recent posts the product has, and
 * lowering its feed minimum to 50 when it is still the default 60.
 */
export function createSupabaseFirstRun(
  admin: AdminClient,
  freeSourceIds: () => string[],
): FirstRunDeps {
  const active = async (productId: string, jobId: string, sources: string[] | null) => {
    let query = admin
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("product_id", productId)
      .eq("kind", "first_run")
      .neq("id", jobId)
      .in("status", ["queued", "running", "waiting"]);
    if (sources) query = query.in("source", sources);
    const { count, error } = await query;
    fail(error);
    return (count ?? 0) > 0;
  };
  return {
    othersActive: (productId, jobId) => active(productId, jobId, null),
    freeActive: async (productId, jobId) => {
      const free = freeSourceIds();
      return free.length > 0 && active(productId, jobId, free);
    },
    async strongRecent(productId, now) {
      const since = new Date(now.getTime() - RECENT_DAYS * 24 * 3_600_000).toISOString();
      const { count, error } = await admin
        .from("product_posts")
        .select("id, posts!inner(posted_at)", { count: "exact", head: true })
        .eq("product_id", productId)
        .gte("relevance", STRONG_SCORE)
        .gte("posts.posted_at", since);
      fail(error);
      return count ?? 0;
    },
    async lowerThreshold(productId) {
      const { error } = await admin
        .from("products")
        .update({ relevance_threshold: NICHE_THRESHOLD })
        .eq("id", productId)
        .eq("relevance_threshold", DEFAULT_THRESHOLD);
      fail(error);
    },
  };
}
