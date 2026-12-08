import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withRole } from "./harness";

/**
 * Migration `build_themes` (docs/PLAN.md 6.6, M7):
 * - themes.kind is one of ask, wish, pain, opportunity, rival_fix (default ask); theme_key is a
 *   slug of 1 to 60 lowercase letters, digits and hyphens, or null for rows saved before it.
 * - One row per product, week, kind and key.
 * - save_build_week (service role only) replaces one week's Build rows (ask, wish, pain,
 *   opportunity) in one go, leaves the Rivals tab's rival_fix rows and other weeks alone, and keeps
 *   at most 3 example ids, each a post linked to that product.
 * - The owner reads; nobody else reads; no API role writes.
 */

const ALICE = "00000000-0000-4000-8000-0000000000a1";
const BOB = "00000000-0000-4000-8000-0000000000b2";
const WEEK = "2026-12-07"; // a Monday
const LAST_WEEK = "2026-11-30";

let db: PGlite;
let alice: string;
let bob: string;
const alicePosts: string[] = [];
let bobPost: string;

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0] as T;
}
const asAlice = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", ALICE, fn);
const asBob = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", BOB, fn);
const asAnon = <T>(fn: () => Promise<T>) => withRole(db, "anon", null, fn);
const asService = <T>(fn: () => Promise<T>) => withRole(db, "service_role", null, fn);

let seq = 0;
async function post(product: string): Promise<string> {
  seq += 1;
  const p = await one<{ id: string }>(
    `insert into public.posts (source, external_id, url, excerpt, posted_at, author_hash, delete_after)
     values ('bluesky', $1, $2, 'Is there a tool that sends invoice reminders?', now(), 'hash-x',
             now() + interval '20 days') returning id`,
    [`ext-${seq}`, `https://example.test/post/${seq}`],
  );
  await db.query(
    `insert into public.product_posts (product_id, post_id, relevance, category, reason)
     values ($1, $2, 80, 'looking_for_tool', 'Asks for an invoicing tool.')`,
    [product, p.id],
  );
  return p.id;
}

const theme = (over: Record<string, unknown> = {}) => ({
  kind: "ask",
  theme_key: "invoice-reminders",
  title: "Invoice reminders",
  summary: "People ask for a tool that chases unpaid invoices.",
  count: 3,
  trend: "new",
  example_post_ids: [],
  ...over,
});

const save = (rows: unknown[], week = WEEK, product = alice) =>
  asService(() =>
    one<{ n: number }>("select public.save_build_week($1, $2, $3) as n", [
      product,
      week,
      JSON.stringify(rows),
    ]),
  );

const titles = async (week = WEEK) =>
  (
    await db.query<{ kind: string; title: string }>(
      "select kind, title from public.themes where product_id = $1 and week = $2 order by kind, title",
      [alice, week],
    )
  ).rows.map((r) => `${r.kind}:${r.title}`);

beforeAll(async () => {
  db = await createDb();
  await db.query(
    "insert into auth.users (id, email) values ($1, 'alice@example.test'), ($2, 'bob@example.test')",
    [ALICE, BOB],
  );
  alice = (
    await one<{ id: string }>(
      "insert into public.products (owner_id, url, name) values ($1, 'https://alice.example.test', 'Alice App') returning id",
      [ALICE],
    )
  ).id;
  bob = (
    await one<{ id: string }>(
      "insert into public.products (owner_id, url, name) values ($1, 'https://bob.example.test', 'Bob App') returning id",
      [BOB],
    )
  ).id;
  for (let i = 0; i < 5; i++) alicePosts.push(await post(alice));
  bobPost = await post(bob);
});

afterAll(async () => {
  await db.close();
});

const insert = (cols: Record<string, unknown>) => {
  const keys = Object.keys(cols);
  return db.query(
    `insert into public.themes (product_id, week, title, summary, count${keys.map((k) => `, ${k}`).join("")})
     values ($1, '2026-10-12', $2, 's', 1${keys.map((_, i) => `, $${i + 3}`).join("")})`,
    [alice, `t-${++seq}`, ...Object.values(cols)],
  );
};

describe("themes.kind and themes.theme_key", () => {
  it("accepts the five kinds, and defaults to ask", async () => {
    for (const kind of ["ask", "wish", "pain", "opportunity", "rival_fix"])
      await expect(insert({ kind }), kind).resolves.toBeDefined();
    await insert({});
    const row = await one<{ kind: string }>(
      "select kind from public.themes where title = $1",
      [`t-${seq}`],
    );
    expect(row.kind).toBe("ask");
  });

  it("refuses any other kind", async () => {
    for (const kind of ["other", "ASK", "", "question"])
      await expect(insert({ kind }), kind).rejects.toThrow(/check constraint/);
    await expect(insert({ kind: null })).rejects.toThrow(/not-null/);
  });

  it("takes a slug of 1 to 60 lowercase letters, digits and hyphens as the key, or none", async () => {
    for (const key of ["invoice-reminders", "a", "x1", "a".repeat(60), null])
      await expect(insert({ theme_key: key }), String(key)).resolves.toBeDefined();
    for (const key of ["", "Invoice", "two words", "a_b", "a".repeat(61), "émoji", "@handle"])
      await expect(insert({ theme_key: key }), key).rejects.toThrow(/check constraint/);
  });

  it("keeps one row per product, week, kind and key", async () => {
    await insert({ kind: "wish", theme_key: "dup-key" });
    await expect(insert({ kind: "wish", theme_key: "dup-key" })).rejects.toThrow(/unique/);
    await expect(insert({ kind: "pain", theme_key: "dup-key" })).resolves.toBeDefined();
  });
});

describe("save_build_week", () => {
  it("saves the week's themes and opportunities with their counts and trends", async () => {
    expect(
      (
        await save([
          theme({ example_post_ids: alicePosts.slice(0, 2) }),
          theme({ kind: "wish", theme_key: "offline-mode", title: "Offline mode", trend: "up" }),
          theme({ kind: "opportunity", theme_key: "reminder-app", title: "A reminder app" }),
        ])
      ).n,
    ).toBe(3);
    expect(await titles()).toEqual([
      "ask:Invoice reminders",
      "opportunity:A reminder app",
      "wish:Offline mode",
    ]);
    const row = await one<{ count: number; trend: string; example_post_ids: string[] }>(
      "select count, trend, example_post_ids from public.themes where product_id = $1 and week = $2 and kind = 'wish'",
      [alice, WEEK],
    );
    expect(row).toEqual({ count: 3, trend: "up", example_post_ids: [] });
  });

  it("replaces the week's Build rows when run again, and leaves rival fixes and other weeks", async () => {
    await save([theme({ title: "Old week" })], LAST_WEEK);
    await asService(() =>
      db.query(
        `insert into public.themes (product_id, week, kind, theme_key, title, summary, count)
         values ($1, $2, 'rival_fix', 'faster-sync', 'Faster sync', 's', 2)`,
        [alice, WEEK],
      ),
    );
    await save([theme({ theme_key: "late-fees", title: "Late fees", kind: "pain" })]);
    expect(await titles()).toEqual(["pain:Late fees", "rival_fix:Faster sync"]);
    expect(await titles(LAST_WEEK)).toEqual(["ask:Old week"]);
    await save([]);
    expect(await titles()).toEqual(["rival_fix:Faster sync"]);
  });

  it("keeps at most 3 example ids, and only posts linked to this product", async () => {
    await save([theme({ example_post_ids: [bobPost, ...alicePosts] })]);
    const row = await one<{ example_post_ids: string[] }>(
      "select example_post_ids from public.themes where product_id = $1 and week = $2 and kind = 'ask'",
      [alice, WEEK],
    );
    expect(row.example_post_ids).toEqual(alicePosts.slice(0, 3));
  });

  it("refuses a week that is not a Monday, a rival fix, a bad key and a negative count", async () => {
    await expect(save([theme()], "2026-12-08")).rejects.toThrow(/Monday/);
    await expect(save([theme({ kind: "rival_fix" })])).rejects.toThrow(/kind/);
    await expect(save([theme({ theme_key: "Bad Key" })])).rejects.toThrow(/check constraint/);
    await expect(save([theme({ count: -1 })])).rejects.toThrow(/check constraint/);
    await expect(save([theme({ trend: "sideways" })])).rejects.toThrow(/check constraint/);
    await expect(
      asService(() =>
        db.query("select public.save_build_week($1, $2, $3)", [alice, WEEK, '{"not":"a list"}']),
      ),
    ).rejects.toThrow(/list/);
  });

  it("is for the server only", async () => {
    for (const as of [asAlice, asAnon])
      await expect(
        as(() =>
          db.query("select public.save_build_week($1, $2, $3)", [alice, WEEK, JSON.stringify([])]),
        ),
      ).rejects.toThrow(/permission denied/);
  });
});

describe("reading themes", () => {
  it("the owner reads their product's themes; another user and anon read none, and none write", async () => {
    await save([theme({ title: "Readable" })]);
    const mine = await asAlice(
      async () =>
        (
          await db.query<{ title: string }>(
            "select title from public.themes where week = $1 and kind = 'ask'",
            [WEEK],
          )
        ).rows,
    );
    expect(mine.map((r) => r.title)).toEqual(["Readable"]);
    const theirs = await asBob(
      async () =>
        (await db.query("select 1 from public.themes where product_id = $1", [alice])).rows,
    );
    expect(theirs).toEqual([]);
    await expect(asAnon(() => db.query("select 1 from public.themes"))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      asAlice(() => db.query("update public.themes set kind = 'wish'")),
    ).rejects.toThrow(/permission denied/);
  });

  it("has an index for the week picker", async () => {
    const idx = await one<{ def: string }>(
      "select indexdef as def from pg_indexes where indexname = 'themes_product_week_idx'",
    );
    expect(idx.def).toMatch(/\(product_id, week DESC\)/);
  });
});
