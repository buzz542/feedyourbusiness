import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildReport,
  cleanCitations,
  HOSTNAME,
  MAX_HOST_CHARS,
} from "../../src/server/audit/rules";
import { createDb, withRole } from "./harness";

/**
 * Migration `ai_audit_claim` (docs/PAID-FIX.md F1, approved by the founder 7 Dec 2026):
 * - claim_ai_audit carries a finished audit into one account: once, with the report token, by the
 *   server for the signed-in user. The email on the audit need not match the account.
 * - A claimed audit has no visitor email and no IP hash left, no 30 day deletion date, no cited
 *   page path (domains only), and lives until its owner deletes it or deletes the account
 *   (founder, 8 Dec 2026). An unclaimed audit keeps the 30 days.
 * - The owner reads (named columns only) and deletes their own claimed audits; nobody writes.
 * - A report's per-question entries hold only known keys, and their cited sites only a domain and
 *   a page type, so no answer text and no path has a place to go.
 */

const ALICE = "00000000-0000-4000-8000-0000000000a1";
const BOB = "00000000-0000-4000-8000-0000000000b2";
const NOW = "2026-12-08T12:00:00Z";

let db: PGlite;

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0] as T;
}
const asService = <T>(fn: () => Promise<T>) => withRole(db, "service_role", null, fn);
const asAnon = <T>(fn: () => Promise<T>) => withRole(db, "anon", null, fn);
const asAlice = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", ALICE, fn);
const asBob = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", BOB, fn);

const QUESTIONS = Array.from({ length: 10 }, (_, i) => `Which invoicing tool fits case ${i}?`);
const report = (perQuestion: unknown[] = []) => ({
  engine: "test-engine",
  runDate: "2026-12-08",
  note: "AI answers vary.",
  brand: "Ledgerly",
  questionCount: 10,
  answered: 1,
  brandNamedIn: 0,
  brands: [{ name: "Xero", answers: 1, isYou: false }],
  perQuestion,
  sources: [{ domain: "g2.com", answers: 1, urls: ["https://g2.com/x"], isYours: false }],
});
const QUESTION = {
  question: QUESTIONS[0],
  answered: true,
  brands: ["Xero"],
  youNamed: false,
  citations: 2,
  sources: [
    { domain: "g2.com", type: "review" },
    { domain: "zapier.com", type: "roundup" },
  ],
};

let n = 0;
/** A new audit, finished unless `draft`; returns its token. */
async function audit(options: { draft?: boolean; now?: string } = {}): Promise<string> {
  n += 1;
  const made = await asService(() =>
    one<{ token: string }>(
      "select * from public.create_ai_audit($1, $2, $3, $4, $5, 99, 99, 999)",
      [
        `https://site${n}.example.test/`,
        `site${n}.example.test`,
        `visitor${n}@example.test`,
        `ip-${n}`,
        options.now ?? NOW,
      ],
    ),
  );
  if (!options.draft)
    await asService(() =>
      db.query(
        `update public.ai_audits set brand = 'Ledgerly', questions = $2, status = 'done',
                result = $3, run_at = $4 where token = $1`,
        [made.token, JSON.stringify(QUESTIONS), JSON.stringify(report([QUESTION])), NOW],
      ),
    );
  return made.token;
}

const claim = (token: string, user: string, now = NOW) =>
  asService(() =>
    one<{ r: string }>("select public.claim_ai_audit($1, $2, $3) as r", [token, user, now]),
  ).then((x) => x.r);

const row = (token: string) =>
  one<{
    owner_id: string | null;
    claimed_at: string | null;
    delete_after: string | null;
    email: string | null;
    ip_hash: string | null;
  }>(
    "select owner_id, claimed_at, delete_after, email, ip_hash from public.ai_audits where token = $1",
    [token],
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

describe("claim_ai_audit", () => {
  it("carries a finished audit into the account and drops the visitor's email, IP hash and 30 days", async () => {
    const token = await audit();
    expect(await claim(token, ALICE)).toBe("claimed");
    const r = await row(token);
    expect(r.owner_id).toBe(ALICE);
    expect(new Date(r.claimed_at!).toISOString()).toBe("2026-12-08T12:00:00.000Z");
    expect(r.delete_after).toBeNull();
    expect(r.email).toBeNull();
    expect(r.ip_hash).toBeNull();
  });

  it("keeps only the cited domains: a claimed report holds no page paths (founder, 8 Dec 2026)", async () => {
    const token = await audit();
    const before = await one<{ result: { sources: { urls: string[] }[] } }>(
      "select result from public.ai_audits where token = $1",
      [token],
    );
    expect(before.result.sources[0]!.urls).toEqual(["https://g2.com/x"]);
    expect(await claim(token, ALICE)).toBe("claimed");
    const after = await one<{ result: Record<string, unknown> & { sources: unknown[] } }>(
      "select result from public.ai_audits where token = $1",
      [token],
    );
    expect(after.result.sources).toEqual([
      { domain: "g2.com", answers: 1, urls: [], isYours: false },
    ]);
    expect(JSON.stringify(after.result)).not.toMatch(/https?:|\/x/);
    expect(after.result.perQuestion).toEqual([QUESTION]);
    expect(after.result.brand).toBe("Ledgerly");
  });

  it("answers not_ready, never a raw violation, for a report whose sources list is malformed", async () => {
    for (const sources of ["g2.com", { urls: ["https://g2.com/x"] }, [["https://g2.com/x"]]]) {
      const token = await audit();
      await asService(() =>
        db.query("update public.ai_audits set result = $2 where token = $1", [
          token,
          JSON.stringify({ ...report([QUESTION]), sources }),
        ]),
      );
      expect(await claim(token, ALICE), JSON.stringify(sources)).toBe("not_ready");
      expect((await row(token)).owner_id).toBeNull();
    }
  });

  it("claims a report that has no sources list, leaving it as it was", async () => {
    const token = await audit();
    const bare = { ...report([QUESTION]), sources: undefined };
    await asService(() =>
      db.query("update public.ai_audits set result = $2 where token = $1", [
        token,
        JSON.stringify(bare),
      ]),
    );
    expect(await claim(token, ALICE)).toBe("claimed");
    const after = await one<{ result: Record<string, unknown> }>(
      "select result from public.ai_audits where token = $1",
      [token],
    );
    expect(after.result).toEqual(JSON.parse(JSON.stringify(bare)));
  });

  it("claims once: the same user is told it is already theirs, another user is refused", async () => {
    const token = await audit();
    expect(await claim(token, ALICE)).toBe("claimed");
    expect(await claim(token, ALICE)).toBe("already_yours");
    expect(await claim(token, BOB)).toBe("taken");
    expect((await row(token)).owner_id).toBe(ALICE);
  });

  it("does not need the audit's email to match the account", async () => {
    // The audit was run with visitorN@example.test; Bob's account email is different.
    const token = await audit();
    expect(await claim(token, BOB)).toBe("claimed");
  });

  it("refuses an unknown token, an expired audit and one that has not finished", async () => {
    expect(await claim("f".repeat(64), ALICE)).toBe("not_found");
    const old = await audit({ now: "2026-11-01T12:00:00Z" });
    expect(await claim(old, ALICE)).toBe("not_found");
    const draft = await audit({ draft: true });
    expect(await claim(draft, ALICE)).toBe("not_ready");
    expect((await row(draft)).owner_id).toBeNull();
  });

  it("keeps at most 20 claimed audits in one account", async () => {
    const carol = "00000000-0000-4000-8000-0000000000c3";
    await db.query("insert into auth.users (id, email) values ($1, 'carol@example.test')", [carol]);
    for (let i = 0; i < 20; i++) expect(await claim(await audit(), carol)).toBe("claimed");
    const extra = await audit();
    expect(await claim(extra, carol)).toBe("limit");
    expect((await row(extra)).owner_id).toBeNull();
  });

  it("is for the server only: anon and signed-in users cannot call it", async () => {
    const token = await audit();
    for (const as of [asAnon, asAlice])
      await expect(
        as(() => db.query("select public.claim_ai_audit($1, $2, $3)", [token, ALICE, NOW])),
      ).rejects.toThrow();
    expect((await row(token)).owner_id).toBeNull();
  });

  it("needs a token, a user and a time", async () => {
    await expect(claim(await audit(), null as unknown as string)).rejects.toThrow();
  });
});

describe("the owner's access", () => {
  let alices: string;
  let bobs: string;
  let unclaimed: string;
  beforeAll(async () => {
    alices = await audit();
    bobs = await audit();
    unclaimed = await audit();
    await claim(alices, ALICE);
    await claim(bobs, BOB);
  });

  const visible = (as: typeof asAlice) =>
    as(() =>
      db.query<{ domain: string }>(
        "select id, domain, url, brand, status, questions, result, run_at, created_at, claimed_at from public.ai_audits",
      ),
    ).then((r) => r.rows.map((x) => x.domain));

  it("reads only their own claimed audits, never another account's or an unclaimed one", async () => {
    const mine = await visible(asAlice);
    const domainOf = async (t: string) =>
      (await one<{ domain: string }>("select domain from public.ai_audits where token = $1", [t]))
        .domain;
    expect(mine).toContain(await domainOf(alices));
    expect(mine).not.toContain(await domainOf(bobs));
    expect(mine).not.toContain(await domainOf(unclaimed));
    expect(await visible(asBob)).not.toContain(await domainOf(alices));
  });

  it("cannot read the token, the email, the IP hash or the deletion date", async () => {
    for (const column of ["token", "email", "ip_hash", "delete_after"])
      await expect(
        asAlice(() => db.query(`select ${column} from public.ai_audits`)),
      ).rejects.toThrow(/permission denied/);
  });

  it("cannot write any column, or insert an audit", async () => {
    for (const set of [
      "owner_id = null",
      `owner_id = '${BOB}'`,
      "delete_after = now()",
      "result = null",
      "questions = '[]'::jsonb",
      "brand = 'Other'",
    ])
      await expect(asAlice(() => db.query(`update public.ai_audits set ${set}`))).rejects.toThrow(
        /permission denied/,
      );
    await expect(
      asAlice(() =>
        db.query(
          "insert into public.ai_audits (url, domain, email, ip_hash, owner_id) values ('a','b','c@d.ef','x',$1)",
          [ALICE],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("deletes their own claimed audit, and cannot delete another's or an unclaimed one", async () => {
    const other = await asAlice(() =>
      db.query("delete from public.ai_audits where token in ($1, $2)", [bobs, unclaimed]),
    ).catch(() => null);
    // Either refused outright or zero rows: both leave the rows in place.
    expect(other?.affectedRows ?? 0).toBe(0);
    expect((await row(bobs)).owner_id).toBe(BOB);
    expect((await row(unclaimed)).email).not.toBeNull();

    const mine = await asAlice(() =>
      db.query("delete from public.ai_audits where owner_id = $1", [ALICE]),
    );
    expect(mine.affectedRows).toBeGreaterThanOrEqual(1);
    expect(
      await one("select 1 as x from public.ai_audits where token = $1", [alices]),
    ).toBeUndefined();
  });

  it("gives anon nothing", async () => {
    await expect(asAnon(() => db.query("select domain from public.ai_audits"))).rejects.toThrow();
  });
});

describe("the public report link (token) never deletes a claimed audit", () => {
  // supabase-audit.ts remove() runs exactly this delete through the service role.
  const publicDelete = (token: string) =>
    asService(() =>
      db.query("delete from public.ai_audits where token = $1 and owner_id is null", [token]),
    );

  it("deletes an unclaimed audit by its token", async () => {
    const token = await audit();
    expect((await publicDelete(token)).affectedRows).toBe(1);
  });

  it("leaves a claimed audit in place", async () => {
    const token = await audit();
    await claim(token, ALICE);
    expect((await publicDelete(token)).affectedRows).toBe(0);
    expect((await row(token)).owner_id).toBe(ALICE);
  });

  it("the owner deletes it by id with their own client; another user cannot", async () => {
    const token = await audit();
    await claim(token, ALICE);
    const { id } = await one<{ id: string }>("select id from public.ai_audits where token = $1", [
      token,
    ]);
    const byBob = await asBob(() => db.query("delete from public.ai_audits where id = $1", [id]));
    expect(byBob.affectedRows).toBe(0);
    const byAlice = await asAlice(() =>
      db.query("delete from public.ai_audits where id = $1", [id]),
    );
    expect(byAlice.affectedRows).toBe(1);
  });
});

describe("retention", () => {
  it("the 30 day purge deletes unclaimed audits and keeps claimed ones", async () => {
    const kept = await audit();
    const gone = await audit();
    await claim(kept, ALICE);
    await asService(() => db.query("select public.purge_ai_audits($1)", ["2027-02-01T00:00:00Z"]));
    expect((await row(kept)).owner_id).toBe(ALICE);
    expect(
      await one("select 1 as x from public.ai_audits where token = $1", [gone]),
    ).toBeUndefined();
  });

  it("a claimed audit is deleted with the account; others stay", async () => {
    const dave = "00000000-0000-4000-8000-0000000000d4";
    await db.query("insert into auth.users (id, email) values ($1, 'dave@example.test')", [dave]);
    const daves = await audit();
    const bobs = await audit();
    await claim(daves, dave);
    await claim(bobs, BOB);
    await db.query("delete from auth.users where id = $1", [dave]);
    expect(
      await one("select 1 as x from public.ai_audits where token = $1", [daves]),
    ).toBeUndefined();
    expect((await row(bobs)).owner_id).toBe(BOB);
  });

  it("the database holds the rules: no unclaimed audit without its 30 days, no claimed one with an email or a page path", async () => {
    const plain = await audit();
    const owned = await audit();
    await claim(owned, ALICE);
    const bad = [
      [plain, "delete_after = null"],
      [plain, "delete_after = created_at + interval '31 days'"],
      [plain, `owner_id = '${ALICE}'`],
      [owned, "delete_after = now()"],
      [owned, "email = 'someone@example.test'"],
      [owned, "ip_hash = 'x'"],
      [owned, "claimed_at = null"],
      [owned, "status = 'failed'"],
      [owned, `result = jsonb_set(result, '{sources,0,urls}', '["https://g2.com/x"]')`],
    ];
    for (const [token, set] of bad)
      await expect(
        asService(() => db.query(`update public.ai_audits set ${set} where token = $1`, [token])),
      ).rejects.toThrow(/check constraint/);
  });
});

describe("the report's per-question shape", () => {
  const save = async (perQuestion: unknown[]) => {
    const token = await audit();
    return asService(() =>
      db.query("update public.ai_audits set result = $2 where token = $1", [
        token,
        JSON.stringify(report(perQuestion)),
      ]),
    );
  };

  it("accepts cited sites as a domain and a page type, and an older report without them", async () => {
    await expect(save([QUESTION])).resolves.toBeDefined();
    const older: Record<string, unknown> = { ...QUESTION };
    delete older.sources;
    await expect(save([older])).resolves.toBeDefined();
  });

  it("accepts a report exactly as the app builds it", async () => {
    const built = buildReport({
      engine: "test-engine",
      brand: "Ledgerly",
      domain: "ledgerly.example",
      items: QUESTIONS.map((question, i) => ({
        question,
        answer: {
          brands: ["Xero", "Ledgerly"].slice(0, 1 + (i % 2)),
          citations: Array.from({ length: 20 }, (_, k) => `https://site${k}.example/best-${i}`),
          askedAt: new Date(NOW),
        },
      })),
    });
    const token = await audit();
    await expect(
      asService(() =>
        db.query("update public.ai_audits set result = $2 where token = $1", [
          token,
          JSON.stringify(built),
        ]),
      ),
    ).resolves.toBeDefined();
  });

  it("refuses answer text, a path or an unknown page type", async () => {
    for (const bad of [
      { ...QUESTION, answer: "Xero is the best because..." },
      { ...QUESTION, sources: [{ domain: "g2.com", type: "review", url: "https://g2.com/x" }] },
      { ...QUESTION, sources: [{ domain: "g2.com", type: "blog" }] },
      { ...QUESTION, sources: [{ domain: "", type: "review" }] },
      { ...QUESTION, sources: "g2.com" },
      "just text",
      // The tighter shape (F1 review): every field typed and bounded as the app writes it.
      { ...QUESTION, sources: [{ type: "review" }] },
      { ...QUESTION, sources: [{ domain: "not a host", type: "review" }] },
      { ...QUESTION, sources: [{ domain: "https://g2.com/x", type: "review" }] },
      { ...QUESTION, sources: [{ domain: "g2", type: "review" }] },
      { ...QUESTION, question: 42 },
      { ...QUESTION, question: "q".repeat(201) },
      { ...QUESTION, brands: "Xero" },
      { ...QUESTION, brands: [7] },
      { ...QUESTION, brands: ["b".repeat(81)] },
      { ...QUESTION, brands: Array.from({ length: 7 }, (_, i) => `Brand ${i}`) },
      { ...QUESTION, answered: "yes" },
      { ...QUESTION, youNamed: 1 },
      { ...QUESTION, citations: -1 },
      { ...QUESTION, citations: 1.5 },
      { ...QUESTION, citations: 21 },
      { ...QUESTION, citations: "2" },
    ])
      await expect(save([bad]), JSON.stringify(bad).slice(0, 80)).rejects.toThrow(
        /check constraint/,
      );
  });

  it("saves any report the app can build: hosts the database would refuse never reach it", async () => {
    const raw = [
      "https://my_site.example.com/a",
      "https://-x.example.com/a",
      "https://exam%5Fple.com/a",
      `https://${"a".repeat(70)}.example.com/a`,
      "https://www.com/a",
      "https://site1.example/a",
      "https://www.site2.example/b",
      "https://g2.com/reviews/x",
    ];
    const citations = cleanCitations(raw);
    const built = buildReport({
      engine: "test-engine",
      brand: "Ledgerly",
      domain: "site99.example",
      items: QUESTIONS.map((question) => ({
        question,
        answer: { brands: ["Xero"], citations, askedAt: new Date(NOW) },
      })),
    });
    expect(built.sources.map((s) => s.domain).sort()).toEqual([
      "g2.com",
      "site1.example",
      "site2.example",
    ]);
    const token = await audit();
    await expect(
      asService(() =>
        db.query("update public.ai_audits set result = $2 where token = $1", [
          token,
          JSON.stringify(built),
        ]),
      ),
    ).resolves.toBeDefined();
    // Each refused host, written straight into a per-question entry, is what the check stops.
    for (const domain of ["my_site.example.com", "-x.example.com", "exam_ple.com", "com"])
      await expect(
        save([{ ...QUESTION, sources: [{ domain, type: "other" }] }]),
        domain,
      ).rejects.toThrow(/check constraint/);
    await expect(
      save([
        { ...QUESTION, sources: [{ domain: `${"a".repeat(70)}.example.com`, type: "other" }] },
      ]),
    ).rejects.toThrow(/check constraint/);
  });

  it("uses the app's own host rule, word for word", async () => {
    const sql = (await import("node:fs")).readFileSync(
      "supabase/migrations/20261208090000_ai_audit_claim.sql",
      "utf8",
    );
    expect(sql).toContain(`(s ->> 'domain') !~ '${HOSTNAME.source}'`);
    expect(sql).toContain(`char_length(s ->> 'domain') > ${MAX_HOST_CHARS} then false`);
  });

  it("refuses more per-question entries than an audit can have questions", async () => {
    await expect(save(Array.from({ length: 15 }, () => QUESTION))).resolves.toBeDefined();
    await expect(save(Array.from({ length: 16 }, () => QUESTION))).rejects.toThrow(
      /check constraint/,
    );
  });

  it("holds the same limits as the app's constants", async () => {
    const sql = (await import("node:fs")).readFileSync(
      "supabase/migrations/20261208090000_ai_audit_claim.sql",
      "utf8",
    );
    const rules = await import("../../src/server/audit/rules");
    expect(sql).toContain(`jsonb_array_length(p_result -> 'perQuestion') > ${rules.MAX_QUESTIONS}`);
    expect(sql).toContain(`> ${rules.MAX_QUESTION_CHARS} then false`);
    expect(sql).toContain(`jsonb_array_length(q -> 'brands') > ${rules.BRANDS_PER_QUESTION}`);
    expect(sql).toContain(`> ${rules.MAX_CITATIONS_PER_ANSWER} then false`);
  });
});
