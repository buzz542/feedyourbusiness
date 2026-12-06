import "server-only";
import { createResendMailer } from "@/server/email/mailer";
import { createLlmFromEnv } from "@/server/llm";
import { fetchOwnSite } from "@/server/net/own-site";
import { ipHash } from "@/server/privacy/removal-server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { auditEnabled } from "./config";
import type { AnswerEngine, AuditStore } from "./ports";
import { createSupabaseAuditStore } from "./supabase-audit";
import type { RunDeps } from "./run";

/**
 * The audit's dependencies. The engine is the one open choice: it is an AI search service that
 * charges per question, and the founder has not picked one. Until an adapter is wired here and
 * AI_AUDIT_ENABLED is 1, `answerEngine()` returns null and the pages say the audit is not open.
 * No vendor is named, called or allowed in code yet (`src/server/net/hosts.ts` has no engine host).
 */
export function answerEngine(): AnswerEngine | null {
  return null;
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
  };
}

/** The reader the question writer uses: the visitor's own site through fetchOwnSite(). */
export const siteReader = () => ({ fetchPage: fetchOwnSite, now: () => Date.now() });
