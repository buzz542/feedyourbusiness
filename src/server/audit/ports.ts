import type { AuditReport } from "./rules";

/**
 * Ports of the free audit. The engine is whatever AI search service the founder picks (it costs
 * money, so it is not chosen yet); everything else depends on this shape, never on a vendor.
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
  token: string;
  url: string;
  domain: string;
  email: string;
  brand: string | null;
  status: AuditStatus;
  questions: string[];
  result: AuditReport | null;
  runAt: Date | null;
  createdAt: Date;
}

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
    email: string;
    ipHash: string;
    now: Date;
    limits: { ip: number; email: number; global: number };
  }): Promise<CreateResult>;
  load(token: string): Promise<AuditRow | null>;
  /** The questions and brand written for a draft audit (the visitor may change them). */
  saveDraft(token: string, draft: { brand: string; questions: string[] }): Promise<void>;
  /** draft to running, once: true only for the call that made the change. */
  claim(token: string, brand: string, questions: string[], now: Date): Promise<boolean>;
  /** running to done. False when the audit is gone or no longer running (deleted mid-run). */
  finish(token: string, report: AuditReport, now: Date): Promise<boolean>;
  /** running to failed. False when it was not running. */
  fail(token: string): Promise<boolean>;
  /** The visitor deletes their audit now. */
  remove(token: string): Promise<boolean>;
  cacheGet(hashes: string[], engine: string, since: Date): Promise<Map<string, CachedAnswer>>;
  cachePut(
    engine: string,
    entries: { hash: string; brands: string[]; citations: string[]; askedAt: Date }[],
  ): Promise<void>;
}
