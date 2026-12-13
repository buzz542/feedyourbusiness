import "server-only";
import { createSourceFetch } from "@/server/net/source-fetch";
import { rateForAudit } from "@/server/classify/classifier";
import { createLlmFromEnv } from "@/server/llm";
import { SOURCE_USER_AGENT } from "@/server/pipeline/config";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { isEnabled } from "@/sources/registry";
import { reddit } from "@/sources/reddit";
import type { CollectContext, CollectedPost } from "@/sources/types";
import { auditEnabled, customersDailyLimit, customersEnabled } from "./config";
import type { CustomerDeps, Rated, RedditSearch, SearchPost } from "./customers";
import { createSupabaseCustomerStore } from "./supabase-customers";

/**
 * The customers step's dependencies (the founder, 13 Dec 2026). The search is the existing Reddit
 * source module, so every rule it applies (no NSFW, no sensitive communities, no profile posts, no
 * deleted authors, posts only) applies here, and the vendor is reached only by its pinned paths.
 * The rating is the cheap model with the classifier's own prompt, with no product row: the audit's
 * brand and questions stand in for a profile. It sees an id, a community and an excerpt, never a link.
 */

const DAY = 86_400_000;
/** A visitor's search looks back this far: wide enough to find a few real asks. */
const WINDOW_DAYS = 30;
/** 3 terms of 10 posts each: about 30 records, a few cents (docs/PLAN.md 7.7). */
const BUDGET = 30;

function context(now: Date, terms: readonly string[]): CollectContext {
  return {
    fetch: createSourceFetch(reddit),
    terms: terms.map((term, i) => ({ id: `t${i + 1}`, term })),
    since: new Date(now.getTime() - WINDOW_DAYS * DAY),
    budget: BUDGET,
    now,
    userAgent: SOURCE_USER_AGENT,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    credential: (name) => process.env[name],
  };
}

/** The author is dropped here: a SearchPost has no field for one. */
export function toSearchPosts(posts: readonly CollectedPost[]): SearchPost[] {
  return posts.map((p) => ({
    id: p.externalId,
    url: p.url,
    community: p.community,
    excerpt: p.excerpt,
    postedAt: p.postedAt,
  }));
}

const search: RedditSearch = {
  async start(terms, now) {
    const run = await reddit.start(context(now, terms));
    return run.kind === "pending" ? run.handle : null;
  },
  async poll(handle, terms, now) {
    const run = reddit.poll
      ? await reddit.poll(context(now, terms), handle)
      : ({ kind: "failed", errorClass: "NoPoll" } as const);
    if (run.kind === "pending") return { kind: "pending" };
    if (run.kind === "failed") return { kind: "failed" };
    return { kind: "done", posts: toSearchPosts(run.posts) };
  },
};

/** 20 posts a call, the classifier's batch size. */
const BATCH = 20;

async function rate(
  profile: { brand: string; domain: string; questions: string[] },
  posts: { id: string; community: string | null; excerpt: string }[],
): Promise<Rated[]> {
  const llm = createLlmFromEnv();
  const items = posts.map((p) => ({ ...p, source: "reddit" }));
  const forProduct = {
    name: profile.brand,
    oneLiner: `The product at ${profile.domain}`,
    description: `Buyers ask questions like: ${profile.questions.slice(0, 6).join(" | ")}`,
    audience: null,
    aliases: [],
    competitors: [],
  };
  const labels = [];
  for (let i = 0; i < items.length; i += BATCH)
    labels.push(...(await rateForAudit(llm, forProduct, items.slice(i, i + BATCH))));
  return labels.map((l) => ({
    id: l.id,
    relevance: l.relevance,
    category: l.category,
    reason: l.reason,
  }));
}

/** Everything the feature needs, or null while it is off (switch, Reddit, the vendor or a key). */
export function createCustomerDeps(): CustomerDeps {
  return {
    enabled: () =>
      auditEnabled() &&
      customersEnabled() &&
      Boolean(process.env.ANTHROPIC_API_KEY) &&
      isEnabled(reddit),
    store: createSupabaseCustomerStore(createSupabaseAdminClient()),
    search,
    rate,
    clock: { now: () => new Date() },
    dailyLimit: customersDailyLimit(),
  };
}
