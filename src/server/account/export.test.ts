import { describe, expect, it } from "vitest";
import { buildAccountExport, FEED_FIELDS, type ExportSource } from "./export";
import { createExportHandler } from "./export-handler";

/** The account export (docs/PLAN.md 10.7). Isolation between accounts is RLS: tests/db/account.test.ts. */

const NOW = new Date("2026-11-05T12:00:00Z");
const EXCERPT = "Anyone know a good invoice tool? I keep losing receipts.";

const source: ExportSource = {
  email: "maker@example.test",
  profile: {
    id: "user-1",
    terms_accepted_at: "2026-11-01T10:00:00Z",
    stripe_customer_id: "cus_secret",
    stripe_subscription_id: "sub_secret",
    is_admin: false,
    subscription_status: "trialing",
  },
  product: { id: "p1", owner_id: "user-1", name: "Invoicer", url: "https://invoicer.example" },
  terms: [{ id: "t1", product_id: "p1", term: "invoice tool", intent: "category", active: true }],
  competitors: [
    { id: "c1", product_id: "p1", name: "Billfast", name_key: "billfast", aliases: [] },
  ],
  feed: [
    {
      id: "pp1",
      product_id: "p1",
      url: "https://news.ycombinator.com/item?id=1",
      source: "hackernews",
      community: null,
      excerpt: EXCERPT,
      highlight_start: 0,
      highlight_end: 20,
      category: "looking_for_tool",
      reason: "Asks for an invoice tool.",
      relevance: 82,
      state: "new",
      author_hash: "abc",
    },
  ],
};

describe("buildAccountExport", () => {
  const out = buildAccountExport(source, NOW);
  const text = JSON.stringify(out);

  it("contains the user's account, product, terms, competitors and feed links with labels", () => {
    expect(out.account).toMatchObject({
      email: "maker@example.test",
      subscription_status: "trialing",
    });
    expect(out.product).toMatchObject({ name: "Invoicer", url: "https://invoicer.example" });
    expect(out.search_terms).toEqual([
      { term: "invoice tool", intent: "category", active: true, created_at: null },
    ]);
    expect(out.competitors[0]).toMatchObject({ name: "Billfast" });
    expect(out.feed[0]).toMatchObject({
      url: "https://news.ycombinator.com/item?id=1",
      source: "hackernews",
      category: "looking_for_tool",
      reason: "Asks for an invoice tool.",
    });
  });

  it("never contains a post excerpt, a highlight or an author hash", () => {
    expect(text).not.toContain(EXCERPT);
    expect(text).not.toContain("excerpt");
    expect(text).not.toContain("highlight");
    expect(text).not.toContain("author");
    expect(FEED_FIELDS).not.toContain("excerpt" as never);
  });

  it("includes the user's own events, with their names, props and times only", () => {
    const withEvents = buildAccountExport(
      {
        ...source,
        events: [{ id: 9, user_id: "user-1", name: "feed_opened", props: {}, at: "x" }],
      },
      NOW,
    );
    expect(withEvents.events).toEqual([{ name: "feed_opened", props: {}, at: "x" }]);
  });

  it("includes the user's suggested replies and what they posted, by allowlist", () => {
    const out = buildAccountExport(
      {
        ...source,
        replyDrafts: [
          {
            id: "d1",
            product_id: "pp1",
            product_post_id: "card-1",
            platform: "reddit",
            draft_text: "A tip. I built Acme.",
            final_text: "My own words.",
            status: "sent",
            created_at: "2026-12-06T10:00:00Z",
            sent_at: "2026-12-06T10:30:00Z",
          },
        ],
      },
      NOW,
    );
    expect(out.reply_drafts).toEqual([
      {
        platform: "reddit",
        draft_text: "A tip. I built Acme.",
        final_text: "My own words.",
        status: "sent",
        created_at: "2026-12-06T10:00:00Z",
        sent_at: "2026-12-06T10:30:00Z",
      },
    ]);
    expect(JSON.stringify(out.reply_drafts)).not.toContain("card-1");
    expect(buildAccountExport(source, NOW).reply_drafts).toEqual([]);
  });

  it("includes tracked links with their click totals and customer marks, and no internal ids", () => {
    const out = buildAccountExport(
      {
        ...source,
        trackedLinks: [
          {
            id: "link-1",
            product_id: "pp1",
            code: "abcdef0123",
            destination: "https://acme.example/pricing",
            platform: "reddit",
            label: "Pricing",
            created_at: "2026-12-06T10:00:00Z",
            clicks: 12,
          },
        ],
        customerMarks: [
          {
            id: "mark-1",
            product_post_id: "card-9",
            tracked_link_id: "link-1",
            created_at: "2026-12-06T11:00:00Z",
            revenue_minor: 4900,
            currency: "GBP",
          },
        ],
      },
      NOW,
    );
    expect(out.tracked_links).toEqual([
      {
        code: "abcdef0123",
        destination: "https://acme.example/pricing",
        platform: "reddit",
        label: "Pricing",
        created_at: "2026-12-06T10:00:00Z",
        clicks: 12,
      },
    ]);
    expect(out.customer_marks).toEqual([
      { created_at: "2026-12-06T11:00:00Z", revenue_minor: 4900, currency: "GBP" },
    ]);
    expect(JSON.stringify([out.tracked_links, out.customer_marks])).not.toMatch(
      /link-1|mark-1|card-9|pp1/,
    );
    expect(buildAccountExport(source, NOW).tracked_links).toEqual([]);
  });

  it("includes the audits the user claimed into the account, without ids or tokens (PAID-FIX F1)", () => {
    const out = buildAccountExport(
      {
        ...source,
        aiAudits: [
          {
            id: "audit-1",
            owner_id: "user-1",
            token: "f".repeat(64),
            domain: "acme.example",
            url: "https://acme.example/",
            brand: "Acme",
            questions: ["Which invoicing tool fits a studio?"],
            result: { brand: "Acme", brandNamedIn: 2 },
            run_at: "2026-12-06T10:00:00Z",
            claimed_at: "2026-12-06T11:00:00Z",
          },
        ],
      },
      NOW,
    );
    expect(out.ai_audits).toEqual([
      {
        domain: "acme.example",
        url: "https://acme.example/",
        brand: "Acme",
        questions: ["Which invoicing tool fits a studio?"],
        result: { brand: "Acme", brandNamedIn: 2 },
        run_at: "2026-12-06T10:00:00Z",
        claimed_at: "2026-12-06T11:00:00Z",
      },
    ]);
    expect(JSON.stringify(out.ai_audits)).not.toMatch(/audit-1|user-1|ffff/);
    expect(buildAccountExport(source, NOW).ai_audits).toEqual([]);
  });

  it("includes the weekly check history as counts and brand names, without ids (G5)", () => {
    const out = buildAccountExport(
      {
        ...source,
        aiAuditRuns: [
          {
            id: "run-1",
            audit_id: "audit-1",
            owner_id: "user-1",
            queue_id: "queue-1",
            run_at: "2026-12-08T06:00:00Z",
            trigger: "weekly",
            questions_asked: 12,
            questions_where_named: 3,
            brand_counts: [{ name: "Acme", answers: 3, isYou: true }],
            per_question: [{ i: 0, named: true, position: 1 }],
          },
        ],
      },
      NOW,
    );
    expect(out.ai_audit_runs).toEqual([
      {
        run_at: "2026-12-08T06:00:00Z",
        trigger: "weekly",
        questions_asked: 12,
        questions_where_named: 3,
        brand_counts: [{ name: "Acme", answers: 3, isYou: true }],
        per_question: [{ i: 0, named: true, position: 1 }],
      },
    ]);
    expect(JSON.stringify(out.ai_audit_runs)).not.toMatch(/run-1|audit-1|user-1|queue-1/);
    expect(buildAccountExport(source, NOW).ai_audit_runs).toEqual([]);
  });

  it("leaves out internal ids and Stripe ids", () => {
    for (const secret of ["cus_secret", "sub_secret", "is_admin", "owner_id", "name_key", "pp1"])
      expect(text).not.toContain(secret);
  });
});

describe("createExportHandler", () => {
  it("answers 401 without a user and loads nothing", async () => {
    let loaded = false;
    const handler = createExportHandler({
      getUser: async () => null,
      load: async () => {
        loaded = true;
        return source;
      },
      now: () => NOW,
    });
    expect((await handler()).status).toBe(401);
    expect(loaded).toBe(false);
  });

  it("serves the signed-in user's export as a JSON download that is never cached", async () => {
    const handler = createExportHandler({
      getUser: async () => ({ id: "user-1", email: "maker@example.test" }),
      load: async (id) => {
        expect(id).toBe("user-1");
        return source;
      },
      now: () => NOW,
    });
    const response = await handler();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="feedyourbusiness-export-2026-11-05.json"',
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as { feed: unknown[] };
    expect(body.feed).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain(EXCERPT);
  });

  it("logs the error class only when loading fails", async () => {
    const logs: string[] = [];
    const handler = createExportHandler({
      getUser: async () => ({ id: "user-1", email: null }),
      load: async () => {
        throw new TypeError("maker@example.test broke");
      },
      now: () => NOW,
      log: (m) => logs.push(m),
    });
    expect((await handler()).status).toBe(500);
    expect(logs).toEqual(["[export] failed: TypeError"]);
  });
});
