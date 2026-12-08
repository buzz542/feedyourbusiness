import type { NewRun, QueuedRun, RecheckCandidate, RecheckStore, SubmittedItem } from "./recheck";

export interface MemoryItem {
  queueId: string;
  auditId: string;
  ownerId: string;
  trigger: "first_paid" | "weekly";
  dueDay: string;
  status: "queued" | "submitted" | "done" | "failed" | "expired" | "skipped";
  batchId: string | null;
  reservationId: string | null;
  submittedAt: Date | null;
  brand: string;
  domain: string;
  questions: string[];
}

/** The re-run queue and run history in memory. The database's rules are tested in tests/db. */
export class MemoryRecheckStore implements RecheckStore {
  readonly items: MemoryItem[] = [];
  readonly runs: NewRun[] = [];
  candidateRows: RecheckCandidate[] = [];
  /** Owners whose subscription is active; others are refused by `enqueue`. */
  active = new Set<string>();
  private seq = 0;

  add(item: Partial<MemoryItem> & Pick<MemoryItem, "ownerId">): MemoryItem {
    this.seq += 1;
    const full: MemoryItem = {
      queueId: `q-${this.seq}`,
      auditId: `audit-${item.ownerId}`,
      trigger: "weekly",
      dueDay: "2026-12-08",
      status: "queued",
      batchId: null,
      reservationId: null,
      submittedAt: null,
      brand: "Ledgerly",
      domain: "ledgerly.example",
      questions: Array.from({ length: 10 }, (_, i) => `Which invoicing tool fits case ${i}?`),
      ...item,
    };
    this.items.push(full);
    return full;
  }

  async candidates() {
    return this.candidateRows;
  }
  async enqueue(ownerId: string, trigger: "first_paid" | "weekly", day: string) {
    if (!this.active.has(ownerId)) return "not_active" as const;
    if (this.items.some((i) => i.ownerId === ownerId && i.dueDay === day)) return "exists" as const;
    this.add({ ownerId, trigger, dueDay: day });
    return "queued" as const;
  }
  async tidy() {
    return 0;
  }
  async ready(_now: Date, limit: number): Promise<QueuedRun[]> {
    return this.items
      .filter((i) => i.status === "queued")
      .sort((a, b) => Number(b.trigger === "first_paid") - Number(a.trigger === "first_paid"))
      .slice(0, limit)
      .map((i) => ({
        queueId: i.queueId,
        auditId: i.auditId,
        ownerId: i.ownerId,
        trigger: i.trigger,
        brand: i.brand,
        domain: i.domain,
        questions: i.questions,
      }));
  }
  async markSubmitted(items: { queueId: string; reservationId: string }[], now: Date) {
    for (const m of items) {
      const i = this.items.find((x) => x.queueId === m.queueId)!;
      i.status = "submitted";
      i.reservationId = m.reservationId;
      i.submittedAt = now;
    }
  }
  async setBatch(queueIds: string[], batchId: string) {
    for (const id of queueIds) this.items.find((x) => x.queueId === id)!.batchId = batchId;
  }
  async release(queueIds: string[]) {
    for (const id of queueIds) {
      const i = this.items.find((x) => x.queueId === id)!;
      if (i.status === "submitted" && i.batchId === null) {
        i.status = "queued";
        i.reservationId = null;
        i.submittedAt = null;
      }
    }
  }
  async submitted(): Promise<SubmittedItem[]> {
    return this.items
      .filter((i) => i.status === "submitted" && i.batchId !== null)
      .map((i) => ({
        queueId: i.queueId,
        auditId: i.auditId,
        ownerId: i.ownerId,
        trigger: i.trigger,
        brand: i.brand,
        domain: i.domain,
        batchId: i.batchId!,
        reservationId: i.reservationId,
        submittedAt: i.submittedAt!,
      }));
  }
  async settled(queueId: string) {
    this.items.find((x) => x.queueId === queueId)!.reservationId = null;
  }
  async finish(queueId: string, status: "done" | "failed" | "expired") {
    this.items.find((x) => x.queueId === queueId)!.status = status;
  }
  async insertRun(run: NewRun) {
    if (this.runs.some((r) => r.queueId === run.queueId)) return false;
    this.runs.push(run);
    return true;
  }
}
