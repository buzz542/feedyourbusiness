import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withRole } from "./harness";

/**
 * Migration `audit_conversion_tiers` (the founder's brief, 10 Dec 2026):
 * - profiles.plan takes the four paid tiers: starter, pro (the Founder plan, name kept), growth, agency.
 * - events takes audit_started, audit_completed and fix_unlock_clicked, recorded with no user through
 *   record_public_event and its daily cap; trial_started stays a user event.
 * - An unclaimed audit may have no email (email is optional to see results). create_ai_audit skips the
 *   per-email limit when there is none. set_ai_audit_email adds one later, once, under the same limit.
 * - The weekly re-run of a claimed audit is for plans with Get found only, never Starter.
 */

const ALICE = "00000000-0000-4000-8000-0000000000a1";
const BOB = "00000000-0000-4000-8000-0000000000b2";
const NOW = "2026-12-10T12:00:00Z";

let db: PGlite;
async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0] as T;
}
const asService = <T>(fn: () => Promise<T>) => withRole(db, "service_role", null, fn);
const asAnon = <T>(fn: () => Promise<T>) => withRole(db, "anon", null, fn);
const asUser = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", ALICE, fn);

let n = 0;
const create = (email: string | null, ip = `ip-${++n}`) =>
  asService(() =>
    one<{ status: string; token: string | null }>(
      "select * from public.create_ai_audit($1, $2, $3, $4, $5, 3, 2, 40)",
      [`https://site${n}.example.test/`, `site${n}.example.test`, email, ip, NOW],
    ),
  );
const setEmail = (token: string, email: string, limit = 2) =>
  asService(() =>
    one<{ r: string }>("select public.set_ai_audit_email($1, $2, $3, $4) as r", [
      token,
      email,
      NOW,
      limit,
    ]),
  );

beforeAll(async () => {
  db = await createDb();
  await db.query("insert into auth.users (id) values ($1), ($2)", [ALICE, BOB]);
});
afterAll(() => db.close());

describe("plan tiers on profiles", () => {
  it("accepts every tier and still refuses an unknown one", async () => {
    for (const plan of ["none", "starter", "pro", "growth", "agency"]) {
      await db.query("update public.profiles set plan = $1 where id = $2", [plan, ALICE]);
    }
    await expect(
      db.query("update public.profiles set plan = 'platinum' where id = $1", [ALICE]),
    ).rejects.toThrow(/check constraint/);
  });

  it("lets apply_billing_patch set a tier", async () => {
    await asService(() =>
      db.query("select public.apply_billing_patch($1, $2, $3::jsonb)", [
        BOB,
        NOW,
        JSON.stringify({ plan: "starter", subscription_status: "trialing" }),
      ]),
    );
    expect(
      (await one<{ plan: string }>("select plan from public.profiles where id = $1", [BOB])).plan,
    ).toBe("starter");
  });

  it("never lets a user change their own plan", async () => {
    await expect(
      asUser(() => db.query("update public.profiles set plan = 'agency' where id = $1", [ALICE])),
    ).rejects.toThrow();
  });
});

describe("the audit and trial events", () => {
  const record = (name: string, props = "{}") =>
    asService(() =>
      one<{ r: boolean }>("select public.record_public_event($1, $2::jsonb, $3, 5000) as r", [
        name,
        props,
        NOW,
      ]),
    );

  it("records the three audit events with no user", async () => {
    expect((await record("audit_started")).r).toBe(true);
    expect((await record("audit_completed")).r).toBe(true);
    expect((await record("fix_unlock_clicked", '{"placement":"locked_fixes"}')).r).toBe(true);
    const { c } = await one<{ c: number }>(
      "select count(*)::int as c from public.events where user_id is null and name in ('audit_started','audit_completed','fix_unlock_clicked')",
    );
    expect(c).toBe(3);
  });

  it("keeps trial_started a user event, never a public one", async () => {
    await expect(record("trial_started")).rejects.toThrow(/not a public event/);
    await asService(() =>
      db.query(
        "insert into public.events (user_id, name, props) values ($1, 'trial_started', $2)",
        [ALICE, '{"plan":"starter"}'],
      ),
    );
  });

  it("stops each audit event at the daily cap", async () => {
    const capped = await asService(() =>
      one<{ r: boolean }>(
        "select public.record_public_event('audit_started', '{}'::jsonb, $1, 1) as r",
        [NOW],
      ),
    );
    expect(capped.r).toBe(false);
  });

  it("gives anon nothing", async () => {
    await expect(
      asAnon(() => one("select public.record_public_event('audit_started','{}'::jsonb, now(), 9)")),
    ).rejects.toThrow();
  });
});

describe("an audit without an email", () => {
  it("is made with no email and counts against the IP and site limits only", async () => {
    const ip = "ip-shared";
    for (let i = 0; i < 3; i += 1) expect((await create(null, ip)).status).toBe("ok");
    expect((await create(null, ip)).status).toBe("ip_limit");
    const { c } = await one<{ c: number }>(
      "select count(*)::int as c from public.ai_audit_counters where scope = 'email' and day = '2026-12-10'",
    );
    expect(c).toBe(0);
  });

  it("still keeps the 30 days and the IP hash", async () => {
    const made = await create(null);
    const row = await one<{ email: string | null; ip_hash: string | null; delete_after: string }>(
      "select email, ip_hash, delete_after from public.ai_audits where token = $1",
      [made.token],
    );
    expect(row.email).toBeNull();
    expect(row.ip_hash).not.toBeNull();
    expect(row.delete_after).not.toBeNull();
  });

  it("refuses an unclaimed audit with no IP hash, as before", async () => {
    await expect(
      asService(() =>
        db.query(
          "insert into public.ai_audits (token, url, domain, email, ip_hash, created_at, delete_after) values ('t1', 'u', 'd', null, null, now(), now() + interval '1 day')",
        ),
      ),
    ).rejects.toThrow(/ai_audits_retention/);
  });

  it("takes an email later, once, and counts it against the per-email limit", async () => {
    const a = await create(null);
    const b = await create(null);
    const c = await create(null);
    expect((await setEmail(a.token!, " Person@Example.test ")).r).toBe("ok");
    expect(
      (
        await one<{ email: string }>("select email from public.ai_audits where token = $1", [
          a.token,
        ])
      ).email,
    ).toBe("person@example.test");
    expect((await setEmail(a.token!, "other@example.test")).r).toBe("already");
    expect((await setEmail(b.token!, "person@example.test")).r).toBe("ok");
    expect((await setEmail(c.token!, "person@example.test")).r).toBe("email_limit");
  });

  it("refuses a bad email and an unknown token", async () => {
    const a = await create(null);
    expect((await setEmail(a.token!, "not an email")).r).toBe("invalid");
    expect((await setEmail("f".repeat(64), "x@example.test")).r).toBe("not_found");
  });

  it("is server only", async () => {
    const a = await create(null);
    for (const as of [asAnon, asUser]) {
      await expect(
        as(() =>
          one("select public.set_ai_audit_email($1, 'x@example.test', now(), 2)", [a.token]),
        ),
      ).rejects.toThrow();
    }
  });
});

describe("the weekly re-run is for plans with Get found", () => {
  const QUESTIONS = Array.from({ length: 10 }, (_, i) => `Which invoicing tool fits case ${i}?`);
  const REPORT = {
    engine: "test-engine",
    runDate: "2026-12-10",
    note: "AI answers vary.",
    brand: "Ledgerly",
    questionCount: 10,
    answered: 8,
    brandNamedIn: 2,
    brands: [{ name: "Ledgerly", answers: 2, isYou: true }],
    perQuestion: [],
    sources: [],
  };
  const claimDone = async (owner: string) => {
    const made = await create("owner@example.test");
    await asService(() =>
      db.query(
        `update public.ai_audits set brand = 'Ledgerly', questions = $2, status = 'done',
           result = $3, run_at = $4 where token = $1`,
        [made.token, JSON.stringify(QUESTIONS), JSON.stringify(REPORT), NOW],
      ),
    );
    const claimed = await asService(() =>
      one<{ r: string }>("select public.claim_ai_audit($1, $2, $3) as r", [made.token, owner, NOW]),
    );
    expect(claimed.r).toBe("claimed");
  };

  it("never enqueues or lists a Starter owner, and still does a Founder one", async () => {
    await claimDone(ALICE);
    await claimDone(BOB);
    await db.query(
      "update public.profiles set subscription_status = 'active', plan = 'starter' where id = $1",
      [ALICE],
    );
    await db.query(
      "update public.profiles set subscription_status = 'active', plan = 'pro' where id = $1",
      [BOB],
    );
    const owners = await asService(() =>
      db.query<{ owner_id: string }>("select owner_id from public.ai_audit_recheck_candidates()"),
    );
    expect(owners.rows.map((r) => r.owner_id)).toEqual([BOB]);
    const enqueue = (owner: string) =>
      asService(() =>
        one<{ r: string }>(
          "select public.enqueue_ai_audit_recheck($1, 'weekly', '2026-12-10') as r",
          [owner],
        ),
      );
    expect((await enqueue(ALICE)).r).toBe("not_active");
    expect((await enqueue(BOB)).r).toBe("queued");
  });

  it("skips a queued item when the owner moves down to Starter", async () => {
    await db.query("update public.profiles set plan = 'starter' where id = $1", [BOB]);
    const ready = await asService(() =>
      db.query("select * from public.ai_audit_queue_ready($1, 10)", [NOW]),
    );
    expect(ready.rows).toHaveLength(0);
    const { status } = await one<{ status: string }>(
      "select status from public.ai_audit_run_queue where owner_id = $1",
      [BOB],
    );
    expect(status).toBe("skipped");
  });
});

describe("set_ai_audit_email negative cases", () => {
  it("answers not_found for an audit past its 30 days", async () => {
    const made = await create(null);
    const later = await asService(() =>
      one<{ r: string }>(
        "select public.set_ai_audit_email($1, 'late@example.test', '2027-02-01T00:00:00Z', 2) as r",
        [made.token],
      ),
    );
    expect(later.r).toBe("not_found");
  });
});
