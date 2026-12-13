import "server-only";
import { unstable_cache } from "next/cache";
import { createSourceFetch } from "@/server/net/source-fetch";
import { SOURCE_USER_AGENT } from "@/server/pipeline/config";
import { reddit } from "@/sources/reddit";
import { searchGoogleThreads } from "@/sources/reddit-google";
import { isEnabled } from "@/sources/registry";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import {
  cacheable,
  DAILY_SEARCH_LIMIT,
  findThreads,
  threadTerms,
  withBudget,
  type ThreadsView,
} from "./google-threads";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * On only when the founder switches it on (GOOGLE_THREADS_ENABLED=1), the vendor's SERP zone is
 * named (BRIGHTDATA_SERP_ZONE), and Reddit collection itself is on with its token: the search runs
 * through the same vendor account and the same pinned host.
 */
export function googleThreadsEnabled(env: Env = process.env): boolean {
  return (
    env.GOOGLE_THREADS_ENABLED === "1" &&
    /^[a-z0-9_]{1,64}$/i.test(env.BRIGHTDATA_SERP_ZONE ?? "") &&
    Boolean(env.BRIGHTDATA_API_TOKEN) &&
    isEnabled(reddit, env)
  );
}

const DAY_SECONDS = 86_400;
/** The usage ledger's name for Google searches through the Reddit vendor. */
const SERP_SOURCE = "reddit_serp";

/**
 * A product's threads, cached a day per product and term list. The hard ceiling on spend is the
 * daily budget each search reserves in the database (DAILY_SEARCH_LIMIT), not the cache. A result
 * where most searches failed throws inside, so it is never cached as an answer.
 */
const cachedThreads = unstable_cache(
  async (productId: string, terms: string[]): Promise<ThreadsView> => {
    const vendorFetch = createSourceFetch(reddit);
    const deps = {
      fetch: vendorFetch,
      token: process.env.BRIGHTDATA_API_TOKEN ?? "",
      zone: process.env.BRIGHTDATA_SERP_ZONE ?? "",
      userAgent: SOURCE_USER_AGENT,
    };
    const admin = createSupabaseAdminClient();
    const day = new Date().toISOString().slice(0, 10);
    const reserve = async () => {
      const r = await admin.rpc("consume_budget", {
        p_product_id: productId,
        p_source: SERP_SOURCE,
        p_day: day,
        p_units: 1,
        p_limit: DAILY_SEARCH_LIMIT,
      });
      if (r.error) throw Object.assign(new Error("Budget read failed"), { name: "BudgetError" });
      return r.data === true;
    };
    const view = await findThreads(
      terms,
      withBudget(reserve, (term) => searchGoogleThreads(deps, term)),
    );
    // Not cached: the next view tries again, inside the same daily budget.
    if (!cacheable(view))
      throw Object.assign(new Error("Too many searches failed"), { name: "ThreadsFailed" });
    return view;
  },
  ["google-threads-v1"],
  { revalidate: DAY_SECONDS },
);

export async function loadThreads(
  productId: string,
  terms: readonly string[],
): Promise<ThreadsView> {
  if (!googleThreadsEnabled()) return { kind: "off" };
  const picked = threadTerms(terms);
  if (picked.length === 0) return { kind: "no_terms" };
  try {
    return await cachedThreads(productId, picked);
  } catch (error) {
    console.error(`[threads] ${error instanceof Error ? error.name : "UnknownError"}`);
    return { kind: "failed" };
  }
}
