import type {
  AnswerEngine,
  AuditRow,
  AuditStore,
  CachedAnswer,
  ClaimResult,
  CreateResult,
  EngineAnswer,
} from "./ports";
import { CLAIMED_AUDITS_PER_ACCOUNT } from "./claim-flow";
import { type AuditReport, domainsOnly } from "./rules";

/** An engine that answers from a function, recording every question it was asked. */
export class FakeEngine implements AnswerEngine {
  readonly asked: string[] = [];
  constructor(
    readonly id: string,
    private readonly answer: (
      question: string,
      index: number,
      signal?: AbortSignal,
    ) => EngineAnswer | Promise<EngineAnswer>,
  ) {}
  async ask(question: string, signal?: AbortSignal): Promise<EngineAnswer> {
    const index = this.asked.length;
    this.asked.push(question);
    return this.answer(question, index, signal);
  }
}

/** The audit store in memory (limits are the database's job and are tested there). */
export class MemoryAuditStore implements AuditStore {
  readonly rows = new Map<string, AuditRow>();
  readonly owners = new Map<string, string>();
  readonly cache = new Map<string, CachedAnswer & { engine: string }>();
  private seq = 0;

  async create(input: Parameters<AuditStore["create"]>[0]): Promise<CreateResult> {
    this.seq += 1;
    const token = String(this.seq).padStart(64, "0");
    this.rows.set(token, {
      id: `id-${this.seq}`,
      token,
      url: input.url,
      domain: input.domain,
      email: input.email,
      brand: null,
      status: "draft",
      questions: [],
      result: null,
      runAt: null,
      createdAt: input.now,
      claimedAt: null,
      ownerId: null,
    });
    return { status: "ok", token };
  }
  async load(token: string) {
    return this.rows.get(token) ?? null;
  }
  emailsToday = new Map<string, number>();
  async setEmail(token: string, email: string, _now: Date, limit: number) {
    const clean = email.trim().toLowerCase();
    if (clean.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) return "invalid" as const;
    const row = this.rows.get(token);
    if (!row || row.claimedAt) return "not_found" as const;
    if (row.email) return "already" as const;
    const n = this.emailsToday.get(clean) ?? 0;
    if (n >= limit) return "email_limit" as const;
    this.emailsToday.set(clean, n + 1);
    this.rows.set(token, { ...row, email: clean });
    return "ok" as const;
  }
  async saveDraft(token: string, draft: { brand: string; questions: string[] }) {
    const row = this.rows.get(token);
    if (row) this.rows.set(token, { ...row, ...draft });
  }
  async claim(token: string, brand: string, questions: string[], now: Date) {
    const row = this.rows.get(token);
    if (!row || row.status !== "draft") return false;
    this.rows.set(token, { ...row, status: "running", brand, questions, runAt: now });
    return true;
  }
  async finish(token: string, report: AuditReport, now: Date) {
    const row = this.rows.get(token);
    if (!row || row.status !== "running") return false;
    this.rows.set(token, { ...row, status: "done", result: report, runAt: now });
    return true;
  }
  async fail(token: string) {
    const row = this.rows.get(token);
    if (!row || row.status !== "running") return false;
    this.rows.set(token, { ...row, status: "failed" });
    return true;
  }
  async claimForAccount(token: string, userId: string, now: Date): Promise<ClaimResult> {
    const row = this.rows.get(token);
    const owner = this.owners.get(token);
    // As claim_ai_audit: an unclaimed audit past its 30 days is gone.
    const expired = !owner && row && now.getTime() >= row.createdAt.getTime() + 30 * 86_400_000;
    if (!row || expired) return "not_found";
    if (owner === userId) return "already_yours";
    if (owner) return "taken";
    if (row.status !== "done") return "not_ready";
    // As claim_ai_audit: a sources list that is there but malformed is not ready to keep.
    const sources = (row.result as { sources?: unknown } | null)?.sources;
    if (
      sources !== undefined &&
      (!Array.isArray(sources) ||
        sources.some((s) => typeof s !== "object" || s === null || Array.isArray(s)))
    )
      return "not_ready";
    if ([...this.owners.values()].filter((o) => o === userId).length >= CLAIMED_AUDITS_PER_ACCOUNT)
      return "limit";
    this.owners.set(token, userId);
    // As claim_ai_audit: cited domains only, no page paths.
    const result = row.result ? domainsOnly(row.result) : row.result;
    this.rows.set(token, { ...row, email: null, result, claimedAt: now, ownerId: userId });
    return "claimed";
  }
  async remove(token: string) {
    // As supabase-audit.ts: the link never deletes a claimed audit.
    if (this.owners.has(token)) return false;
    return this.rows.delete(token);
  }
  /** The owner's delete (owned.ts): by id, only their own. */
  removeOwned(id: string, userId: string) {
    for (const [token, row] of this.rows)
      if (row.id === id && this.owners.get(token) === userId) {
        this.rows.delete(token);
        this.owners.delete(token);
        return true;
      }
    return false;
  }
  async cacheGet(hashes: string[], engine: string, since: Date) {
    const out = new Map<string, CachedAnswer>();
    for (const hash of hashes) {
      const hit = this.cache.get(`${engine}:${hash}`);
      if (hit && hit.askedAt >= since) out.set(hash, hit);
    }
    return out;
  }
  async cachePut(
    engine: string,
    entries: { hash: string; brands: string[]; citations: string[]; askedAt: Date }[],
  ) {
    for (const e of entries)
      this.cache.set(`${engine}:${e.hash}`, {
        engine,
        brands: e.brands,
        citations: e.citations,
        askedAt: e.askedAt,
      });
  }
}
