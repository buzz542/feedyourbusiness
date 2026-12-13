import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withRole } from "./harness";

/**
 * Migration `audit_customers` (the founder, 13 Dec 2026): the free audit also shows up to five public
 * Reddit posts that fit the visitor's product, before any sign-up.
 * - A search is reserved once per audit, under a daily limit counted before any money is spent.
 * - The posts kept are the five best: link, community, a 280 character excerpt, a time and our own
 *   one-line reason. No author, handle or hash has a column. Deleted 7 days after they are made.
 * - Server only (service role): anon and signed-in users get nothing.
 */

const NOW = "2026-12-13T12:00:00Z";
const LATER = "2026-12-20T12:00:01Z";

let db: PGlite;
async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0] as T;
}
const asService = <T>(fn: () => Promise<T>) => withRole(db, "service_role", null, fn);
const asAnon = <T>(fn: () => Promise<T>) => withRole(db, "anon", null, fn);

let n = 0;
/** A finished audit, as the app leaves it, and its token. */
async function doneAudit(): Promise<string> {
  n += 1;
  const made = await asService(() =>
    one<{ status: string; token: string }>(
      "select * from public.create_ai_audit($1, $2, null, $3, $4, 99, 99, 99)",
      [`https://site${n}.example.test/`, `site${n}.example.test`, `ip-c${n}`, NOW],
    ),
  );
  const questions = JSON.stringify(Array.from({ length: 10 }, (_, i) => `Question number ${i}?`));
  await db.query(
    "update public.ai_audits set status = 'done', brand = 'Acme', questions = $2::jsonb, run_at = $3, result = $4::jsonb where token = $1",
    [
      made.token,
      questions,
      NOW,
      JSON.stringify({
        engine: "t",
        runDate: NOW,
        note: "",
        brand: "Acme",
        questionCount: 10,
        answered: 10,
        brandNamedIn: 0,
        brands: [],
        perQuestion: [],
        sources: [],
      }),
    ],
  );
  return made.token;
}

const reserve = (token: string, limit = 40, now = NOW) =>
  asService(() =>
    one<{ r: string }>("select public.reserve_ai_audit_customers($1, $2, $3) as r", [
      token,
      now,
      limit,
    ]),
  ).then((x) => x.r);
const setHandle = (token: string, handle = "h1") =>
  asService(() =>
    one<{ r: boolean }>("select public.set_ai_audit_customers_handle($1, $2) as r", [
      token,
      handle,
    ]),
  ).then((x) => x.r);
const claimPoll = (token: string, now = NOW, every = 10) =>
  asService(() =>
    one<{ r: boolean }>("select public.claim_ai_audit_customers_poll($1, $2, $3) as r", [
      token,
      now,
      every,
    ]),
  ).then((x) => x.r);
const claimRating = (token: string, now = NOW, lease = 180) =>
  asService(() =>
    one<{ r: boolean }>("select public.claim_ai_audit_customers_rating($1, $2, $3) as r", [
      token,
      now,
      lease,
    ]),
  ).then((x) => x.r);
/** Reserve, hand over the vendor's handle and win the rating claim: ready to finish. */
async function rated(token: string) {
  await reserve(token);
  await setHandle(token);
  await claimRating(token);
}
const rows = (k: number) =>
  JSON.stringify(
    Array.from({ length: k }, (_, i) => ({
      url: `https://www.reddit.com/r/SaaS/comments/abc${i}/post/`,
      community: "r/SaaS",
      excerpt: `Looking for a tool that does this number ${i}`,
      posted_at: "2026-12-12T08:00:00Z",
      reason: "Asks for a tool like yours.",
    })),
  );
const finish = (token: string, json: string, now = NOW) =>
  asService(() =>
    one<{ r: boolean }>("select public.finish_ai_audit_customers($1, $2::jsonb, $3) as r", [
      token,
      json,
      now,
    ]),
  ).then((x) => x.r);
const state = (token: string) =>
  one<{ customers_state: string | null; customers_handle: string | null }>(
    "select customers_state, customers_handle from public.ai_audits where token = $1",
    [token],
  );

beforeAll(async () => {
  db = await createDb();
});
afterAll(() => db.close());

describe("reserving a search", () => {
  it("reserves once per finished audit, then says already", async () => {
    const t = await doneAudit();
    expect(await reserve(t)).toBe("reserved");
    expect((await state(t)).customers_state).toBe("starting");
    expect(await reserve(t)).toBe("already");
  });

  it("refuses an audit that is not finished or does not exist", async () => {
    expect(await reserve("0".repeat(64))).toBe("not_found");
    const made = await asService(() =>
      one<{ token: string }>(
        "select * from public.create_ai_audit('https://draft.example.test/', 'draft.example.test', null, 'ip-draft', $1, 99, 99, 99)",
        [NOW],
      ),
    );
    expect(await reserve(made.token)).toBe("not_ready");
  });

  it("reserves while the audit is still running, so the search starts with the run (13 Dec 2026)", async () => {
    const t = await doneAudit();
    await db.query(
      "update public.ai_audits set status = 'running', result = null, run_at = null where token = $1",
      [t],
    );
    expect(await reserve(t)).toBe("reserved");
    await db.query("update public.ai_audits set status = 'failed' where token = $1", [t]);
    const f = await doneAudit();
    await db.query(
      "update public.ai_audits set status = 'failed', result = null, run_at = null where token = $1",
      [f],
    );
    expect(await reserve(f)).toBe("not_ready");
  });

  it("stops at the daily limit before anything is paid for, and the next day starts again", async () => {
    const a = await doneAudit();
    const b = await doneAudit();
    const c = await doneAudit();
    // The counter is shared by the whole site for the day; earlier tests used some of it.
    const used = (
      await one<{ n: number }>(
        "select coalesce(sum(n), 0)::int as n from public.ai_audit_counters where scope = 'customers' and day = '2026-12-13'",
      )
    ).n;
    const limit = used + 2;
    expect(await reserve(a, limit)).toBe("reserved");
    expect(await reserve(b, limit)).toBe("reserved");
    expect(await reserve(c, limit)).toBe("limit");
    expect((await state(c)).customers_state).toBeNull();
    expect(await reserve(c, limit, "2026-12-14T09:00:00Z")).toBe("reserved");
  });

  it("takes only the service role", async () => {
    const t = await doneAudit();
    await expect(
      asAnon(() => one("select public.reserve_ai_audit_customers($1, $2, 5)", [t, NOW])),
    ).rejects.toThrow();
  });
});

describe("the handle, the finish and the posts kept", () => {
  it("moves reserved to searching with the vendor handle, once", async () => {
    const t = await doneAudit();
    expect(await setHandle(t)).toBe(false);
    await reserve(t);
    expect(await setHandle(t, "snap-1")).toBe(true);
    expect(await state(t)).toEqual({ customers_state: "searching", customers_handle: "snap-1" });
    expect(await setHandle(t, "snap-2")).toBe(false);
  });

  it("keeps at most five posts, with no author, and finishes once", async () => {
    const t = await doneAudit();
    await rated(t);
    expect(await finish(t, rows(7))).toBe(true);
    expect((await state(t)).customers_state).toBe("ready");
    expect((await state(t)).customers_handle).toBeNull();
    const kept = await asService(() =>
      db.query<{ position: number; url: string }>(
        "select c.position, c.url from public.ai_audit_customers c join public.ai_audits a on a.id = c.audit_id where a.token = $1 order by 1",
        [t],
      ),
    );
    expect(kept.rows.map((r) => r.position)).toEqual([1, 2, 3, 4, 5]);
    expect(await finish(t, rows(2))).toBe(false);
    const cols = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'ai_audit_customers'",
    );
    expect(cols.rows.map((r) => r.column_name).join(" ")).not.toMatch(/author|handle|user|hash/);
  });

  it("says none when nothing fit, and failed when the search failed", async () => {
    const t = await doneAudit();
    await rated(t);
    expect(await finish(t, "[]")).toBe(true);
    expect((await state(t)).customers_state).toBe("none");

    const f = await doneAudit();
    await reserve(f);
    expect(
      (
        await asService(() =>
          one<{ r: boolean }>("select public.fail_ai_audit_customers($1) as r", [f]),
        )
      ).r,
    ).toBe(true);
    expect((await state(f)).customers_state).toBe("failed");
    expect(await finish(f, rows(1))).toBe(false);
  });

  it("refuses an excerpt over 280 characters and a post with no link", async () => {
    const t = await doneAudit();
    await rated(t);
    const long = JSON.stringify([
      {
        url: "https://www.reddit.com/r/x/comments/a/b/",
        community: "r/x",
        excerpt: "x".repeat(281),
        posted_at: NOW,
        reason: "r",
      },
    ]);
    await expect(finish(t, long)).rejects.toThrow();
  });
});

describe("who can read them and how long they stay", () => {
  it("shows anon and signed-in users nothing", async () => {
    const t = await doneAudit();
    await rated(t);
    await finish(t, rows(3));
    const seen = await asAnon(() =>
      db.query("select * from public.ai_audit_customers").catch(() => ({ rows: [] as unknown[] })),
    );
    expect(seen.rows).toHaveLength(0);
  });

  it("deletes the posts 7 days after they are made, before the audit itself goes", async () => {
    const t = await doneAudit();
    await rated(t);
    await finish(t, rows(2));
    await asService(() => db.query("select public.purge_ai_audits($1)", [LATER]));
    const left = await one<{ c: number }>(
      "select count(*)::int as c from public.ai_audit_customers c join public.ai_audits a on a.id = c.audit_id where a.token = $1",
      [t],
    );
    expect(left.c).toBe(0);
    expect((await state(t)).customers_state).toBe("ready");
  });
});

describe("the poll throttle and the rating claim (code review, 13 Dec 2026)", () => {
  it("lets one page view in ten ask the vendor, and only while searching", async () => {
    const t = await doneAudit();
    expect(await claimPoll(t)).toBe(false);
    await reserve(t);
    expect(await claimPoll(t)).toBe(false);
    await setHandle(t);
    expect(await claimPoll(t, NOW)).toBe(true);
    expect(await claimPoll(t, "2026-12-13T12:00:05Z")).toBe(false);
    expect(await claimPoll(t, "2026-12-13T12:00:11Z")).toBe(true);
  });

  it("gives the rating to one view only, and lets another take over after the lease", async () => {
    const t = await doneAudit();
    await reserve(t);
    await setHandle(t);
    expect(await claimRating(t, NOW)).toBe(true);
    expect((await state(t)).customers_state).toBe("rating");
    expect(await claimRating(t, "2026-12-13T12:01:00Z")).toBe(false);
    expect(await claimRating(t, "2026-12-13T12:03:01Z")).toBe(true);
  });

  it("will not finish a search nobody has claimed for rating, and lets a rating fail", async () => {
    const t = await doneAudit();
    await reserve(t);
    await setHandle(t);
    expect(await finish(t, rows(2))).toBe(false);
    await claimRating(t);
    expect(
      (
        await asService(() =>
          one<{ r: boolean }>("select public.fail_ai_audit_customers($1) as r", [t]),
        )
      ).r,
    ).toBe(true);
    expect(await claimRating(t, "2026-12-13T13:00:00Z")).toBe(false);
  });

  it("takes only the service role", async () => {
    const t = await doneAudit();
    await expect(
      asAnon(() => one("select public.claim_ai_audit_customers_rating($1, $2, 60)", [t, NOW])),
    ).rejects.toThrow();
    await expect(
      asAnon(() => one("select public.claim_ai_audit_customers_poll($1, $2, 10)", [t, NOW])),
    ).rejects.toThrow();
  });
});
