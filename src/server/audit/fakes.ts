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
import type { AuditReport } from "./rules";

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
    });
    return { status: "ok", token };
  }
  async load(token: string) {
    return this.rows.get(token) ?? null;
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
    if (!row) return "not_found";
    const owner = this.owners.get(token);
    if (owner === userId) return "already_yours";
    if (owner) return "taken";
    if (row.status !== "done") return "not_ready";
    if ([...this.owners.values()].filter((o) => o === userId).length >= CLAIMED_AUDITS_PER_ACCOUNT)
      return "limit";
    this.owners.set(token, userId);
    this.rows.set(token, { ...row, email: null, claimedAt: now });
    return "claimed";
  }
  async remove(token: string) {
    return this.rows.delete(token);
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
