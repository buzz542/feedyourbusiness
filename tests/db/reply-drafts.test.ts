import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withRole } from "./harness";

/**
 * Migration `reply_drafts` (the founder, 6 Dec 2026: D8 changed, every reply is drafted for the
 * user to change into their own words and post themselves):
 * - reply_drafts keeps a suggested reply per Reply card, the user's final text when they mark it
 *   sent, and when. Hacker News is never drafted (its guidelines ban AI-written comments).
 * - insert_reply_draft is the only way in, for the service role, under a daily cap per product
 *   and platform (UTC day of p_now), taken under a lock so parallel requests cannot pass it.
 * - The owner reads their drafts and marks one sent (final text and time only); nobody else sees
 *   them. A draft never sent goes when its card goes; a sent one stays for the user's record.
 * - The model task `reply` is allowed in llm_usage and llm_reservations.
 */

const ALICE = "00000000-0000-4000-8000-0000000000a1";
const BOB = "00000000-0000-4000-8000-0000000000b2";
const NOW = "2026-12-06T10:00:00Z";

let db: PGlite;
let aliceProduct: string;
let bobProduct: string;
const cards: Record<string, string> = {};

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0] as T;
}
const asAlice = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", ALICE, fn);
const asBob = <T>(fn: () => Promise<T>) => withRole(db, "authenticated", BOB, fn);
const asAnon = <T>(fn: () => Promise<T>) => withRole(db, "anon", null, fn);
const asService = <T>(fn: () => Promise<T>) => withRole(db, "service_role", null, fn);

let seq = 0;
async function card(product: string, source: "reddit" | "x" | "bluesky" | "hackernews") {
  seq += 1;
  const community = source === "reddit" ? "r/SaaS" : null;
  const post = await one<{ id: string }>(
    `insert into public.posts (source, external_id, url, excerpt, posted_at, author_hash, community, delete_after)
     values ($1, $2, $3, 'Anyone know a tool for invoices?', now(), 'hash-x', $4, now() + interval '6 days')
     returning id`,
    [source, `ext-${seq}`, `https://example.test/post/${seq}`, community],
  );
  const pp = await one<{ id: string }>(
    `insert into public.product_posts (product_id, post_id, relevance, category, reason)
     values ($1, $2, 80, 'looking_for_tool', 'Asks for an invoicing tool.') returning id`,
    [product, post.id],
  );
  return pp.id;
}

const draft = (
  productPost: string,
  cap = 10,
  now = NOW,
  text = "Here is a tip. I built Alice App.",
) =>
  asService(() =>
    one<{ id: string | null }>("select public.insert_reply_draft($1, $2, $3, $4) as id", [
      productPost,
      text,
      cap,
      now,
    ]),
  );

beforeAll(async () => {
  db = await createDb();
  await db.query(
    "insert into auth.users (id, email) values ($1, 'alice@example.test'), ($2, 'bob@example.test')",
    [ALICE, BOB],
  );
  aliceProduct = (
    await one<{ id: string }>(
      "insert into public.products (owner_id, url, name) values ($1, 'https://alice.example.test', 'Alice App') returning id",
      [ALICE],
    )
  ).id;
  bobProduct = (
    await one<{ id: string }>(
      "insert into public.products (owner_id, url, name) values ($1, 'https://bob.example.test', 'Bob App') returning id",
      [BOB],
    )
  ).id;
  cards.reddit = await card(aliceProduct, "reddit");
  cards.x = await card(aliceProduct, "x");
  cards.hn = await card(aliceProduct, "hackernews");
  cards.bob = await card(bobProduct, "bluesky");
});

afterAll(async () => {
  await db.close();
});

describe("insert_reply_draft", () => {
  it("stores a draft with the card's product and platform", async () => {
    const { id } = await draft(cards.reddit!);
    expect(id).toBeTruthy();
    const row = await one<{ product_id: string; platform: string; status: string }>(
      "select product_id, platform, status from public.reply_drafts where id = $1",
      [id],
    );
    expect(row).toEqual({ product_id: aliceProduct, platform: "reddit", status: "drafted" });
  });

  it("never drafts for Hacker News", async () => {
    await expect(draft(cards.hn!)).rejects.toThrow(/hacker news is never drafted/i);
    await expect(
      db.query(
        "insert into public.reply_drafts (product_id, platform, draft_text) values ($1, 'hackernews', 'x')",
        [aliceProduct],
      ),
    ).rejects.toThrow(/reply_drafts_platform_check/);
  });

  it("stops at the daily cap per platform, and counts each platform and each day apart", async () => {
    const fresh = await card(aliceProduct, "bluesky");
    const day = "2026-12-07T09:00:00Z";
    expect((await draft(fresh, 2, day)).id).toBeTruthy();
    expect((await draft(fresh, 2, day)).id).toBeTruthy();
    expect((await draft(fresh, 2, day)).id).toBeNull();
    // Another platform the same day, and the same platform the next UTC day, are not capped.
    expect((await draft(cards.x!, 2, day)).id).toBeTruthy();
    expect((await draft(fresh, 2, "2026-12-08T00:00:01Z")).id).toBeTruthy();
  });

  it("refuses a missing card, an empty text and a cap below one", async () => {
    await expect(draft("00000000-0000-4000-8000-00000000dead")).rejects.toThrow(/no such card/);
    await expect(draft(cards.reddit!, 10, NOW, "")).rejects.toThrow(
      /reply_drafts_draft_text_check/,
    );
    await expect(draft(cards.reddit!, 0)).rejects.toThrow(/cap/);
  });

  it("can be called by the service role only", async () => {
    await expect(
      asAlice(() =>
        db.query("select public.insert_reply_draft($1, 'x', 10, now())", [cards.reddit]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asAnon(() =>
        db.query("select public.insert_reply_draft($1, 'x', 10, now())", [cards.reddit]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("reply_drafts access", () => {
  it("lets the owner read their drafts and nobody else", async () => {
    await draft(cards.bob!, 10, NOW, "Bob's tip. I built Bob App.");
    const mine = await asAlice(() =>
      db.query<{ product_id: string }>("select product_id from public.reply_drafts"),
    );
    expect(mine.rows.length).toBeGreaterThan(0);
    expect(mine.rows.every((r) => r.product_id === aliceProduct)).toBe(true);
    const anon = await asAnon(() =>
      db.query("select id from public.reply_drafts").catch((e: Error) => e),
    );
    expect(anon).toBeInstanceOf(Error);
  });

  it("lets the owner mark a draft sent with their final text, and nothing else", async () => {
    // Made on the real clock's day: the delete policy reads now(), so a draft dated in the past
    // would (correctly) be deletable once its UTC day is over.
    const { id } = await draft(cards.reddit!, 10, new Date().toISOString());
    const updated = await asAlice(() =>
      db.query(
        "update public.reply_drafts set status = 'sent', final_text = 'My own words', sent_at = $2 where id = $1 returning id",
        [id, NOW],
      ),
    );
    expect(updated.rows).toHaveLength(1);
    await expect(
      asAlice(() =>
        db.query("update public.reply_drafts set draft_text = 'rewritten' where id = $1", [id]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asAlice(() =>
        db.query("update public.reply_drafts set product_id = $2 where id = $1", [id, bobProduct]),
      ),
    ).rejects.toThrow(/permission denied/);
    // A draft cannot be deleted (it would hand back the day's cap); see the delete test below.
    expect(
      (await asAlice(() => db.query("delete from public.reply_drafts where id = $1", [id])))
        .affectedRows,
    ).toBe(0);
    await expect(
      asAlice(() =>
        db.query(
          "insert into public.reply_drafts (product_id, platform, draft_text) values ($1, 'x', 'x')",
          [aliceProduct],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("never lets another user mark someone's draft sent", async () => {
    const { id } = await draft(cards.reddit!);
    const res = await asBob(() =>
      db.query(
        "update public.reply_drafts set status = 'sent', final_text = 'x', sent_at = now() where id = $1 returning id",
        [id],
      ),
    );
    expect(res.rows).toHaveLength(0);
  });

  it("keeps a sent draft whole: final text and time go with the sent status", async () => {
    const { id } = await draft(cards.reddit!);
    await expect(
      asAlice(() => db.query("update public.reply_drafts set status = 'sent' where id = $1", [id])),
    ).rejects.toThrow(/reply_drafts_sent_complete/);
  });
});

describe("retention", () => {
  it("lets the owner delete a draft they posted on an earlier day, and nothing else", async () => {
    const pp = await card(aliceProduct, "reddit");
    const old = await draft(pp, 10, "2026-12-01T10:00:00Z");
    await asService(() =>
      db.query(
        "update public.reply_drafts set status = 'sent', final_text = 'mine', sent_at = $2 where id = $1",
        [old.id, "2026-12-01T11:00:00Z"],
      ),
    );
    const today = await draft(await card(aliceProduct, "reddit"), 10, new Date().toISOString());
    await asService(() =>
      db.query(
        "update public.reply_drafts set status = 'sent', final_text = 'mine', sent_at = now() where id = $1",
        [today.id],
      ),
    );
    const del = (id: string | null) =>
      db.query("delete from public.reply_drafts where id = $1", [id]);
    expect((await asBob(() => del(old.id))).affectedRows).toBe(0);
    expect((await asAlice(() => del(today.id))).affectedRows).toBe(0);
    expect((await asAlice(() => del(old.id))).affectedRows).toBe(1);
  });

  it("deletes unsent drafts with their card and keeps sent ones, unlinked", async () => {
    const pp = await card(aliceProduct, "x");
    const unsent = (await draft(pp)).id;
    const sent = (await draft(pp)).id;
    await db.query(
      "update public.reply_drafts set status = 'sent', final_text = 'Mine', sent_at = now() where id = $1",
      [sent],
    );
    await db.query("delete from public.product_posts where id = $1", [pp]);
    const left = await db.query<{ id: string; product_post_id: string | null }>(
      "select id, product_post_id from public.reply_drafts where id = any($1)",
      [[unsent, sent]],
    );
    expect(left.rows).toEqual([{ id: sent, product_post_id: null }]);
  });
});

describe("model task", () => {
  it("allows the reply task in usage and reservations", async () => {
    await db.query(
      "insert into public.llm_usage (product_id, task, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd) values ($1, 'reply', 'claude-sonnet-5-5', 1, 1, 0, 0, 0)",
      [aliceProduct],
    );
    await db.query(
      "insert into public.llm_reservations (product_id, task, reserve_usd, created_at, expires_at) values ($1, 'reply', 0.01, now(), now() + interval '1 minute')",
      [aliceProduct],
    );
    await expect(
      db.query(
        "insert into public.llm_usage (product_id, task, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd) values ($1, 'post', 'claude-sonnet-5-5', 1, 1, 0, 0, 0)",
        [aliceProduct],
      ),
    ).rejects.toThrow(/task_check/);
  });
});
