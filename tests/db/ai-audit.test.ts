import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withRole } from "./harness";

/**
 * Migration `ai_audit` (the founder's brief, 6 Dec 2026, "Who does AI recommend?"):
 * - ai_audits holds one free audit: the site URL, the visitor's email, the questions, the finished
 *   report. Server only: anon and signed-in users get nothing, the token is the key.
 * - create_ai_audit limits by IP hash, by email and for the whole site per UTC day, under one lock.
 * - A report keeps no engine answers, only brands and cited links. Questions: 10 to 15 when run.
 * - Everything is deleted after 30 days; the answer cache after 7. purge_ai_audits does it.
 */

let db: PGlite;
const NOW = "2026-12-06T12:00:00Z";

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0] as T;
}
const asService = <T>(fn: () => Promise<T>) => withRole(db, "service_role", null, fn);
const asAnon = <T>(fn: () => Promise<T>) => withRole(db, "anon", null, fn);
const asUser = <T>(fn: () => Promise<T>) =>
  withRole(db, "authenticated", "00000000-0000-4000-8000-0000000000a1", fn);

let n = 0;
const create = (
  over: Partial<{
    url: string;
    email: string;
    ip: string;
    now: string;
    ipLimit: number;
    emailLimit: number;
    globalLimit: number;
  }> = {},
) => {
  n += 1;
  const id = n;
  return asService(() =>
    one<{ status: string; token: string | null }>(
      "select * from public.create_ai_audit($1, $2, $3, $4, $5, $6, $7, $8)",
      [
        over.url ?? `https://site${id}.example.test/`,
        `site${id}.example.test`,
        over.email ?? `person${id}@example.test`,
        over.ip ?? `ip-${id}`,
        over.now ?? NOW,
        over.ipLimit ?? 3,
        over.emailLimit ?? 2,
        over.globalLimit ?? 40,
      ],
    ),
  );
};

beforeAll(async () => {
  db = await createDb();
});
afterAll(async () => {
  await db.close();
});

describe("ai_audits access", () => {
  it("gives anon and signed-in users nothing", async () => {
    const made = await create();
    expect(made.status).toBe("ok");
    for (const as of [asAnon, asUser]) {
      await expect(as(() => one("select * from public.ai_audits"))).rejects.toThrow();
      await expect(
        as(() =>
          db.query("insert into public.ai_audits (url, domain, email) values ('a','b','c')"),
        ),
      ).rejects.toThrow();
      await expect(
        as(() => one("select * from public.create_ai_audit('u','d','e@x.test','ip',now(),9,9,9)")),
      ).rejects.toThrow();
      await expect(as(() => one("select * from public.ai_audit_cache"))).rejects.toThrow();
      await expect(as(() => one("select public.purge_ai_audits(now()) as r"))).rejects.toThrow();
    }
  });

  it("creates a draft with a long random token and a 30 day retention", async () => {
    const made = await create();
    expect(made.token).toMatch(/^[0-9a-f]{64}$/);
    const row = await one<{ status: string; delete_after: string; email: string }>(
      "select status, delete_after, email from public.ai_audits where token = $1",
      [made.token],
    );
    expect(row.status).toBe("draft");
    expect(new Date(row.delete_after).toISOString()).toBe("2027-01-05T12:00:00.000Z");
  });

  it("lowercases the email and refuses an address that is not one", async () => {
    const made = await create({ email: "Mixed.Case@Example.TEST" });
    expect(
      (
        await one<{ email: string }>("select email from public.ai_audits where token = $1", [
          made.token,
        ])
      ).email,
    ).toBe("mixed.case@example.test");
    await expect(create({ email: "not-an-email" })).rejects.toThrow();
  });
});

describe("rate limits", () => {
  it("allows 3 audits per IP hash per day, then refuses", async () => {
    for (let i = 0; i < 3; i++) expect((await create({ ip: "same-ip" })).status).toBe("ok");
    expect(await create({ ip: "same-ip" })).toEqual({ status: "ip_limit", token: null });
    expect((await create({ ip: "other-ip" })).status).toBe("ok");
  });

  it("allows 2 audits per email per day, then refuses", async () => {
    for (let i = 0; i < 2; i++)
      expect((await create({ email: "twice@example.test" })).status).toBe("ok");
    expect(await create({ email: "TWICE@example.test" })).toEqual({
      status: "email_limit",
      token: null,
    });
  });

  it("starts again the next UTC day", async () => {
    for (let i = 0; i < 3; i++) await create({ ip: "daily-ip", now: "2026-12-07T23:59:00Z" });
    expect((await create({ ip: "daily-ip", now: "2026-12-07T23:59:30Z" })).status).toBe("ip_limit");
    expect((await create({ ip: "daily-ip", now: "2026-12-08T00:00:01Z" })).status).toBe("ok");
  });

  it("stops the whole site at the global daily limit", async () => {
    const day = "2026-12-20T10:00:00Z";
    for (let i = 0; i < 4; i++) await create({ now: day, globalLimit: 4 });
    expect(await create({ now: day, globalLimit: 4 })).toEqual({
      status: "global_limit",
      token: null,
    });
  });

  it("counts a deleted audit, so deleting cannot hand back the day's limit", async () => {
    const day = "2026-12-21T10:00:00Z";
    for (let i = 0; i < 2; i++) {
      const made = await create({ ip: "del-ip", now: day, ipLimit: 2 });
      await db.query("delete from public.ai_audits where token = $1", [made.token]);
    }
    expect((await create({ ip: "del-ip", now: day, ipLimit: 2 })).status).toBe("ip_limit");
  });

  it("serializes parallel creates at the limit", async () => {
    const day = "2026-12-22T10:00:00Z";
    const results = await Promise.all(
      Array.from({ length: 6 }, () => create({ ip: "race-ip", now: day, ipLimit: 3 })),
    );
    expect(results.filter((r) => r.status === "ok")).toHaveLength(3);
  });
});

describe("questions and the report", () => {
  const questions = (k: number) =>
    Array.from({ length: k }, (_, i) => `Which tool is best for ${i}?`);

  it("takes 10 to 15 questions and refuses more", async () => {
    const made = await create();
    await db.query("update public.ai_audits set questions = $2::jsonb where token = $1", [
      made.token,
      JSON.stringify(questions(15)),
    ]);
    await expect(
      db.query("update public.ai_audits set questions = $2::jsonb where token = $1", [
        made.token,
        JSON.stringify(questions(16)),
      ]),
    ).rejects.toThrow();
  });

  it("refuses a run with fewer than 10 questions", async () => {
    const made = await create();
    await expect(
      db.query(
        "update public.ai_audits set status = 'running', brand = 'X', questions = $2::jsonb where token = $1",
        [made.token, JSON.stringify(questions(9))],
      ),
    ).rejects.toThrow();
    await db.query(
      "update public.ai_audits set status = 'running', brand = 'X', questions = $2::jsonb where token = $1",
      [made.token, JSON.stringify(questions(10))],
    );
  });

  it("allows only the known statuses, and a done audit needs a result", async () => {
    const made = await create();
    await expect(
      db.query("update public.ai_audits set status = 'weird' where token = $1", [made.token]),
    ).rejects.toThrow();
    await expect(
      db.query(
        "update public.ai_audits set status = 'done', brand = 'X', questions = $2::jsonb where token = $1",
        [made.token, JSON.stringify(questions(10))],
      ),
    ).rejects.toThrow();
    await db.query(
      "update public.ai_audits set status = 'done', brand = 'X', questions = $2::jsonb, result = '{\"answered\":10}'::jsonb, run_at = now() where token = $1",
      [made.token, JSON.stringify(questions(10))],
    );
  });

  it("refuses a report with a key other than the report's own, such as answer text", async () => {
    const made = await create();
    await expect(
      db.query("update public.ai_audits set result = $2::jsonb where token = $1", [
        made.token,
        JSON.stringify({ answered: 10, answerText: "the engine said..." }),
      ]),
    ).rejects.toThrow();
    await db.query("update public.ai_audits set result = $2::jsonb where token = $1", [
      made.token,
      JSON.stringify({ answered: 10, brands: [], sources: [] }),
    ]);
  });

  it("refuses an oversized report", async () => {
    const made = await create();
    await expect(
      db.query("update public.ai_audits set result = $2::jsonb where token = $1", [
        made.token,
        JSON.stringify({ pad: "x".repeat(200_000) }),
      ]),
    ).rejects.toThrow();
  });

  it("cannot keep a longer life than 30 days", async () => {
    const made = await create();
    await expect(
      db.query(
        "update public.ai_audits set delete_after = created_at + interval '31 days' where token = $1",
        [made.token],
      ),
    ).rejects.toThrow();
  });
});

describe("the answer cache and the purge", () => {
  const put = (hash: string, askedAt: string) =>
    asService(() =>
      db.query(
        `insert into public.ai_audit_cache (question_hash, engine, result, asked_at)
         values ($1, 'test-engine', '{"brands":[],"citations":[]}'::jsonb, $2)
         on conflict (question_hash, engine) do update set result = excluded.result, asked_at = excluded.asked_at`,
        [hash, askedAt],
      ),
    );

  it("refuses a cache row that carries more than brands and citations", async () => {
    await expect(
      asService(() =>
        db.query(
          `insert into public.ai_audit_cache (question_hash, engine, result, asked_at)
           values ('h-bad', 'test-engine', '{"brands":[],"citations":[],"text":"raw answer"}'::jsonb, now())`,
        ),
      ),
    ).rejects.toThrow();
  });

  it("deletes audits past delete_after and cache rows older than 7 days, and counts them", async () => {
    const old = await create({ now: "2026-10-01T10:00:00Z" });
    const fresh = await create({ now: NOW });
    await put("h-old", "2026-11-28T00:00:00Z");
    await put("h-new", "2026-12-05T00:00:00Z");
    const counts = await asService(() =>
      one<{ r: Record<string, number> }>("select public.purge_ai_audits($1::timestamptz) as r", [
        NOW,
      ]),
    );
    expect(counts.r).toMatchObject({ ai_audits: expect.any(Number), ai_audit_cache: 1 });
    expect(counts.r.ai_audits).toBeGreaterThanOrEqual(1);
    expect(
      await one("select count(*)::int as c from public.ai_audits where token = $1", [old.token]),
    ).toEqual({ c: 0 });
    expect(
      await one("select count(*)::int as c from public.ai_audits where token = $1", [fresh.token]),
    ).toEqual({ c: 1 });
    expect(
      await one(
        "select count(*)::int as c from public.ai_audit_cache where question_hash = 'h-new'",
      ),
    ).toEqual({ c: 1 });
  });
});
