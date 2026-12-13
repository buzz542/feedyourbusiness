import { describe, expect, it, vi } from "vitest";
import {
  assertGoogleRequest,
  googleQuery,
  parseGoogleThreads,
  searchGoogleThreads,
} from "./reddit-google";

/**
 * Reddit threads that rank on Google (the founder, 13 Dec 2026): one pinned vendor request per
 * search, and only Reddit thread links kept from the answer. Every result below is invented.
 */

const ZONE = "serp_api1";

describe("googleQuery", () => {
  it("asks Google for Reddit threads about a buyer's search, in English, top 10", () => {
    const url = new URL(googleQuery("airport transfer europe"));
    expect(url.origin + url.pathname).toBe("https://www.google.com/search");
    expect(url.searchParams.get("q")).toBe("best airport transfer europe reddit");
    expect(url.searchParams.get("brd_json")).toBe("1");
    expect(url.searchParams.get("num")).toBe("10");
    expect(url.searchParams.get("hl")).toBe("en");
    expect(url.searchParams.get("safe")).toBe("active");
  });

  it("does not double best or reddit", () => {
    expect(new URL(googleQuery("Best CRM for freelancers reddit")).searchParams.get("q")).toBe(
      "Best CRM for freelancers reddit",
    );
  });
});

describe("assertGoogleRequest", () => {
  const body = (over: Record<string, unknown> = {}) =>
    JSON.stringify({ zone: ZONE, url: googleQuery("crm"), format: "raw", ...over });

  it("allows only a POST to the vendor's /request with a Google search URL", () => {
    expect(() =>
      assertGoogleRequest("https://api.brightdata.com/request", "POST", body()),
    ).not.toThrow();
  });

  it("refuses any other path, method, host, field or target site", () => {
    for (const [url, method, b] of [
      ["https://api.brightdata.com/request", "GET", body()],
      ["https://api.brightdata.com/datasets/v3/trigger", "POST", body()],
      ["https://evil.example/request", "POST", body()],
      ["https://api.brightdata.com/request?x=1", "POST", body()],
      ["https://api.brightdata.com/request", "POST", body({ url: "https://www.reddit.com/r/x/" })],
      ["https://api.brightdata.com/request", "POST", body({ url: "https://www.google.com/maps" })],
      ["https://api.brightdata.com/request", "POST", body({ zone: "web unlocker!" })],
      ["https://api.brightdata.com/request", "POST", body({ extra: true })],
      ["https://api.brightdata.com/request", "POST", body({ format: "json" })],
      [
        "https://api.brightdata.com/request",
        "POST",
        body({ url: "https://www.google.com/search?q=x&brd_json=1" }),
      ],
      ["https://api.brightdata.com/request", "POST", body({ url: "not a url" })],
    ] as const)
      expect(() => assertGoogleRequest(url, method, b), `${method} ${url} ${b}`).toThrow();
  });
});

const answer = {
  organic: [
    {
      link: "https://www.reddit.com/r/TravelHacks/comments/abc123/best_airport_transfer_in_europe/",
      title: "Best airport transfer in Europe? : r/TravelHacks",
      global_rank: 1,
    },
    { link: "https://www.example-blog.test/best-transfers", title: "A blog", global_rank: 2 },
    {
      link: "https://old.reddit.com/r/EuropeTravel/comments/def456/shuttle_or_taxi/?utm_source=x",
      title: "Shuttle or taxi from the airport?",
      global_rank: 4,
    },
    {
      link: "https://www.reddit.com/user/someone/comments/zzz/x/",
      title: "Profile",
      global_rank: 5,
    },
    {
      link: "https://www.reddit.com/r/depression/comments/q1/x/",
      title: "Sensitive",
      global_rank: 6,
    },
    { link: "https://www.reddit.com/r/travel/", title: "A community page", global_rank: 7 },
  ],
};

describe("parseGoogleThreads", () => {
  it("keeps Reddit threads only, with a clean link, the community, the title and the place", () => {
    const threads = parseGoogleThreads(answer);
    expect(threads).toEqual([
      {
        url: "https://www.reddit.com/r/TravelHacks/comments/abc123/best_airport_transfer_in_europe/",
        community: "r/TravelHacks",
        title: "Best airport transfer in Europe?",
        position: 1,
      },
      {
        url: "https://www.reddit.com/r/EuropeTravel/comments/def456/shuttle_or_taxi/",
        community: "r/EuropeTravel",
        title: "Shuttle or taxi from the airport?",
        position: 4,
      },
    ]);
  });

  it("drops profile posts, sensitive communities and community pages", () => {
    const urls = parseGoogleThreads(answer)
      .map((t) => t.url)
      .join(" ");
    expect(urls).not.toMatch(/user|depression|r\/travel\/$/);
  });

  it("reads an answer with no organic results, or a broken one, as no threads", () => {
    expect(parseGoogleThreads({})).toEqual([]);
    expect(parseGoogleThreads({ organic: "nope" })).toEqual([]);
    expect(parseGoogleThreads(null)).toEqual([]);
  });
});

describe("searchGoogleThreads", () => {
  it("sends one pinned request with the token, and returns the threads", async () => {
    const fakeFetch = vi.fn(async () => new Response(JSON.stringify(answer), { status: 200 }));
    const threads = await searchGoogleThreads(
      { fetch: fakeFetch, token: "tok", zone: ZONE, userAgent: "FYB-test" },
      "airport transfer europe",
    );
    expect(threads).toHaveLength(2);
    const [url, init] = fakeFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.brightdata.com/request");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(JSON.parse(String(init.body))).toMatchObject({ zone: ZONE, format: "raw" });
  });

  it("throws on a vendor error, so a failed search is never shown as no threads", async () => {
    const fakeFetch = vi.fn(async () => new Response("no", { status: 401 }));
    await expect(
      searchGoogleThreads({ fetch: fakeFetch, token: "tok", zone: ZONE, userAgent: "x" }, "crm"),
    ).rejects.toThrow();
  });
});
