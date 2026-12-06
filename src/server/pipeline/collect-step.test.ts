import { describe, expect, it, vi } from "vitest";
import { LlmCapError, LlmRefusalError } from "@/server/llm/llm";
import { sources } from "@/sources/registry";
import type { CollectedPost, CollectSource } from "@/sources/types";
import {
  BATCH_SIZE,
  createCollectStep,
  type Classifier,
  type ClassifyItem,
  type CollectCounts,
  type Label,
} from "./collect-step";
import { FakeCollectStore } from "./fakes";
import type { Job } from "./ports";

/**
 * The collect step (docs/PLAN.md 7.3, steps 5 to 9) with a fake store and a fake classifier: what is
 * dropped before the model, what is classified, what is stored and linked, and the term counts.
 */

const NOW = new Date("2026-10-17T09:00:00Z");
const SINCE = new Date("2026-10-15T09:00:00Z");
const hash = (source: string, key: string) => `h:${source}:${key.toLowerCase()}`;

const hn = sources.find((s) => s.id === "hackernews") as CollectSource;
const collectSources = sources.filter((s): s is CollectSource => s.mode === "collect");

const LINKS: Record<string, (id: string) => string> = {
  hackernews: (id) => `https://news.ycombinator.com/item?id=${id}`,
  bluesky: (id) => `https://bsky.app/profile/did:plc:example/post/${id}`,
  reddit: (id) => `https://www.reddit.com/r/SaaS/comments/${id}/x/`,
  x: (id) => `https://x.com/i/web/status/${id}`,
};

function post(id: string, over: Partial<CollectedPost> = {}, source = "hackernews"): CollectedPost {
  return {
    externalId: id,
    url: LINKS[source]!(id),
    excerpt: `Looking for a tool to chase invoices (${id})`,
    postedAt: new Date("2026-10-17T06:00:00Z"),
    authorKey: `example_author_${id}`,
    community: "Hacker News",
    termId: "t-invoice",
    nsfw: false,
    ...over,
  };
}

const job = (over: Partial<Job> = {}): Job => ({
  id: "job-1",
  kind: "collect",
  productId: "p1",
  source: "hackernews",
  status: "running",
  payload: { day: "2026-10-17" },
  attempts: 1,
  runAfter: NOW,
  ...over,
});

const NO_LABELS = { highlight: null, toolMentioned: null, competitorId: null, rival: null };

/** Labels every item with the relevance its excerpt asks for ("rel=NN"), 70 by default. */
function fakeClassifier(over: (item: ClassifyItem) => Partial<Label> = () => ({})) {
  return {
    classify: vi.fn<Classifier["classify"]>(async (_productId, items) =>
      items.map((item) => {
        const asked = /rel=(\d+)/.exec(item.excerpt);
        return {
          id: item.id,
          relevance: asked ? Number(asked[1]) : 70,
          category: "looking_for_tool" as const,
          reason: "Asks for a tool that chases invoices.",
          ...NO_LABELS,
          ...over(item),
        };
      }),
    ),
  };
}

function setup(classifier = fakeClassifier()) {
  const store = new FakeCollectStore();
  const step = createCollectStep({ store, classifier, hash, log: () => {} });
  const run = (
    posts: CollectedPost[],
    source: CollectSource = hn,
    j: Job = job(),
    terms = [
      { id: "t-invoice", term: "invoice tool" },
      { id: "t-fees", term: "late fees" },
    ],
  ) => step({ job: j, source, posts, now: NOW, since: SINCE, terms });
  return { store, classifier, run };
}

describe("the collect step", () => {
  it("classifies new posts, stores the relevant ones and links them to the product", async () => {
    const { store, classifier, run } = setup();
    const result = await run([post("1"), post("2", { excerpt: "Nothing to do with it rel=10" })]);
    expect(result).toEqual({ stored: 1, refused: 0 });
    expect(classifier.classify).toHaveBeenCalledTimes(1);
    expect([...store.posts.values()].map((p) => p.externalId)).toEqual(["1"]);
    const stored = [...store.posts.values()][0]!;
    expect(stored).toMatchObject({ authorHash: "h:hackernews:example_author_1" });
    expect(stored).not.toHaveProperty("authorKey");
    expect(store.links).toEqual([
      {
        productId: "p1",
        postId: stored.id,
        relevance: 70,
        category: "looking_for_tool",
        reason: "Asks for a tool that chases invoices.",
        ...NO_LABELS,
        termId: "t-invoice",
      },
    ]);
  });

  it("stores every label the classifier gives, with the term that found the post", async () => {
    const rival = {
      issue: "pricing" as const,
      sentiment: "negative" as const,
      switching: true,
      intent: "switching" as const,
      intentScore: 90,
      summary: "Finds the competitor too expensive.",
    };
    const { store, run } = setup(
      fakeClassifier(() => ({
        category: "mentions_competitor",
        highlight: { start: 0, end: 12 },
        toolMentioned: "Ledgerly",
        competitorId: "comp-ledgerly",
        rival,
      })),
    );
    await run([post("1", { termId: "t-fees" })]);
    expect(store.links[0]).toMatchObject({
      category: "mentions_competitor",
      highlight: { start: 0, end: 12 },
      toolMentioned: "Ledgerly",
      competitorId: "comp-ledgerly",
      rival,
      termId: "t-fees",
    });
  });

  it.each([
    ["past the excerpt", { start: 30, end: 300 }],
    ["empty", { start: 4, end: 4 }],
    ["backwards", { start: 9, end: 3 }],
    ["negative", { start: -1, end: 3 }],
    ["fractional", { start: 0.5, end: 3 }],
  ])("drops a highlight that is %s, and keeps the post", async (_label, highlight) => {
    const { store, run } = setup(fakeClassifier(() => ({ highlight })));
    expect(await run([post("1")])).toEqual({ stored: 1, refused: 0 });
    expect(store.links[0]!.highlight).toBeNull();
  });

  it("bounds a highlight by characters, not UTF-16 units, so one ending an emoji excerpt stays", async () => {
    const excerpt = "Need an invoice tool 🧾🧾";
    const end = Array.from(excerpt).length; // 23 characters, 25 UTF-16 units
    const { store, run } = setup(fakeClassifier(() => ({ highlight: { start: 8, end } })));
    await run([post("1", { excerpt })]);
    expect(store.links[0]!.highlight).toEqual({ start: 8, end });
    const over = setup(fakeClassifier(() => ({ highlight: { start: 8, end: end + 1 } })));
    await over.run([post("1", { excerpt })]);
    expect(over.store.links[0]!.highlight).toBeNull();
  });

  it("keeps a rival label only next to a tool or a competitor, and caps its lengths", async () => {
    const rival = {
      issue: "support" as const,
      sentiment: "mixed" as const,
      switching: false,
      intent: "complaint" as const,
      intentScore: 60,
      summary: "s".repeat(250),
    };
    const { store, run } = setup(
      fakeClassifier((item) =>
        item.excerpt.includes("(1)") ? { rival } : { rival, toolMentioned: "T".repeat(80) },
      ),
    );
    await run([post("1"), post("2")]);
    const [first, second] = store.links;
    expect(first!.rival).toBeNull();
    expect(second!.toolMentioned).toHaveLength(60);
    expect(second!.rival!.summary).toHaveLength(200);
  });

  it("skips a batch the model refuses, counts it, and carries on with the next", async () => {
    let call = 0;
    const labels = fakeClassifier();
    const classifier = {
      classify: vi.fn<Classifier["classify"]>(async (productId, items) => {
        if (call++ === 0) throw new LlmRefusalError();
        return labels.classify(productId, items);
      }),
    };
    const { store, run } = setup(classifier);
    const result = await run(Array.from({ length: 25 }, (_, i) => post(String(i + 1))));
    expect(result).toEqual({ stored: 5, refused: 1 });
    expect(store.links).toHaveLength(5);
    // The refused posts are not linked, so the next run classifies them again.
    expect(store.termStats[0]!.stats).toEqual([
      { termId: "t-invoice", fetched: 25, relevant: 5 },
      { termId: "t-fees", fetched: 0, relevant: 0 },
    ]);
  });

  it.each(["product_monthly", "global_daily"] as const)(
    "stops classifying at the %s spend cap, keeps what it stored, and says so in the result",
    async (cap) => {
      let call = 0;
      const labels = fakeClassifier();
      const classifier = {
        classify: vi.fn<Classifier["classify"]>(async (productId, items) => {
          if (call++ === 1) throw new LlmCapError(cap);
          return labels.classify(productId, items);
        }),
      };
      const { store, run } = setup(classifier);
      const result = await run(Array.from({ length: 45 }, (_, i) => post(String(i + 1))));
      expect(result).toEqual({ stored: 20, refused: 0, capped: cap });
      expect(classifier.classify).toHaveBeenCalledTimes(2);
      expect(store.links).toHaveLength(20);
      expect(store.termStats[0]!.stats[0]).toEqual({
        termId: "t-invoice",
        fetched: 45,
        relevant: 20,
      });
    },
  );

  it("lets any other classifier error fail the job, so it is retried", async () => {
    const classifier = {
      classify: vi.fn<Classifier["classify"]>(async () => {
        throw new TypeError("boom");
      }),
    };
    const { run } = setup(classifier);
    await expect(run([post("1")])).rejects.toBeInstanceOf(TypeError);
  });

  it("discards not_relevant and anything under 40", async () => {
    const classifier = fakeClassifier((item) =>
      item.excerpt.includes("(3)") ? { category: "not_relevant", relevance: 90 } : {},
    );
    const { store, run } = setup(classifier);
    await run([
      post("1", { excerpt: "Borderline (1) rel=40" }),
      post("2", { excerpt: "Weak (2) rel=39" }),
      post("3"),
    ]);
    expect([...store.posts.values()].map((p) => p.externalId)).toEqual(["1"]);
  });

  it("never stores a suppressed author, from any source, and never sends one to the model", async () => {
    for (const source of collectSources) {
      const { store, classifier, run } = setup();
      const posts = [post("1", {}, source.id), post("2", {}, source.id)];
      store.suppression.add(`${source.id}|${hash(source.id, "example_author_1")}`);
      await run(posts, source, job({ source: source.id }));
      expect(
        [...store.posts.values()].map((p) => p.externalId),
        source.id,
      ).toEqual(["2"]);
      const sent = classifier.classify.mock.calls.flatMap(([, items]) => items);
      expect(sent.map((i) => i.excerpt).join(" "), source.id).not.toContain("(1)");
    }
  });

  it("refuses a suppressed author even when the pre-check misses it (ingest_post decides)", async () => {
    const { store, run } = setup();
    store.suppressedAtIngest.add(hash("hackernews", "example_author_1"));
    expect(await run([post("1")])).toEqual({ stored: 0, refused: 0 });
    expect(store.links).toEqual([]);
  });

  it("skips posts this product already has, without classifying them again", async () => {
    const { store, classifier, run } = setup();
    await run([post("1")]);
    classifier.classify.mockClear();
    expect(await run([post("1"), post("2")])).toEqual({ stored: 1, refused: 0 });
    expect(classifier.classify.mock.calls[0]![1].map((i) => i.excerpt)).toEqual([
      expect.stringContaining("(2)"),
    ]);
    expect(store.links).toHaveLength(2);
  });

  it("classifies a post stored for another product for this one, and links the same row", async () => {
    const { store, classifier, run } = setup();
    await run([post("1")], hn, job({ productId: "p-other" }));
    classifier.classify.mockClear();
    expect(await run([post("1")])).toEqual({ stored: 1, refused: 0 });
    expect(classifier.classify).toHaveBeenCalledWith("p1", [
      expect.objectContaining({ source: "hackernews" }),
    ]);
    expect(store.posts.size).toBe(1);
    expect(store.links.map((l) => l.productId)).toEqual(["p-other", "p1"]);
    expect(new Set(store.links.map((l) => l.postId)).size).toBe(1);
  });

  it("drops before the model: NSFW, outside the window, placeholder authors, off-host links, long excerpts and repeats", async () => {
    const { store, classifier, run } = setup();
    await run([
      post("1"),
      post("2", { nsfw: true }),
      post("3", { postedAt: new Date("2026-10-15T08:00:00Z") }),
      post("4", { authorKey: "[deleted]" }),
      post("5", { authorKey: "  @ " }),
      post("6", { url: "https://evil.example/item?id=6" }),
      post("7", { url: "http://news.ycombinator.com/item?id=7" }),
      post("8", { excerpt: "x".repeat(281) }),
      post("1"),
    ]);
    const sent = classifier.classify.mock.calls.flatMap(([, items]) => items);
    expect(sent).toHaveLength(1);
    expect([...store.posts.values()].map((p) => p.externalId)).toEqual(["1"]);
  });

  it("sends the model only an opaque id, the source, the community and the excerpt, 20 at a time", async () => {
    const { classifier, run } = setup();
    await run(Array.from({ length: 45 }, (_, i) => post(String(i + 1))));
    const batches = classifier.classify.mock.calls.map(([, items]) => items);
    expect(batches.map((b) => b.length)).toEqual([BATCH_SIZE, BATCH_SIZE, 5]);
    for (const item of batches.flat()) {
      expect(Object.keys(item).sort()).toEqual(["community", "excerpt", "id", "source"]);
      expect(item.id).toMatch(/^\d{1,2}$/);
    }
  });

  it("ignores labels for ids it did not send", async () => {
    const classifier = {
      classify: vi.fn<Classifier["classify"]>(async (_p, items) => [
        { id: "999", relevance: 99, category: "wish", reason: "Invented.", ...NO_LABELS },
        ...items.map((i) => ({
          id: i.id,
          relevance: 80,
          category: "wish" as const,
          reason: "A wish.",
          ...NO_LABELS,
        })),
      ]),
    };
    const { store, run } = setup(classifier);
    expect(await run([post("1")])).toEqual({ stored: 1, refused: 0 });
    expect(store.links).toHaveLength(1);
  });

  it("adds the per-term counts once per job: posts fetched and posts kept", async () => {
    const { store, run } = setup();
    const posts = [
      post("1"),
      post("2", { excerpt: "Weak rel=20" }),
      post("3", { termId: "t-fees" }),
      post("4", { termId: null }),
    ];
    await run(posts);
    await run(posts); // the same job again, after a crash
    expect(store.termStats).toEqual([
      {
        jobId: "job-1",
        day: "2026-10-17",
        source: "hackernews",
        stats: [
          { termId: "t-invoice", fetched: 2, relevant: 1 },
          { termId: "t-fees", fetched: 1, relevant: 1 },
        ],
      },
    ]);
  });

  it("counts every term the run asked about, so a term that finds nothing still rotates", async () => {
    const { store, run } = setup();
    await run([post("1")], hn, job(), [
      { id: "t-invoice", term: "invoice tool" },
      { id: "t-empty", term: "nothing matches this" },
    ]);
    expect(store.termStats[0]!.stats).toEqual([
      { termId: "t-invoice", fetched: 1, relevant: 1 },
      { termId: "t-empty", fetched: 0, relevant: 0 },
    ]);
  });

  it("makes no model call when nothing is left to classify", async () => {
    const { classifier, run } = setup();
    expect(await run([post("1", { nsfw: true })])).toEqual({ stored: 0, refused: 0 });
    expect(classifier.classify).not.toHaveBeenCalled();
  });
});

describe("backstops after review (8.2, D5)", () => {
  const rival = {
    issue: "support" as const,
    sentiment: "mixed" as const,
    switching: false,
    intent: "complaint" as const,
    intentScore: 60,
    summary: "Slow support replies.",
  };

  it.each(["@someone", "u/someone", "a@example.test", "https://x.example/a", "   "])(
    "never keeps %j as the tool mentioned, nor a rival label next to it",
    async (tool) => {
      const { store, run } = setup(fakeClassifier(() => ({ toolMentioned: tool, rival })));
      await run([post("1")]);
      expect(store.links[0]!.toolMentioned).toBeNull();
      expect(store.links[0]!.rival).toBeNull();
    },
  );

  it("drops a post with an invalid date before the model", async () => {
    const { classifier, run } = setup();
    await run([post("1", { postedAt: new Date("not a date") })]);
    expect(classifier.classify).not.toHaveBeenCalled();
  });
});

describe("the runner's time budget and model failures (review)", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => post(String(i + 1)));

  it("stops between batches when too little time is left, and says the rest is deferred", async () => {
    let left = 200_000;
    const classifier = fakeClassifier();
    const slow = vi.fn<Classifier["classify"]>(async (productId, items) => {
      left -= 130_000; // each batch takes about two minutes
      return classifier.classify(productId, items);
    });
    const store = new FakeCollectStore();
    const step = createCollectStep({ store, classifier: { classify: slow }, hash });
    const result = await step({
      job: job(),
      source: hn,
      posts: many(60),
      now: NOW,
      since: SINCE,
      terms: [{ id: "t-invoice", term: "invoice tool" }],
      timeLeft: () => left,
    });
    expect(slow).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ stored: 20, deferred: true });
  });

  it("skips and counts a batch whose answer never matches the schema, and carries on", async () => {
    const classifier = fakeClassifier();
    let calls = 0;
    const flaky = vi.fn<Classifier["classify"]>(async (productId, items) => {
      if (calls++ === 0) throw Object.assign(new Error("schema"), { name: "LlmSchemaError" });
      return classifier.classify(productId, items);
    });
    const store = new FakeCollectStore();
    const step = createCollectStep({ store, classifier: { classify: flaky }, hash });
    const result = await step({ job: job(), source: hn, posts: many(40), now: NOW, since: SINCE });
    expect(result).toMatchObject({ stored: 20, invalid: 1 });
  });

  it("stops at a model outage, keeps what it stored, and reports it", async () => {
    const outage = vi.fn<Classifier["classify"]>(async () => {
      throw Object.assign(new Error("529"), { name: "LlmUnavailableError" });
    });
    const store = new FakeCollectStore();
    const step = createCollectStep({ store, classifier: { classify: outage }, hash });
    const result = await step({ job: job(), source: hn, posts: many(40), now: NOW, since: SINCE });
    expect(outage).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ stored: 0, unavailable: true });
  });

  it("drops a rival summary or a reason that names a person or a link (D5)", async () => {
    const { store, run } = setup(
      fakeClassifier(() => ({
        toolMentioned: "Billfast",
        reason: "Asked by u/someone about invoices.",
        rival: {
          issue: "pricing" as const,
          sentiment: "negative" as const,
          switching: false,
          intent: "complaint" as const,
          intentScore: 60,
          summary: "u/someone finds Billfast too pricey",
        },
      })),
    );
    await run([post("1")]);
    expect(store.links[0]!.rival).toBeNull();
    expect(store.links[0]!.reason).not.toMatch(/u\/someone/);
  });
});

describe("counts-only log of what each run kept and dropped (the founder, 26 Nov 2026)", () => {
  it("counts every post once, by the step that dropped it, and logs counts only", async () => {
    const lines: string[] = [];
    const classifier = fakeClassifier((item) =>
      item.excerpt.includes("not-relevant") ? { category: "not_relevant", relevance: 0 } : {},
    );
    const store = new FakeCollectStore();
    store.suppression.add(`hackernews|${hash("hackernews", "example_author_sup")}`);
    store.suppressedAtIngest.add(hash("hackernews", "example_author_late"));
    let counts: CollectCounts | undefined;
    const step = createCollectStep({
      store,
      classifier,
      hash,
      log: (line, c) => {
        lines.push(line);
        counts = c;
      },
    });
    const posts = [
      post("1"),
      post("1"), // duplicate
      post("2", { nsfw: true }),
      post("3", { postedAt: new Date("2026-10-01T00:00:00Z") }),
      post("4", { excerpt: "" }),
      post("5", { url: "https://evil.example/item?id=5" }),
      post("6", { authorKey: "[deleted]" }),
      post("7", { authorKey: "example_author_sup" }),
      post("8", { excerpt: "rel=5 a" }),
      post("9", { excerpt: "rel=15 b" }),
      post("10", { excerpt: "rel=25 c" }),
      post("11", { excerpt: "rel=39 d" }),
      post("12", { excerpt: "not-relevant e" }),
      post("13", { excerpt: "rel=140 f" }),
      post("14", { authorKey: "example_author_late" }),
      post("15", { excerpt: "rel=40 g" }),
    ];
    const out = await step({ job: job(), source: hn, posts, now: NOW, since: SINCE });

    expect(out.stored).toBe(2);
    expect(counts).toEqual({
      received: 16,
      dropped: {
        duplicate: 1,
        nsfw: 1,
        outsideWindow: 1,
        excerpt: 1,
        linkHost: 1,
        placeholderAuthor: 1,
        suppressed: 1,
        alreadyLinked: 0,
      },
      classified: 9,
      unlabeled: 0,
      notRelevant: 1,
      below: { "0-9": 1, "10-19": 1, "20-29": 1, "30-39": 1 },
      outOfRange: 1,
      refusedPosts: 0,
      invalidPosts: 0,
      notClassified: 0,
      refusedAtIngest: 1,
      stored: 2,
    });

    // One line per run: the source, the job and numbers. No text, author, link or post id.
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[collect\] counts hackernews job-1 \{/);
    for (const secret of ["example_author", "Looking for", "rel=", "ycombinator", '"1"'])
      expect(lines[0]).not.toContain(secret);
  });

  it("counts posts already in the feed, refused or invalid batches, and the ones left for later", async () => {
    let call = 0;
    const classifier: Classifier = {
      classify: async (_p, items) => {
        call++;
        if (call === 1) throw new LlmRefusalError();
        if (call === 2) throw Object.assign(new Error("x"), { name: "LlmSchemaError" });
        if (call === 3)
          return items.slice(1).map((i) => ({
            id: i.id,
            relevance: 70,
            category: "looking_for_tool" as const,
            reason: "r",
            ...NO_LABELS,
          }));
        throw new LlmCapError("product_monthly");
      },
    };
    const store = new FakeCollectStore();
    let counts: CollectCounts | undefined;
    const step = createCollectStep({ store, classifier, hash, log: (_l, c) => void (counts = c) });
    const already = await store.ingest({
      source: "hackernews",
      externalId: "old",
      url: LINKS.hackernews!("old"),
      excerpt: "x",
      postedAt: NOW,
      authorHash: "h",
      community: null,
    });
    await store.link("p1", already!, {
      relevance: 50,
      category: "wish",
      reason: "r",
      highlight: null,
      toolMentioned: null,
      competitorId: null,
      rival: null,
      termId: null,
    });
    const many = Array.from({ length: BATCH_SIZE * 4 }, (_, i) => post(`n${i}`));
    await step({ job: job(), source: hn, posts: [post("old"), ...many], now: NOW, since: SINCE });
    expect(counts).toMatchObject({
      received: 1 + BATCH_SIZE * 4,
      dropped: { alreadyLinked: 1 },
      refusedPosts: BATCH_SIZE,
      invalidPosts: BATCH_SIZE,
      classified: BATCH_SIZE,
      unlabeled: 1,
      stored: BATCH_SIZE - 1,
      notClassified: BATCH_SIZE,
    });
  });

  /** Every post the source returned is in exactly one bucket ("classified" is a subtotal). */
  const bucketed = (c: CollectCounts) =>
    Object.values(c.dropped).reduce((a, b) => a + b, 0) +
    Object.values(c.below).reduce((a, b) => a + b, 0) +
    c.refusedPosts +
    c.invalidPosts +
    c.unlabeled +
    c.notRelevant +
    c.outOfRange +
    c.refusedAtIngest +
    c.stored +
    c.notClassified;

  it("puts every post in exactly one bucket when the model stops answering or time runs out", async () => {
    for (const stop of ["unavailable", "deferred"] as const) {
      let call = 0;
      const labels = fakeClassifier();
      const classifier: Classifier = {
        classify: async (p, items, o) => {
          if (++call === 2 && stop === "unavailable")
            throw Object.assign(new Error("x"), { name: "LlmUnavailableError" });
          return labels.classify(p, items, o);
        },
      };
      let counts: CollectCounts | undefined;
      const step = createCollectStep({
        store: new FakeCollectStore(),
        classifier,
        hash,
        log: (_l, c) => void (counts = c),
      });
      const many = Array.from({ length: BATCH_SIZE * 3 }, (_, i) => post(`m${i}`));
      await step({
        job: job(),
        source: hn,
        posts: [post("m0"), ...many],
        now: NOW,
        since: SINCE,
        ...(stop === "deferred" ? { timeLeft: () => (call < 2 ? 10 * 60_000 : 0) } : {}),
      });
      expect(counts, stop).toMatchObject({
        received: 1 + BATCH_SIZE * 3,
        stored: stop === "unavailable" ? BATCH_SIZE : BATCH_SIZE * 2,
        notClassified: stop === "unavailable" ? BATCH_SIZE * 2 : BATCH_SIZE,
      });
      expect(bucketed(counts!), stop).toBe(counts!.received);
    }
  });

  it("still logs the counts, marked failed, when the run throws", async () => {
    const lines: string[] = [];
    const store = new FakeCollectStore();
    store.ingest = async () => {
      throw Object.assign(new Error("db down"), { name: "IngestError" });
    };
    const step = createCollectStep({
      store,
      classifier: fakeClassifier(),
      hash,
      log: (line) => lines.push(line),
    });
    await expect(
      step({ job: job(), source: hn, posts: [post("1")], now: NOW, since: SINCE }),
    ).rejects.toThrow("db down");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"failed":true');
    expect(lines[0]).not.toContain("db down");
  });
});
