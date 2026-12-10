import type { AuditReport } from "./rules";

/**
 * Ports of the free audit. The engine is Claude with web search (`claude-engine.ts`); everything
 * else depends on this shape, never on a vendor.
 */

export interface EngineAnswer {
  /** The answer's text. Read for brand names, never stored. */
  text: string;
  /** Links the engine cited. Shown to the reader, never fetched. */
  citations: string[];
}

export interface AnswerEngine {
  /** A short stable name (it is part of the cache key and shown on the report). */
  readonly id: string;
  /**
   * One buyer question, asked as a plain search. Throws when the engine fails. The signal fires when
   * the run's time budget for this question is spent; an adapter passes it to its HTTP client.
   */
  ask(question: string, signal?: AbortSignal): Promise<EngineAnswer>;
}

export type AuditStatus = "draft" | "running" | "done" | "failed";

export interface AuditRow {
  /** The row id: the owner deletes a claimed audit by it through their own client (RLS). */
  id: string;
  token: string;
  url: string;
  domain: string;
  /** The visitor's email; null once the audit is claimed into an account (PAID-FIX F1). */
  email: string | null;
  brand: string | null;
  status: AuditStatus;
  questions: string[];
  result: AuditReport | null;
  runAt: Date | null;
  createdAt: Date;
  /** When the audit was carried into an account, or null while it is anonymous. */
  claimedAt: Date | null;
  /** The account the audit was claimed into. Server only: compared, never rendered. */
  ownerId: string | null;
}

/** What claim_ai_audit answers (supabase/migrations/20261208090000_ai_audit_claim.sql). */
export type ClaimResult =
  "claimed" | "already_yours" | "taken" | "not_found" | "not_ready" | "limit";

export type SetEmailResult = "ok" | "invalid" | "not_found" | "already" | "email_limit";

export type CreateResult =
  { status: "ok"; token: string } | { status: "ip_limit" | "email_limit" | "global_limit" };

export interface CachedAnswer {
  brands: string[];
  citations: string[];
  askedAt: Date;
}

export interface AuditStore {
  create(input: {
    url: string;
    domain: string;
    /** Null when the visitor gave none (optional since 10 Dec 2026, migration audit_conversion_tiers). */
    email: string | null;
    ipHash: string;
    now: Date;
    limits: { ip: number; email: number; global: number };
  }): Promise<CreateResult>;
  load(token: string): Promise<AuditRow | null>;
  /**
   * set_ai_audit_email: adds the visitor's email to an unclaimed audit that has none, once, under
   * the per-email daily limit.
   */
  setEmail(token: string, email: string, now: Date, emailLimit: number): Promise<SetEmailResult>;
  /** The questions and brand written for a draft audit (the visitor may change them). */
  saveDraft(token: string, draft: { brand: string; questions: string[] }): Promise<void>;
  /** draft to running, once: true only for the call that made the change. */
  claim(token: string, brand: string, questions: string[], now: Date): Promise<boolean>;
  /** running to done. False when the audit is gone or no longer running (deleted mid-run). */
  finish(token: string, report: AuditReport, now: Date): Promise<boolean>;
  /** running to failed. False when it was not running. */
  fail(token: string): Promise<boolean>;
  /** Carry a finished audit into the account of the signed-in user, once. */
  claimForAccount(token: string, userId: string, now: Date): Promise<ClaimResult>;
  /**
   * The link holder deletes an unclaimed audit now. Never a claimed one: only its owner deletes
   * that, through their own client (owned.ts).
   */
  remove(token: string): Promise<boolean>;
  cacheGet(hashes: string[], engine: string, since: Date): Promise<Map<string, CachedAnswer>>;
  cachePut(
    engine: string,
    entries: { hash: string; brands: string[]; citations: string[]; askedAt: Date }[],
  ): Promise<void>;
}
