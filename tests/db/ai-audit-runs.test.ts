import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withRole } from "./harness";

/**
 * Migration `ai_audit_runs` (docs/TASKS.md G5; docs/PLAN.md 6.9). The history of a claimed audit's
 * re-runs, and the bookkeeping for the weekly batch:
 * - ai_audit_runs: one row per run, with the counts and brand names only, never answer text. Kept
 *   52 weeks, deleted with the audit and the account. Only its owner reads; only the service role
 *   writes, and it can only insert (a failed run never deletes history).
 * - ai_audit_run_queue: the pending and finished batch items. Server only. One item per user per
 *   day (idempotent). Weekly items only for owners whose subscription is active.
 * - claim_ai_audit records the first run (trigger 'claim') from the claimed report.
 */

const ALICE = "00000000-0000-4000-8000-0000000000a1";
const BOB = "00000000-0000-4000-8000-0000000000b2";
const CARA = "00000000-0000-4000-8000-0000000000c3";
const NOW = "2026-12-08T12:00:00Z";

let db: PGlite;
const asService = <T>(fn: () => Promise<T>) => withRole(db, "service_role", null, fn);
const asAnon = <T>(fn: () => Promise<T>) => withRole(db, "anon", null, fn);
const asAlice = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", ALICE, fn);
const asBob = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", BOB, fn);

async function rows<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}

const QUESTIONS = Array.from({ length: 10 }, (_, i) => `Which invoicing tool fits case ${i}?`);
const report = (over: Record<string, unknown> = {}) => ({
  engine: "test-engine",
  runDate: "2026-12-08",
  note: "AI answers vary.",
  brand: "Ledgerly",
  questionCount: 10,
  answered: 8,
  brandNamedIn: 2,
  brands: [
    { name: "Xero", answers: 5, isYou: false },
    { name: "Ledgerly", answers: 2, isYou: true },
  ],
  perQuestion: [],
  sources: [],
  ...over,
});

let n = 0;
async function claimedAudit(
  owner: string,
  over: Record<string, unknown> = {},
  claimAt = NOW,
): Promise<string> {
  n += 1;
  const made = await asService(() =>
    one<{ token: string }>(
      "select * from public.create_ai_audit($1, $2, $3, $4, $5, 99, 99, 999)",
      [
        `https://run${n}.example.test/`,
        `run${n}.example.test`,
        `v${n}@example.test`,
        `ip-${n}`,
        NOW,
      ],
    ),
  );
  await asService(() =>
    db.query(
      `update public.ai_audits set brand = 'Ledgerly', questions = $2, status = 'done',
              result = $3, run_at = $4 where token = $1`,
      [made.token, JSON.stringify(QUESTIONS), JSON.stringify(report(over)), NOW],
    ),
  );
  const claimed = await asService(() =>
    one<{ r: string }>("select public.claim_ai_audit($1, $2, $3) as r", [
      made.token,
      owner,
      claimAt,
    ]),
  );
  expect(claimed.r).toBe("claimed");
  return (
    await one<{ id: string }>("select id from public.ai_audits where token = $1", [made.token])
  ).id;
}

const insertRun = (audit: string, owner: string, over: Record<string, unknown> = {}) => {
  const v = {
    run_at: "2026-12-15T06:00:00Z",
    trigger: "weekly",
    asked: 9,
    named: 3,
    brands: [{ name: "Xero", answers: 6, isYou: false }],
    ...over,
  };
  return db.query(
    `insert into public.ai_audit_runs (audit_id, owner_id, run_at, trigger, questions_asked,
       questions_where_named, brand_counts) values ($1, $2, $3, $4, $5, $6, $7)`,
    [audit, owner, v.run_at, v.trigger, v.asked, v.named, JSON.stringify(v.brands)],
  );
};

/** As the webhook writes it: an entitled status comes with a paid plan (the Founder plan, 'pro'). */
const setStatus = (user: string, status: string) =>
  asService(() =>
    db.query(
      `update public.profiles set subscription_status = $2,
         plan = case when $2 in ('trialing', 'active') then 'pro' else 'none' end where id = $1`,
      [user, status],
    ),
  );

beforeAll(async () => {
  db = await createDb();
  await db.query(
    "insert into auth.users (id, email) values ($1, 'alice@example.test'), ($2, 'bob@example.test'), ($3, 'cara@example.test')",
    [ALICE, BOB, CARA],
  );
});
afterAll(async () => {
  await db.close();
});

describe("claim_ai_audit records the first run", () => {
  it("writes a 'claim' run from the report: counts and brand names only", async () => {
    const audit = await claimedAudit(ALICE);
    const run = await one<{
      trigger: string;
      questions_asked: number;
      questions_where_named: number;
      brand_counts: unknown;
      owner_id: string;
      run_at: string;
    }>("select * from public.ai_audit_runs where audit_id = $1", [audit]);
    expect(run.trigger).toBe("claim");
    expect(run.owner_id).toBe(ALICE);
    expect(run.questions_asked).toBe(8);
    expect(run.questions_where_named).toBe(2);
    expect(run.brand_counts).toEqual([
      { name: "Xero", answers: 5, isYou: false },
      { name: "Ledgerly", answers: 2, isYou: true },
    ]);
    expect(new Date(run.run_at).toISOString()).toBe("2026-12-08T12:00:00.000Z");
  });

  it("never fails the claim for a report with odd brand entries, and keeps only the clean ones", async () => {
    const audit = await claimedAudit(ALICE, {
      brands: [
        "Xero",
        { name: "", answers: 1, isYou: false },
        { name: "Ok", answers: "many", isYou: false },
        { name: "Too many", answers: 99, isYou: false },
        { name: "Fine", answers: 3, isYou: false, text: "an answer" },
      ],
    });
    const run = await one<{ brand_counts: unknown[] }>(
      "select brand_counts from public.ai_audit_runs where audit_id = $1",
      [audit],
    );
    expect(run.brand_counts).toEqual([{ name: "Fine", answers: 3, isYou: false }]);
  });

  it("writes no run for a report with no answers, and the claim still succeeds", async () => {
    const audit = await claimedAudit(ALICE, { answered: 0, brandNamedIn: 0, brands: [] });
    expect(
      await rows("select 1 from public.ai_audit_runs where audit_id = $1", [audit]),
    ).toHaveLength(0);
  });
});

describe("ai_audit_runs", () => {
  it("accepts a run and holds counts and brand names in a fixed shape", async () => {
    const audit = await claimedAudit(ALICE);
    await asService(() => insertRun(audit, ALICE));
    const bad: [string, Record<string, unknown>][] = [
      ["an unknown trigger", { trigger: "daily" }],
      ["zero questions", { asked: 0, brands: [] }],
      ["more than 15 questions", { asked: 16, named: 1, brands: [] }],
      ["more named than asked", { asked: 5, named: 6, brands: [] }],
      [
        "a brand count above the questions asked",
        { asked: 5, named: 1, brands: [{ name: "X", answers: 6, isYou: false }] },
      ],
      [
        "an extra key (answer text)",
        { brands: [{ name: "X", answers: 1, isYou: false, text: "words" }] },
      ],
      ["a missing isYou", { brands: [{ name: "X", answers: 1 }] }],
      [
        "a name over 80 characters",
        { brands: [{ name: "x".repeat(81), answers: 1, isYou: false }] },
      ],
      ["an empty name", { brands: [{ name: "", answers: 1, isYou: false }] }],
      ["a negative count", { brands: [{ name: "X", answers: -1, isYou: false }] }],
      ["a fractional count", { brands: [{ name: "X", answers: 1.5, isYou: false }] }],
      [
        "more than 30 brands",
        {
          brands: Array.from({ length: 31 }, (_, i) => ({
            name: `B${i}`,
            answers: 1,
            isYou: false,
          })),
        },
      ],
      ["brands that are not a list", { brands: { name: "X" } }],
    ];
    for (const [label, over] of bad) {
      await expect(
        asService(() => insertRun(audit, ALICE, over)),
        label,
      ).rejects.toThrow();
    }
  });

  it("holds one claim run per audit", async () => {
    const audit = await claimedAudit(ALICE);
    await expect(asService(() => insertRun(audit, ALICE, { trigger: "claim" }))).rejects.toThrow();
  });

  it("the owner reads their own runs and nobody else's; anon reads nothing", async () => {
    const a = await claimedAudit(ALICE);
    const b = await claimedAudit(BOB);
    await asService(() => insertRun(a, ALICE));
    await asService(() => insertRun(b, BOB));
    const mine = await asAlice(() =>
      rows<{ owner_id: string }>("select owner_id from public.ai_audit_runs"),
    );
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((r) => r.owner_id === ALICE)).toBe(true);
    const bobs = await asBob(() =>
      rows<{ owner_id: string }>("select owner_id from public.ai_audit_runs"),
    );
    expect(bobs.every((r) => r.owner_id === BOB)).toBe(true);
    await expect(asAnon(() => rows("select * from public.ai_audit_runs"))).rejects.toThrow();
  });

  it("no API user writes: not insert, update or delete, even on their own rows", async () => {
    const audit = await claimedAudit(ALICE);
    await expect(asAlice(() => insertRun(audit, ALICE))).rejects.toThrow();
    await expect(
      asAlice(() => db.query("update public.ai_audit_runs set questions_asked = 1")),
    ).rejects.toThrow();
    await expect(asAlice(() => db.query("delete from public.ai_audit_runs"))).rejects.toThrow();
    await expect(asAnon(() => insertRun(audit, ALICE))).rejects.toThrow();
  });

  it("even the service role cannot update or delete a run: history is append-only", async () => {
    const audit = await claimedAudit(ALICE);
    await asService(() => insertRun(audit, ALICE));
    await expect(
      asService(() =>
        db.query("update public.ai_audit_runs set questions_asked = 1 where audit_id = $1", [
          audit,
        ]),
      ),
    ).rejects.toThrow();
    await expect(
      asService(() => db.query("delete from public.ai_audit_runs where audit_id = $1", [audit])),
    ).rejects.toThrow();
    expect(
      await rows("select 1 from public.ai_audit_runs where audit_id = $1", [audit]),
    ).toHaveLength(2);
  });

  it("goes when the owner deletes the audit, and when the account is deleted", async () => {
    const a = await claimedAudit(CARA);
    await asService(() => insertRun(a, CARA));
    await withRole(db, "authenticated", CARA, () =>
      db.query("delete from public.ai_audits where id = $1", [a]),
    );
    expect(await rows("select 1 from public.ai_audit_runs where audit_id = $1", [a])).toHaveLength(
      0,
    );

    const b = await claimedAudit(CARA);
    await asService(() => insertRun(b, CARA));
    await db.query("delete from auth.users where id = $1", [CARA]);
    expect(
      await rows("select 1 from public.ai_audit_runs where owner_id = $1", [CARA]),
    ).toHaveLength(0);
    await db.query("insert into auth.users (id, email) values ($1, 'cara@example.test')", [CARA]);
  });
});

describe("ai_audit_runs_purge: 52 weeks", () => {
  it("deletes runs older than 52 weeks and keeps newer ones; service role only", async () => {
    const audit = await claimedAudit(BOB);
    await asService(() => insertRun(audit, BOB, { run_at: "2025-11-20T06:00:00Z" }));
    await asService(() => insertRun(audit, BOB, { run_at: "2025-12-20T06:00:00Z" }));
    const deleted = await asService(() =>
      one<{ r: number }>("select public.ai_audit_runs_purge($1) as r", ["2026-12-08T06:00:00Z"]),
    );
    expect(deleted.r).toBeGreaterThanOrEqual(1);
    const left = await rows<{ run_at: string }>(
      "select run_at from public.ai_audit_runs where audit_id = $1 order by run_at",
      [audit],
    );
    expect(left.map((r) => new Date(r.run_at).toISOString().slice(0, 10))).toEqual(
      expect.arrayContaining(["2025-12-20"]),
    );
    expect(left.map((r) => new Date(r.run_at).toISOString().slice(0, 10))).not.toContain(
      "2025-11-20",
    );
    await expect(asAlice(() => one("select public.ai_audit_runs_purge(now())"))).rejects.toThrow();
    await expect(asAnon(() => one("select public.ai_audit_runs_purge(now())"))).rejects.toThrow();
  });
});

describe("ai_audit_run_queue", () => {
  it("is server only: no API role reads or writes it", async () => {
    const audit = await claimedAudit(ALICE);
    await asService(() =>
      db.query(
        "insert into public.ai_audit_run_queue (audit_id, owner_id, trigger, due_day) values ($1, $2, 'weekly', '2026-12-09')",
        [audit, ALICE],
      ),
    );
    await expect(asAlice(() => rows("select * from public.ai_audit_run_queue"))).rejects.toThrow();
    await expect(asAnon(() => rows("select * from public.ai_audit_run_queue"))).rejects.toThrow();
    await expect(
      asAlice(() =>
        db.query(
          "insert into public.ai_audit_run_queue (audit_id, owner_id, trigger, due_day) values ($1, $2, 'weekly', '2026-12-10')",
          [audit, ALICE],
        ),
      ),
    ).rejects.toThrow();
  });

  it("holds one item per user per day, and only known triggers, statuses and batch ids", async () => {
    const audit = await claimedAudit(BOB);
    const ins = (over: {
      trigger?: string;
      day?: string;
      status?: string;
      batch?: string | null;
    }) =>
      asService(() =>
        db.query(
          `insert into public.ai_audit_run_queue (audit_id, owner_id, trigger, due_day, status, batch_id)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            audit,
            BOB,
            over.trigger ?? "weekly",
            over.day ?? "2026-12-20",
            over.status ?? "queued",
            over.batch ?? null,
          ],
        ),
      );
    await ins({});
    await expect(ins({ trigger: "first_paid" })).rejects.toThrow();
    await expect(ins({ day: "2026-12-21", trigger: "claim" })).rejects.toThrow();
    await expect(ins({ day: "2026-12-21", status: "running" })).rejects.toThrow();
    await expect(ins({ day: "2026-12-21", batch: "not a batch id" })).rejects.toThrow();
    await ins({ day: "2026-12-21", status: "submitted", batch: "msgbatch_01AbCdEfGh" });
  });

  it("the service role may update it but not delete from it", async () => {
    const audit = await claimedAudit(BOB);
    await asService(() =>
      db.query(
        "insert into public.ai_audit_run_queue (audit_id, owner_id, trigger, due_day) values ($1, $2, 'weekly', '2026-12-25')",
        [audit, BOB],
      ),
    );
    await asService(() =>
      db.query("update public.ai_audit_run_queue set status = 'failed' where audit_id = $1", [
        audit,
      ]),
    );
    await expect(
      asService(() =>
        db.query("delete from public.ai_audit_run_queue where audit_id = $1", [audit]),
      ),
    ).rejects.toThrow();
  });
});

describe("enqueue_ai_audit_recheck", () => {
  const enqueue = (owner: string, trigger: string, day: string) =>
    asService(() =>
      one<{ r: string }>("select public.enqueue_ai_audit_recheck($1, $2, $3::date) as r", [
        owner,
        trigger,
        day,
      ]),
    ).then((x) => x.r);
  const OWNER = "00000000-0000-4000-8000-0000000000d4";

  it("queues the owner's latest claimed audit once a day, only while the subscription is active", async () => {
    await db.query("insert into auth.users (id, email) values ($1, 'dee@example.test')", [OWNER]);
    expect(await enqueue(OWNER, "weekly", "2026-12-09")).toBe("no_audit");
    const first = await claimedAudit(OWNER);
    const second = await claimedAudit(OWNER, {}, "2026-12-08T13:00:00Z");
    for (const status of ["trialing", "past_due", "canceled", "unpaid", "paused", "incomplete"]) {
      await setStatus(OWNER, status);
      expect(await enqueue(OWNER, "weekly", "2026-12-09"), status).toBe("not_active");
    }
    await setStatus(OWNER, "active");
    expect(await enqueue(OWNER, "weekly", "2026-12-09")).toBe("queued");
    expect(await enqueue(OWNER, "weekly", "2026-12-09")).toBe("exists");
    expect(await enqueue(OWNER, "first_paid", "2026-12-09")).toBe("exists");
    const q = await one<{ audit_id: string; trigger: string }>(
      "select audit_id, trigger from public.ai_audit_run_queue where owner_id = $1 and due_day = '2026-12-09'",
      [OWNER],
    );
    expect(q.audit_id).toBe(second);
    expect(q.audit_id).not.toBe(first);
    expect(q.trigger).toBe("weekly");
    expect(await enqueue(OWNER, "first_paid", "2026-12-10")).toBe("queued");
    await expect(enqueue(OWNER, "claim", "2026-12-11")).rejects.toThrow();
  });

  it("is for the server only", async () => {
    await expect(
      asAlice(() =>
        one("select public.enqueue_ai_audit_recheck($1, 'weekly', '2026-12-09')", [ALICE]),
      ),
    ).rejects.toThrow();
  });
});

describe("ai_audit_recheck_candidates", () => {
  const E = "00000000-0000-4000-8000-0000000000e5";
  const F = "00000000-0000-4000-8000-0000000000f6";
  const candidates = () =>
    asService(() =>
      rows<{
        audit_id: string;
        owner_id: string;
        last_run_at: string | null;
        last_attempt_at: string | null;
        failed_streak: number;
        open_item: boolean;
      }>("select * from public.ai_audit_recheck_candidates()"),
    );

  it("lists the latest claimed audit of each active owner with their run and attempt history", async () => {
    await db.query(
      "insert into auth.users (id, email) values ($1, 'eve@example.test'), ($2, 'fay@example.test')",
      [E, F],
    );
    const eAudit = await claimedAudit(E);
    await claimedAudit(F);
    await setStatus(E, "active");
    await setStatus(F, "canceled");
    await asService(() => insertRun(eAudit, E, { run_at: "2026-12-01T06:00:00Z" }));
    const q = (day: string, status: string, created: string) =>
      asService(() =>
        db.query(
          "insert into public.ai_audit_run_queue (audit_id, owner_id, trigger, due_day, status, created_at) values ($1, $2, 'weekly', $3, $4, $5)",
          [eAudit, E, day, status, created],
        ),
      );
    await q("2026-12-02", "done", "2026-12-02T06:00:00Z");
    await q("2026-12-09", "failed", "2026-12-09T06:00:00Z");
    await q("2026-12-16", "expired", "2026-12-16T06:00:00Z");
    await q("2026-12-23", "queued", "2026-12-23T06:00:00Z");
    const list = await candidates();
    expect(list.map((c) => c.owner_id)).toContain(E);
    expect(list.map((c) => c.owner_id)).not.toContain(F);
    const mine = list.find((c) => c.owner_id === E)!;
    expect(mine.audit_id).toBe(eAudit);
    expect(new Date(mine.last_run_at!).toISOString()).toBe("2026-12-08T12:00:00.000Z");
    expect(new Date(mine.last_attempt_at!).toISOString()).toBe("2026-12-23T06:00:00.000Z");
    expect(mine.failed_streak).toBe(2);
    expect(mine.open_item).toBe(true);
  });

  it("is for the server only", async () => {
    await expect(
      asAlice(() => rows("select * from public.ai_audit_recheck_candidates()")),
    ).rejects.toThrow();
  });
});

describe("ai_audit_queue_ready and ai_audit_queue_tidy", () => {
  const G = "00000000-0000-4000-8000-000000000a07";
  const H = "00000000-0000-4000-8000-000000000b08";
  const I = "00000000-0000-4000-8000-000000000c09";

  it("hands out queued items of active owners, first_paid first, and skips owners no longer active", async () => {
    await db.query(
      "insert into auth.users (id, email) values ($1, 'gus@example.test'), ($2, 'hal@example.test')",
      [G, H],
    );
    const gA = await claimedAudit(G);
    const hA = await claimedAudit(H);
    await setStatus(G, "active");
    await setStatus(H, "active");
    const add = (audit: string, owner: string, trigger: string, day: string, created: string) =>
      asService(() =>
        db.query(
          "insert into public.ai_audit_run_queue (audit_id, owner_id, trigger, due_day, created_at) values ($1, $2, $3, $4, $5)",
          [audit, owner, trigger, day, created],
        ),
      );
    await add(gA, G, "weekly", "2027-01-05", "2027-01-05T06:00:00Z");
    await add(hA, H, "first_paid", "2027-01-05", "2027-01-05T07:00:00Z");
    await setStatus(G, "canceled");
    await setStatus(H, "active");
    const ready = await asService(() =>
      rows<{
        queue_id: string;
        owner_id: string;
        trigger: string;
        brand: string;
        questions: string[];
      }>("select * from public.ai_audit_queue_ready($1, 10)", ["2027-01-05T08:00:00Z"]),
    );
    const mine = ready.filter((r) => [G, H].includes(r.owner_id));
    expect(mine.map((r) => r.owner_id)).toEqual([H]);
    expect(mine[0]!.trigger).toBe("first_paid");
    expect(mine[0]!.brand).toBe("Ledgerly");
    expect(mine[0]!.questions).toHaveLength(10);
    const skipped = await one<{ status: string }>(
      "select status from public.ai_audit_run_queue where owner_id = $1 and due_day = '2027-01-05'",
      [G],
    );
    expect(skipped.status).toBe("skipped");
  });

  it("tidy fails old queued items and stuck submissions and expires old batches, leaving runs alone", async () => {
    await db.query("insert into auth.users (id, email) values ($1, 'ivy@example.test')", [I]);
    const audit = await claimedAudit(I);
    await setStatus(I, "active");
    const add = (day: string, status: string, created: string, batch: string | null) =>
      asService(() =>
        db.query(
          `insert into public.ai_audit_run_queue (audit_id, owner_id, trigger, due_day, status, created_at, submitted_at, batch_id)
           values ($1, $2, 'weekly', $3, $4, $5, case when $4 = 'queued' then null else $5::timestamptz end, $6)`,
          [audit, I, day, status, created, batch],
        ),
      );
    await add("2027-02-01", "queued", "2027-02-01T06:00:00Z", null);
    await add("2027-02-02", "submitted", "2027-02-02T06:00:00Z", null);
    await add("2027-02-03", "submitted", "2027-02-03T06:00:00Z", "msgbatch_01Old");
    await add("2027-02-09", "submitted", "2027-02-09T05:00:00Z", "msgbatch_01Fresh");
    const runsBefore = await rows("select 1 from public.ai_audit_runs");
    const done = await asService(() =>
      one<{ r: number }>("select public.ai_audit_queue_tidy($1) as r", ["2027-02-09T06:00:00Z"]),
    );
    expect(done.r).toBeGreaterThanOrEqual(3);
    const st = await rows<{ due_day: string; status: string }>(
      "select due_day::text, status from public.ai_audit_run_queue where owner_id = $1 and due_day >= '2027-02-01' order by due_day",
      [I],
    );
    expect(st.map((s) => s.status)).toEqual(["failed", "failed", "expired", "submitted"]);
    expect(await rows("select 1 from public.ai_audit_runs")).toHaveLength(runsBefore.length);
  });
});
