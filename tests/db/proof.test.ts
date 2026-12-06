import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withRole } from "./harness";

/**
 * Migration `proof` (the founder's brief, 6 Dec 2026, "proof it worked"):
 * - tracked_links: a short code for a link on the user's own site, with a UTM source. The owner
 *   makes and removes them; the code is made by the database, never chosen.
 * - link_clicks: a count per link per day. No row per click: no address, no browser, no time of
 *   day, nothing that could single a visitor out. record_link_click is service role only.
 * - customer_marks: "this became a customer", with optional revenue. No name, no email, no text.
 */

const ALICE = "00000000-0000-4000-8000-0000000000a1";
const BOB = "00000000-0000-4000-8000-0000000000b2";

let db: PGlite;
let aliceProduct: string;
let bobProduct: string;

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0] as T;
}
const asAlice = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", ALICE, fn);
const asBob = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", BOB, fn);
const asAnon = <T>(fn: () => Promise<T>) => withRole(db, "anon", null, fn);
const asService = <T>(fn: () => Promise<T>) => withRole(db, "service_role", null, fn);

const link = (
  product: string,
  destination: string,
  platform: string | null = "reddit",
  label: string | null = null,
) =>
  one<{ id: string; code: string }>(
    `insert into public.tracked_links (product_id, destination, platform, label)
     values ($1, $2, $3, $4) returning id, code`,
    [product, destination, platform, label],
  );

let seq = 0;
async function card(product: string) {
  seq += 1;
  const post = await one<{ id: string }>(
    `insert into public.posts (source, external_id, url, excerpt, posted_at, author_hash, community, delete_after)
     values ('reddit', $1, $2, 'Looking for a tool.', now(), 'hash-x', 'r/SaaS', now() + interval '6 days')
     returning id`,
    [`proof-${seq}`, `https://example.test/post/${seq}`],
  );
  return (
    await one<{ id: string }>(
      `insert into public.product_posts (product_id, post_id, relevance, category, reason)
       values ($1, $2, 80, 'looking_for_tool', 'Asks for a tool.') returning id`,
      [product, post.id],
    )
  ).id;
}

beforeAll(async () => {
  db = await createDb();
  await db.query(
    "insert into auth.users (id, email) values ($1, 'alice@example.test'), ($2, 'bob@example.test')",
    [ALICE, BOB],
  );
  aliceProduct = (
    await one<{ id: string }>(
      "insert into public.products (owner_id, url, name) values ($1, 'https://www.alice.example.test/', 'Alice App') returning id",
      [ALICE],
    )
  ).id;
  bobProduct = (
    await one<{ id: string }>(
      "insert into public.products (owner_id, url, name) values ($1, 'https://bob.example.test', 'Bob App') returning id",
      [BOB],
    )
  ).id;
});
afterAll(async () => {
  await db.close();
});

describe("tracked links", () => {
  it("lets the owner make a link and gives it a database-made code", async () => {
    const made = await asAlice(() =>
      link(aliceProduct, "https://alice.example.test/pricing", "reddit", "Pricing page"),
    );
    expect(made.code).toMatch(/^[0-9a-f]{10}$/);
  });

  it("accepts the product's own host, with or without www, and its subdomains", async () => {
    for (const ok of [
      "https://alice.example.test/",
      "https://www.alice.example.test/a?b=1",
      "https://docs.alice.example.test/start",
    ])
      await asAlice(() => link(aliceProduct, ok));
  });

  it.each([
    ["another site", "https://evil.example.test/"],
    ["a look-alike host", "https://alice.example.test.evil.test/"],
    ["a host that only ends the same", "https://notalice.example.test/"],
    ["plain http", "http://alice.example.test/"],
    ["a credentials trick", "https://alice.example.test@evil.test/"],
    ["a backslash host", "https://evil.test\\.alice.example.test/"],
    ["a space in the host", "https://evil.test .alice.example.test/"],
    ["a tab in the host", "https://evil.test\t.alice.example.test/"],
    ["a percent-encoded host", "https://evil%2Etest.alice.example.test/"],
    ["an underscore host", "https://a_b.alice.example.test/"],
    ["an empty host", "https:///alice.example.test"],
    ["a javascript link", "javascript:alert(1)"],
    ["a platform", "https://www.reddit.com/r/saas"],
  ])("refuses %s as a destination", async (_n, destination) => {
    await expect(asAlice(() => link(aliceProduct, destination))).rejects.toThrow();
  });

  it("refuses a link for a product with no site", async () => {
    const carol = (
      await one<{ id: string }>(
        "insert into auth.users (id, email) values (gen_random_uuid(), 'c@example.test') returning id",
      )
    ).id;
    const product = (
      await one<{ id: string }>(
        "insert into public.products (owner_id, name) values ($1, 'No Site') returning id",
        [carol],
      )
    ).id;
    await expect(link(product, "https://anything.example.test/")).rejects.toThrow();
  });

  it("refuses an unknown platform and a long label, and the owner cannot choose the code", async () => {
    await expect(
      asAlice(() => link(aliceProduct, "https://alice.example.test/", "facebook")),
    ).rejects.toThrow();
    await expect(
      asAlice(() => link(aliceProduct, "https://alice.example.test/", "x", "l".repeat(61))),
    ).rejects.toThrow();
    await expect(
      asAlice(() =>
        db.query(
          "insert into public.tracked_links (product_id, destination, code) values ($1, 'https://alice.example.test/', 'aaaaaaaaaa')",
          [aliceProduct],
        ),
      ),
    ).rejects.toThrow();
  });

  it("keeps links apart: another user cannot see, make or remove them", async () => {
    const mine = await asAlice(() => link(aliceProduct, "https://alice.example.test/private"));
    expect(
      await asBob(() =>
        one("select count(*)::int as n from public.tracked_links where id = $1", [mine.id]),
      ),
    ).toEqual({ n: 0 });
    await expect(asBob(() => link(aliceProduct, "https://alice.example.test/x"))).rejects.toThrow();
    const removed = await asBob(() =>
      db.query("delete from public.tracked_links where id = $1", [mine.id]),
    );
    expect(removed.affectedRows).toBe(0);
    const own = await asAlice(() =>
      db.query("delete from public.tracked_links where id = $1", [mine.id]),
    );
    expect(own.affectedRows).toBe(1);
  });

  it("gives anon nothing", async () => {
    await expect(asAnon(() => one("select * from public.tracked_links"))).rejects.toThrow();
  });

  it("allows 50 links a product", async () => {
    for (let i = 0; i < 50; i++) await link(bobProduct, `https://bob.example.test/p${i}`);
    await expect(link(bobProduct, "https://bob.example.test/one-more")).rejects.toThrow();
  });
});

describe("click counts", () => {
  const click = (code: string, now = "2026-12-06T10:00:00Z") =>
    asService(() =>
      db.query<{ destination: string; platform: string | null; code: string }>(
        "select * from public.record_link_click($1, $2)",
        [code, now],
      ),
    );

  it("counts per link per day and hands back the destination", async () => {
    const made = await link(aliceProduct, "https://alice.example.test/counted", "x");
    const first = await click(made.code);
    expect(first.rows[0]).toMatchObject({
      destination: "https://alice.example.test/counted",
      platform: "x",
      code: made.code,
    });
    await click(made.code);
    await click(made.code, "2026-12-07T09:00:00Z");
    const rows = await db.query<{ day: string; n: number }>(
      "select day::text, n from public.link_clicks where link_id = $1 order by day",
      [made.id],
    );
    expect(rows.rows).toEqual([
      { day: "2026-12-06", n: 2 },
      { day: "2026-12-07", n: 1 },
    ]);
  });

  it("returns nothing for an unknown code and counts nothing", async () => {
    expect((await click("ffffffffff")).rows).toEqual([]);
  });

  it("keeps no row per click: only a link, a day and a number", async () => {
    const cols = (
      await db.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'link_clicks'",
      )
    ).rows.map((r) => r.column_name);
    expect(cols.sort()).toEqual(["day", "link_id", "n"]);
  });

  it("is service role only to write; the owner reads their own counts", async () => {
    const made = await link(aliceProduct, "https://alice.example.test/read");
    await click(made.code);
    await expect(
      asAlice(() => one("select * from public.record_link_click($1, now())", [made.code])),
    ).rejects.toThrow();
    await expect(
      asAnon(() => one("select * from public.record_link_click($1, now())", [made.code])),
    ).rejects.toThrow();
    await expect(
      asAlice(() => db.query("update public.link_clicks set n = 999")),
    ).rejects.toThrow();
    await expect(
      asAlice(() =>
        db.query("insert into public.link_clicks (link_id, day, n) values ($1, now(), 5)", [
          made.id,
        ]),
      ),
    ).rejects.toThrow();
    expect(
      await asAlice(() =>
        one("select sum(n)::int as n from public.link_clicks where link_id = $1", [made.id]),
      ),
    ).toEqual({ n: 1 });
    expect(
      await asBob(() =>
        one("select count(*)::int as n from public.link_clicks where link_id = $1", [made.id]),
      ),
    ).toEqual({ n: 0 });
  });

  it("is removed with its link", async () => {
    const made = await link(aliceProduct, "https://alice.example.test/gone");
    await click(made.code);
    await db.query("delete from public.tracked_links where id = $1", [made.id]);
    expect(
      await one("select count(*)::int as n from public.link_clicks where link_id = $1", [made.id]),
    ).toEqual({ n: 0 });
  });
});

describe("click totals", () => {
  it("sums all clicks and the last 7 UTC days per link, for the owner only", async () => {
    const made = await link(aliceProduct, "https://alice.example.test/totals");
    for (const [day, n] of [
      ["2026-11-20", 4],
      ["2026-11-29", 2],
      ["2026-12-06", 3],
    ] as const)
      await db.query("insert into public.link_clicks (link_id, day, n) values ($1, $2, $3)", [
        made.id,
        day,
        n,
      ]);
    const totals = (as: typeof asAlice, product = aliceProduct) =>
      as(() =>
        db.query<{ link_id: string; total: string; recent: string }>(
          "select * from public.link_click_totals($1, $2)",
          [product, "2026-12-06T12:00:00Z"],
        ),
      );
    const mine = (await totals(asAlice)).rows.find((r) => r.link_id === made.id)!;
    expect({ total: Number(mine.total), recent: Number(mine.recent) }).toEqual({
      total: 9,
      recent: 3,
    });
    expect((await totals(asBob, aliceProduct)).rows).toEqual([]);
    await expect(
      asAnon(() => one("select * from public.link_click_totals($1, now())", [aliceProduct])),
    ).rejects.toThrow();
  });
});

describe("customer marks", () => {
  const mark = (
    product: string,
    over: Partial<{
      post: string | null;
      link: string | null;
      revenue: number | null;
      currency: string | null;
    }> = {},
  ) =>
    one<{ id: string }>(
      `insert into public.customer_marks (product_id, product_post_id, tracked_link_id, revenue_minor, currency)
       values ($1, $2, $3, $4, $5) returning id`,
      [product, over.post ?? null, over.link ?? null, over.revenue ?? null, over.currency ?? null],
    );

  it("marks a card as a customer, with or without revenue", async () => {
    const a = await card(aliceProduct);
    const b = await card(aliceProduct);
    await asAlice(() => mark(aliceProduct, { post: a }));
    await asAlice(() => mark(aliceProduct, { post: b, revenue: 4900, currency: "GBP" }));
  });

  it("marks one card once", async () => {
    const a = await card(aliceProduct);
    await asAlice(() => mark(aliceProduct, { post: a }));
    await expect(asAlice(() => mark(aliceProduct, { post: a }))).rejects.toThrow();
  });

  it("takes revenue and currency together or not at all, in a known currency, and not negative", async () => {
    await expect(
      asAlice(() => mark(aliceProduct, { revenue: 100, currency: null })),
    ).rejects.toThrow();
    await expect(
      asAlice(() => mark(aliceProduct, { revenue: null, currency: "GBP" })),
    ).rejects.toThrow();
    await expect(
      asAlice(() => mark(aliceProduct, { revenue: 100, currency: "XXX" })),
    ).rejects.toThrow();
    await expect(
      asAlice(() => mark(aliceProduct, { revenue: -1, currency: "USD" })),
    ).rejects.toThrow();
    await expect(
      asAlice(() => mark(aliceProduct, { revenue: 2_000_000_001, currency: "USD" })),
    ).rejects.toThrow();
    await asAlice(() => mark(aliceProduct, { revenue: 0, currency: "EUR" }));
  });

  it("refuses another product's card or link", async () => {
    const theirs = await card(bobProduct);
    const eve = (
      await one<{ id: string }>(
        "insert into auth.users (id, email) values (gen_random_uuid(), 'eve@example.test') returning id",
      )
    ).id;
    const eveProduct = (
      await one<{ id: string }>(
        "insert into public.products (owner_id, url, name) values ($1, 'https://eve.example.test', 'Eve') returning id",
        [eve],
      )
    ).id;
    const theirLink = await link(eveProduct, "https://eve.example.test/x");
    await expect(asAlice(() => mark(aliceProduct, { post: theirs }))).rejects.toThrow();
    await expect(asAlice(() => mark(aliceProduct, { link: theirLink.id }))).rejects.toThrow();
    await expect(asAlice(() => mark(bobProduct))).rejects.toThrow();
  });

  it("lets the owner change the revenue, and nothing else", async () => {
    const a = await card(aliceProduct);
    const made = await asAlice(() => mark(aliceProduct, { post: a }));
    await asAlice(() =>
      db.query(
        "update public.customer_marks set revenue_minor = 1200, currency = 'USD' where id = $1",
        [made.id],
      ),
    );
    await expect(
      asAlice(() =>
        db.query("update public.customer_marks set product_post_id = null where id = $1", [
          made.id,
        ]),
      ),
    ).rejects.toThrow();
  });

  it("keeps marks apart, lets the owner delete one, and gives anon nothing", async () => {
    const a = await card(aliceProduct);
    const made = await asAlice(() => mark(aliceProduct, { post: a }));
    expect(
      await asBob(() =>
        one("select count(*)::int as n from public.customer_marks where id = $1", [made.id]),
      ),
    ).toEqual({ n: 0 });
    expect(
      (await asBob(() => db.query("delete from public.customer_marks where id = $1", [made.id])))
        .affectedRows,
    ).toBe(0);
    await expect(asAnon(() => one("select * from public.customer_marks"))).rejects.toThrow();
    expect(
      (await asAlice(() => db.query("delete from public.customer_marks where id = $1", [made.id])))
        .affectedRows,
    ).toBe(1);
  });

  it("keeps the mark when its card is purged, and drops it with the product", async () => {
    const a = await card(aliceProduct);
    const made = await asAlice(() => mark(aliceProduct, { post: a }));
    await db.query("delete from public.product_posts where id = $1", [a]);
    expect(
      await one("select product_post_id from public.customer_marks where id = $1", [made.id]),
    ).toEqual({ product_post_id: null });
    const dave = (
      await one<{ id: string }>(
        "insert into auth.users (id, email) values (gen_random_uuid(), 'd@example.test') returning id",
      )
    ).id;
    const product = (
      await one<{ id: string }>(
        "insert into public.products (owner_id, url, name) values ($1, 'https://d.example.test', 'D') returning id",
        [dave],
      )
    ).id;
    const m = await mark(product);
    await db.query("delete from public.products where id = $1", [product]);
    expect(
      await one("select count(*)::int as n from public.customer_marks where id = $1", [m.id]),
    ).toEqual({ n: 0 });
  });

  it("holds no name, email or free text", async () => {
    const cols = (
      await db.query<{ column_name: string; data_type: string }>(
        "select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = 'customer_marks'",
      )
    ).rows;
    expect(cols.filter((c) => c.data_type === "text").map((c) => c.column_name)).toEqual([
      "currency",
    ]);
  });
});
