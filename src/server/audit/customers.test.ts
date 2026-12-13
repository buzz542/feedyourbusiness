import { describe, expect, it, vi } from "vitest";
import {
  beginCustomerSearch,
  customersView,
  pickBest,
  searchTerms,
  type CustomerDeps,
  type CustomerRow,
  type CustomerState,
  type CustomerStore,
  type RatePost,
  type Rated,
  type SearchPost,
} from "./customers";

/** The free audit's customers step (the founder, 13 Dec 2026), with every port faked. */

const NOW = new Date("2026-12-13T12:00:00Z");
const TOKEN = "t".repeat(64);
const Q = [
  "How do I find my first customers for a new software product?",
  "What tool shows who people recommend for invoicing?",
  "How can I find people complaining about my competitors?",
  "A fourth question that is never searched?",
];

class FakeStore implements CustomerStore {
  state: CustomerState | null = null;
  handle: string | null = null;
  startedAt: Date | null = null;
  checkedAt: Date | null = null;
  posts: CustomerRow[] = [];
  reserved = 0;
  constructor(public limitHit = false) {}
  async load() {
    return {
      state: this.state,
      handle: this.handle,
      startedAt: this.startedAt,
      checkedAt: this.checkedAt,
      posts: this.posts,
    };
  }
  async reserve(_t: string, now: Date) {
    if (this.state) return "already" as const;
    if (this.limitHit) return "limit" as const;
    this.state = "starting";
    this.startedAt = now;
    this.reserved += 1;
    return "reserved" as const;
  }
  async setHandle(_t: string, h: string) {
    if (this.state !== "starting") return false;
    this.state = "searching";
    this.handle = h;
    return true;
  }
  async claimPoll(_t: string, now: Date, every: number) {
    if (this.state !== "searching") return false;
    if (this.checkedAt && now.getTime() - this.checkedAt.getTime() < every * 1000) return false;
    this.checkedAt = now;
    return true;
  }
  async claimRating(_t: string, now: Date, lease: number) {
    const expired = this.checkedAt && now.getTime() - this.checkedAt.getTime() >= lease * 1000;
    if (this.state === "searching" || (this.state === "rating" && expired)) {
      this.state = "rating";
      this.checkedAt = now;
      return true;
    }
    return false;
  }
  async finish(_t: string, rows: CustomerRow[]) {
    if (this.state !== "rating") return false;
    this.posts = rows.slice(0, 5);
    this.state = rows.length > 0 ? "ready" : "none";
    this.handle = null;
    return true;
  }
  async fail() {
    if (this.state !== "starting" && this.state !== "searching" && this.state !== "rating")
      return false;
    this.state = "failed";
    this.handle = null;
    return true;
  }
}

const post = (i: number): SearchPost => ({
  id: `p${i}`,
  url: `https://www.reddit.com/r/SaaS/comments/abc${i}/x/`,
  community: "r/SaaS",
  excerpt: `Is there a tool that does this? number ${i}`,
  postedAt: new Date("2026-12-10T08:00:00Z"),
});

let clockNow = NOW;
function deps(over: Partial<CustomerDeps> = {}, store = new FakeStore()) {
  clockNow = NOW;
  const search = {
    start: vi.fn<(terms: string[], now: Date) => Promise<string | null>>(async () => "snap-1"),
    poll: vi.fn(
      async (): Promise<
        { kind: "pending" } | { kind: "failed" } | { kind: "done"; posts: SearchPost[] }
      > => ({ kind: "pending" }),
    ),
  };
  const rate = vi.fn(async (_p: unknown, posts: RatePost[]): Promise<Rated[]> =>
    posts.map((p, i) => ({
      id: p.id,
      relevance: 90 - i,
      category: "looking_for_tool",
      reason: `Asks for a tool like yours ${i}.`,
    })),
  );
  const d: CustomerDeps = {
    enabled: () => true,
    store,
    search,
    rate,
    clock: { now: () => clockNow },
    dailyLimit: 40,
    ...over,
  };
  return { d, store, search, rate };
}
const row = { token: TOKEN, brand: "Acme", domain: "acme.example", questions: Q };

describe("searchTerms", () => {
  it("takes the first three questions, without the question mark, each under 100 characters", () => {
    const t = searchTerms([...Q, "x".repeat(300) + "?"]);
    expect(t).toHaveLength(3);
    expect(t[0]).toBe("How do I find my first customers for a new software product");
    expect(searchTerms(["y".repeat(300)])[0]).toHaveLength(100);
  });
});

describe("beginCustomerSearch", () => {
  it("does nothing, and spends nothing, while the feature is off", async () => {
    const { d, store, search } = deps({ enabled: () => false });
    await beginCustomerSearch(d, row);
    expect(search.start).not.toHaveBeenCalled();
    expect(store.reserved).toBe(0);
  });

  it("reserves a place first, then starts the vendor search with three terms, once", async () => {
    const { d, store, search } = deps();
    await beginCustomerSearch(d, row);
    await beginCustomerSearch(d, row);
    expect(search.start).toHaveBeenCalledTimes(1);
    expect(search.start.mock.calls[0]![0]).toHaveLength(3);
    expect(store.state).toBe("searching");
    expect(store.handle).toBe("snap-1");
  });

  it("never calls the vendor when the daily limit is spent", async () => {
    const { d, search } = deps({}, new FakeStore(true));
    await beginCustomerSearch(d, row);
    expect(search.start).not.toHaveBeenCalled();
  });

  it("marks the search failed when the vendor will not start", async () => {
    const { d, store, search } = deps();
    search.start.mockResolvedValueOnce(null);
    await beginCustomerSearch(d, row);
    expect(store.state).toBe("failed");
  });

  it("says what happened: started, already, limit or failed", async () => {
    const a = deps();
    expect(await beginCustomerSearch(a.d, row)).toBe("started");
    expect(await beginCustomerSearch(a.d, row)).toBe("already");
    expect(await beginCustomerSearch(deps({}, new FakeStore(true)).d, row)).toBe("limit");
    expect(await beginCustomerSearch(deps({ enabled: () => false }).d, row)).toBe("off");
    const b = deps();
    b.search.start.mockResolvedValueOnce(null);
    expect(await beginCustomerSearch(b.d, row)).toBe("failed");
  });

  it("marks it failed, and does not throw, when the vendor call throws", async () => {
    const { d, store, search } = deps();
    search.start.mockRejectedValueOnce(new Error("boom"));
    await expect(beginCustomerSearch(d, row)).resolves.toBe("failed");
    expect(store.state).toBe("failed");
  });
});

describe("customersView", () => {
  const later = (seconds: number) => {
    clockNow = new Date(NOW.getTime() + seconds * 1000);
  };

  it("is off when the feature is off", async () => {
    const { d } = deps({ enabled: () => false });
    expect(await customersView(d, row)).toEqual({ kind: "off" });
  });

  it("starts the search itself on a first visit, and says searching while the vendor works", async () => {
    const { d, store, search } = deps();
    expect((await customersView(d, row)).kind).toBe("searching");
    expect(store.state).toBe("searching");
    expect(search.start).toHaveBeenCalledTimes(1);
    later(20);
    expect((await customersView(d, row)).kind).toBe("searching");
    expect(search.poll).toHaveBeenCalledTimes(1);
  });

  it("says busy, never a spinner, when today's searches are spent, and starts nothing", async () => {
    const { d, search } = deps({}, new FakeStore(true));
    expect(await customersView(d, row)).toEqual({ kind: "busy" });
    expect(search.start).not.toHaveBeenCalled();
  });

  it("asks the vendor at most once every ten seconds, however many views arrive", async () => {
    const { d, search } = deps();
    await beginCustomerSearch(d, row);
    later(20);
    await Promise.all(Array.from({ length: 8 }, () => customersView(d, row)));
    expect(search.poll).toHaveBeenCalledTimes(1);
    later(35);
    await customersView(d, row);
    expect(search.poll).toHaveBeenCalledTimes(2);
  });

  it("rates the posts when they arrive, keeps the best five, and says ready", async () => {
    const { d, store, search, rate } = deps();
    await beginCustomerSearch(d, row);
    later(20);
    search.poll.mockResolvedValueOnce({
      kind: "done",
      posts: Array.from({ length: 9 }, (_, i) => post(i)),
    });
    const view = await customersView(d, row);
    expect(view.kind).toBe("ready");
    if (view.kind !== "ready") return;
    expect(view.posts).toHaveLength(5);
    expect(view.posts[0]).toMatchObject({
      url: post(0).url,
      reason: "Asks for a tool like yours 0.",
    });
    expect(store.state).toBe("ready");
    // The model sees the brand, the questions and the posts, never a link.
    expect(JSON.stringify(rate.mock.calls[0]![1])).not.toContain("reddit.com");
  });

  it("pays for the rating once when many views find the search done at the same moment", async () => {
    const { d, search, rate } = deps();
    await beginCustomerSearch(d, row);
    later(20);
    search.poll.mockResolvedValue({ kind: "done", posts: [post(1), post(2), post(3)] });
    const views = await Promise.all(Array.from({ length: 6 }, () => customersView(d, row)));
    expect(rate).toHaveBeenCalledTimes(1);
    expect(views.filter((v) => v.kind === "ready").length).toBeGreaterThanOrEqual(1);
    // The views that lost the claim wait; none of them errors or fails the search.
    expect(views.every((v) => v.kind === "ready" || v.kind === "searching")).toBe(true);
  });

  it("is served from the store once ready, with no more vendor or model calls", async () => {
    const { d, search, rate } = deps();
    await beginCustomerSearch(d, row);
    later(20);
    search.poll.mockResolvedValueOnce({ kind: "done", posts: [post(1), post(2)] });
    await customersView(d, row);
    await customersView(d, row);
    expect(search.poll).toHaveBeenCalledTimes(1);
    expect(rate).toHaveBeenCalledTimes(1);
  });

  it("says none when no post is a good fit, and failed when the vendor fails", async () => {
    const a = deps();
    await beginCustomerSearch(a.d, row);
    later(20);
    a.search.poll.mockResolvedValueOnce({ kind: "done", posts: [post(1)] });
    a.rate.mockResolvedValueOnce([
      { id: "p1", relevance: 20, category: "not_relevant", reason: "No." },
    ]);
    expect((await customersView(a.d, row)).kind).toBe("none");

    const b = deps();
    await beginCustomerSearch(b.d, row);
    later(20);
    b.search.poll.mockResolvedValueOnce({ kind: "failed" });
    expect((await customersView(b.d, row)).kind).toBe("failed");
  });

  it("gives up on a search that has run for 45 minutes", async () => {
    const { d, store } = deps();
    store.state = "searching";
    store.handle = "snap-1";
    store.startedAt = NOW;
    later(46 * 60);
    expect((await customersView(d, row)).kind).toBe("failed");
    expect(store.state).toBe("failed");
  });

  it("fails a search stuck in starting for five minutes, so no one waits for ever", async () => {
    const { d, store } = deps();
    store.state = "starting";
    store.startedAt = NOW;
    later(60);
    expect((await customersView(d, row)).kind).toBe("searching");
    later(6 * 60);
    expect((await customersView(d, row)).kind).toBe("failed");
    expect(store.state).toBe("failed");
  });

  it("keeps a paid search alive through a hiccup: a throwing vendor check or model is retried", async () => {
    const { d, store, search, rate } = deps();
    await beginCustomerSearch(d, row);
    later(20);
    search.poll.mockRejectedValueOnce(new Error("network"));
    expect((await customersView(d, row)).kind).toBe("searching");
    expect(store.state).toBe("searching");

    later(40);
    search.poll.mockResolvedValue({ kind: "done", posts: [post(1)] });
    rate.mockRejectedValueOnce(new Error("model down"));
    expect((await customersView(d, row)).kind).toBe("searching");
    expect(store.state).toBe("rating");
    // While the lease is held, other views wait; after it, one takes over and finishes.
    later(60);
    expect((await customersView(d, row)).kind).toBe("searching");
    later(240);
    expect((await customersView(d, row)).kind).toBe("ready");
  });
});

describe("pickBest", () => {
  const rated = (id: string, relevance: number, category: Rated["category"]): Rated => ({
    id,
    relevance,
    category,
    reason: "Because.",
  });
  it("keeps relevance 50 or more in a buying category, best first, at most five", () => {
    const posts = ["a", "b", "c", "d", "e", "f", "g"].map((id, i) => ({ ...post(i), id }));
    const picked = pickBest(posts, [
      rated("a", 55, "looking_for_tool"),
      rated("b", 95, "pain_point"),
      rated("c", 49, "looking_for_tool"),
      rated("d", 99, "mentions_you"),
      rated("e", 80, "not_relevant"),
      rated("f", 70, "wish"),
      rated("g", 60, "mentions_competitor"),
    ]);
    expect(picked.map((p) => p.url)).toEqual(
      ["b", "f", "g", "a"].map((id) => posts.find((p) => p.id === id)!.url),
    );
  });
});
