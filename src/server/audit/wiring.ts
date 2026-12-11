import "server-only";
import { unstable_cache } from "next/cache";
import { createResendMailer } from "@/server/email/mailer";
import { createAuditLlmFromEnv, createLlmFromEnv } from "@/server/llm";
import { startOfUtcDay } from "@/server/llm/llm";
import { createSupabaseUsageStore } from "@/server/llm/supabase-usage";
import { fetchOwnSite } from "@/server/net/own-site";
import { ipHash } from "@/server/privacy/removal-server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSourceFetch } from "@/server/net/source-fetch";
import { SOURCE_USER_AGENT } from "@/server/pipeline/config";
import { countRecentMentions, hackernews } from "@/sources/hackernews";
import { checkSite, type SiteCheckOutcome } from "./site-check";
import { createClaudeEngine } from "./claude-engine";
import { auditDailyUsd, auditEnabled } from "./config";
import type { AnswerEngine, AuditStore } from "./ports";
import { createSupabaseAuditStore } from "./supabase-audit";
import type { RunDeps } from "./run";

/**
 * The audit's dependencies. The engine is Claude with Anthropic's web search (the founder's choice,
 * 6 Dec 2026): Anthropic is already a processor and api.anthropic.com already allowed, so there is no
 * new host. It needs ANTHROPIC_API_KEY; without it the engine is null and the pages say the audit is
 * not open. Nothing runs until AI_AUDIT_ENABLED is 1.
 */
export function answerEngine(): AnswerEngine | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  return createClaudeEngine(createAuditLlmFromEnv());
}

/** False once the audit has spent its own daily dollars, when AI_AUDIT_DAILY_USD sets any. */
async function auditMaySpend(): Promise<boolean> {
  const limit = auditDailyUsd();
  if (limit === null) return true;
  const now = new Date();
  const spent = await createSupabaseUsageStore(createSupabaseAdminClient()).usageSince(
    null,
    startOfUtcDay(now),
    "audit",
  );
  return spent.costUsd < limit;
}

/**
 * The cheap check for the marketing header's link: the switch is on and a model key is set. It builds
 * no client and reads no database, so a bad spending cap or a missing service key can never take the
 * whole marketing site down; the page and its actions keep the full `auditOpen()`.
 */
export function auditLinkOpen(env: Record<string, string | undefined> = process.env): boolean {
  try {
    return auditEnabled(env) && Boolean(env.ANTHROPIC_API_KEY);
  } catch {
    return false;
  }
}

/** True only when the switch is on and an engine exists. */
export const auditOpen = (): boolean => auditEnabled() && answerEngine() !== null;

export const auditStore = (): AuditStore => createSupabaseAuditStore(createSupabaseAdminClient());

export function auditIpHash(ip: string, now: Date): string {
  // The same keyed, per-day hash as the removal form's rate limit (docs/PLAN.md 12.5).
  return ipHash(ip, now);
}

/** What a run needs, or null while the audit is closed. */
export function createRunDeps(appUrl: string): RunDeps | null {
  const engine = answerEngine();
  if (!engine || !auditEnabled()) return null;
  let mailer: RunDeps["mailer"] = null;
  try {
    mailer = createResendMailer();
  } catch {
    mailer = null;
  }
  return {
    engine,
    llm: createLlmFromEnv(),
    store: auditStore(),
    mailer,
    clock: { now: () => new Date() },
    nowMs: () => Date.now(),
    appUrl,
    maySpend: auditMaySpend,
  };
}

/** The reader the question writer uses: the visitor's own site through fetchOwnSite(). */
export const siteReader = () => ({ fetchPage: fetchOwnSite, now: () => Date.now() });

/** The report's email form: the same mailer as the run's, or null when email is not set up. */
export function auditMailer(): RunDeps["mailer"] {
  try {
    return createResendMailer();
  } catch {
    return null;
  }
}

/** How long the free report keeps its site check and count before asking again. */
const REPORT_CACHE_SECONDS = 6 * 60 * 60;

/**
 * The count behind the report's mentions line (leads.ts): Hacker News only, through that source's
 * own safeFetch (its hosts, its kill switch), asking for a count and no posts. Cached for 6 hours by
 * brand list and day, so reloading a report (or another report naming the same brands) repeats no
 * request, and free visitors cannot use up the search quota the paid feed relies on.
 */
const cachedCount = unstable_cache(
  async (terms: string[], sinceDay: string) => {
    const found = await countRecentMentions(
      createSourceFetch(hackernews),
      SOURCE_USER_AGENT,
      terms,
      new Date(sinceDay),
    );
    // A failure is thrown, which unstable_cache does not keep: the next view tries again.
    if (!found) throw new UncachedFailure();
    return found;
  },
  ["audit-report-waiting"],
  { revalidate: REPORT_CACHE_SECONDS },
);

export function countWaiting(terms: string[], since: Date) {
  return cachedCount(terms, since.toISOString().slice(0, 10)).catch(() => null);
}

class UncachedFailure extends Error {
  override name = "UncachedFailure";
}

/**
 * The own-site checks for the free report, on the audit's own site only (fetchOwnSite), cached for
 * 6 hours by address, so a reloaded report never fetches the site again.
 */
const cachedSiteCheck = unstable_cache(
  async (siteUrl: string) => {
    const outcome = await checkSite(siteUrl, { fetchPage: fetchOwnSite });
    // An unreachable site is not kept: the next view checks again.
    if (outcome.kind !== "checked") throw new UncachedFailure();
    return outcome;
  },
  ["audit-report-site-check"],
  { revalidate: REPORT_CACHE_SECONDS },
);

export const reportSiteCheck = (siteUrl: string): Promise<SiteCheckOutcome | null> =>
  cachedSiteCheck(siteUrl).catch(() => null);
