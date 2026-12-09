import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withRole } from "./harness";

/**
 * Migration `ai_audit_run_questions` (docs/TASKS.md G10; docs/research/peec-gap.md). Each run of a
 * claimed audit also keeps, per question, whether the brand was named and its place in the answer:
 * `ai_audit_runs.per_question`, entries `{ i, named, position }`. No question text, no answer text,
 * no brand names: `i` is the question's place in the audit's own list. Same access as the run.
 */

const ALICE = "00000000-0000-4000-8000-0000000000a1";
const BOB = "00000000-0000-4000-8000-0000000000b2";
const NOW = "2026-12-08T12:00:00Z";

let db: PGlite;
const asService = <T>(fn: () => Promise<T>) => withRole(db, "service_role", null, fn);
const asAlice = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", ALICE, fn);
const asBob = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", BOB, fn);

async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await db.query<T>(sql, params)).rows;
}
async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await rows<T>(sql, params))[0] as T;
}

const QUESTIONS = Array.from({ length: 10 }, (_, i) => `Which invoicing tool fits case ${i}?`);
const q = (answered: boolean, brands: string[]) => ({
  question: "text that must not be copied",
  answered,
  brands,
  youNamed: brands.includes("Ledgerly"),
  citations: 0,
  sources: [],
});
const report = (perQuestion: unknown[]) => ({
  engine: "test-engine",
  runDate: "2026-12-08",
  note: "AI answers vary.",
  brand: "Ledgerly",
  questionCount: 10,
  answered: 3,
  brandNamedIn: 2,
  brands: [{ name: "Ledgerly", answers: 2, isYou: true }],
  perQuestion,
  sources: [],
});

let n = 0;
async function claimedAudit(owner: string, result: unknown): Promise<string> {
  n += 1;
  const made = await asService(() =>
    one<{ token: string }>(
      "select * from public.create_ai_audit($1, $2, $3, $4, $5, 99, 99, 999)",
      [`https://q${n}.example.test/`, `q${n}.example.test`, `q${n}@example.test`, `ip-${n}`, NOW],
    ),
  );
  await asService(() =>
    db.query(
      `update public.ai_audits set brand = 'Ledgerly', questions = $2, status = 'done',
              result = $3, run_at = $4 where token = $1`,
      [made.token, JSON.stringify(QUESTIONS), JSON.stringify(result), NOW],
    ),
  );
  await asService(() =>
    one("select public.claim_ai_audit($1, $2, $3) as r", [made.token, owner, NOW]),
  );
  return (
    await one<{ id: string }>("select id from public.ai_audits where token = $1", [made.token])
  ).id;
}

const insertRun = (audit: string, owner: string, perQuestion?: unknown, asked = 9) =>
  db.query(
    perQuestion === undefined
      ? `insert into public.ai_audit_runs (audit_id, owner_id, run_at, trigger, questions_asked,
           questions_where_named, brand_counts) values ($1, $2, '2026-12-15T06:00:00Z', 'weekly', $3, 1, '[]')`
      : `insert into public.ai_audit_runs (audit_id, owner_id, run_at, trigger, questions_asked,
           questions_where_named, brand_counts, per_question)
         values ($1, $2, '2026-12-15T06:00:00Z', 'weekly', $3, 1, '[]', $4)`,
    perQuestion === undefined
      ? [audit, owner, asked]
      : [audit, owner, asked, JSON.stringify(perQuestion)],
  );

beforeAll(async () => {
  db = await createDb();
  await db.query(
    "insert into auth.users (id, email) values ($1, 'alice@example.test'), ($2, 'bob@example.test')",
    [ALICE, BOB],
  );
});
afterAll(async () => {
  await db.close();
});

describe("per_question", () => {
  it("defaults to an empty list, so a run without it is still valid", async () => {
    const audit = await claimedAudit(ALICE, report([]));
    await asService(() => insertRun(audit, ALICE));
    const r = await one<{ per_question: unknown }>(
      "select per_question from public.ai_audit_runs where trigger = 'weekly' and audit_id = $1",
      [audit],
    );
    expect(r.per_question).toEqual([]);
  });

  it("accepts entries of the fixed shape", async () => {
    const audit = await claimedAudit(ALICE, report([]));
    await asService(() =>
      insertRun(
        audit,
        ALICE,
        [
          { i: 0, named: true, position: 2 },
          { i: 3, named: false, position: null },
          { i: 4, named: true, position: null },
        ],
        3,
      ),
    );
  });

  it("refuses anything else: extra keys, bad places, duplicates, too many", async () => {
    const audit = await claimedAudit(ALICE, report([]));
    const bad: [string, unknown][] = [
      ["not a list", { i: 0 }],
      ["an extra key (text)", [{ i: 0, named: true, position: 1, text: "words" }]],
      ["a missing key", [{ i: 0, named: true }]],
      ["an index below 0", [{ i: -1, named: true, position: 1 }]],
      ["an index above 14", [{ i: 15, named: true, position: 1 }]],
      ["a text index", [{ i: "0", named: true, position: 1 }]],
      ["a fractional index", [{ i: 1.5, named: true, position: 1 }]],
      ["named not a boolean", [{ i: 0, named: "yes", position: 1 }]],
      ["a position of 0", [{ i: 0, named: true, position: 0 }]],
      ["a position above 6", [{ i: 0, named: true, position: 7 }]],
      ["a position on an unnamed question", [{ i: 0, named: false, position: 1 }]],
      [
        "the same question twice",
        [
          { i: 0, named: true, position: 1 },
          { i: 0, named: false, position: null },
        ],
      ],
      [
        "more entries than questions asked",
        [
          { i: 0, named: true, position: 1 },
          { i: 1, named: true, position: 1 },
          { i: 2, named: true, position: 1 },
        ],
      ],
    ];
    for (const [label, value] of bad) {
      await expect(
        asService(() => insertRun(audit, ALICE, value, 2)),
        label,
      ).rejects.toThrow();
    }
  });
});

describe("the claim run", () => {
  it("records, per answered question, whether you were named and your place", async () => {
    const audit = await claimedAudit(
      ALICE,
      report([
        q(true, ["Xero", "Ledgerly"]),
        q(false, []),
        q(true, ["Xero", "Paybook"]),
        q(true, ["Ledgerly"]),
      ]),
    );
    const run = await one<{ per_question: unknown }>(
      "select per_question from public.ai_audit_runs where audit_id = $1 and trigger = 'claim'",
      [audit],
    );
    expect(run.per_question).toEqual([
      { i: 0, named: true, position: 2 },
      { i: 2, named: false, position: null },
      { i: 3, named: true, position: 1 },
    ]);
    expect(JSON.stringify(run.per_question)).not.toContain("must not be copied");
  });

  it("names you with no place when your brand fell below the listed brands", async () => {
    const audit = await claimedAudit(
      ALICE,
      report([
        { ...q(true, ["A", "B", "C", "D", "E", "F"]), youNamed: true },
        q(true, ["Ledgerly"]),
        q(true, ["Ledgerly"]),
      ]),
    );
    const run = await one<{ per_question: unknown }>(
      "select per_question from public.ai_audit_runs where audit_id = $1 and trigger = 'claim'",
      [audit],
    );
    expect(run.per_question).toEqual([
      { i: 0, named: true, position: null },
      { i: 1, named: true, position: 1 },
      { i: 2, named: true, position: 1 },
    ]);
  });

  it("never fails the claim for a report with no per-question list", async () => {
    for (const perQuestion of [undefined, []]) {
      const result = { ...report([]), perQuestion };
      const audit = await claimedAudit(ALICE, result);
      const run = await one<{ per_question: unknown[] }>(
        "select per_question from public.ai_audit_runs where audit_id = $1",
        [audit],
      );
      expect(run.per_question).toEqual([]);
    }
  });
});

describe("access", () => {
  it("lets the owner read it and no one else", async () => {
    const audit = await claimedAudit(ALICE, report([q(true, ["Ledgerly"])]));
    const mine = await asAlice(() =>
      rows("select per_question from public.ai_audit_runs where audit_id = $1", [audit]),
    );
    expect(mine).toHaveLength(1);
    expect(
      await asBob(() => rows("select 1 from public.ai_audit_runs where audit_id = $1", [audit])),
    ).toHaveLength(0);
  });

  it("is not writable by the owner or anon", async () => {
    const audit = await claimedAudit(ALICE, report([]));
    await expect(asAlice(() => insertRun(audit, ALICE, []))).rejects.toThrow();
    await expect(
      asAlice(() => db.query("update public.ai_audit_runs set per_question = '[]'")),
    ).rejects.toThrow();
  });
});

describe("the shape check", () => {
  it("answers false, never an error, for input that is not a list", async () => {
    for (const v of ['{"i":0}', '"x"', "5", "null", "true"]) {
      const r = await asService(() =>
        one<{ ok: boolean | null }>("select public.ai_audit_run_questions_ok($1::jsonb, 5) as ok", [
          v,
        ]),
      );
      expect(r.ok, v).toBe(false);
    }
  });
});
