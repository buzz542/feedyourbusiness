import { describe, expect, it } from "vitest";
import {
  checkDestination,
  countsAsVisit,
  isCode,
  isSafeDestination,
  shortLink,
  withUtm,
} from "./links";

describe("a destination", () => {
  const site = "https://www.ledgerly.com/";

  it.each([
    ["https://ledgerly.com/pricing", "https://ledgerly.com/pricing"],
    ["https://www.ledgerly.com", "https://www.ledgerly.com/"],
    ["https://docs.ledgerly.com/start?x=1#top", "https://docs.ledgerly.com/start?x=1"],
    ["ledgerly.com/pricing", "https://ledgerly.com/pricing"],
    ["http://ledgerly.com/", "https://ledgerly.com/"],
  ])("accepts %s", (raw, expected) => expect(checkDestination(raw, site)).toBe(expected));

  it.each([
    "https://evil.example/",
    "https://ledgerly.com.evil.example/",
    "https://notledgerly.com/",
    "https://ledgerly.com@evil.example/",
    "https://user:pw@ledgerly.com/",
    "https://ledgerly.com:8443/",
    "javascript:alert(1)",
    "https://www.reddit.com/r/saas",
    "",
    "not a url",
    `https://ledgerly.com/${"a".repeat(500)}`,
  ])("refuses %s", (raw) => expect(checkDestination(raw, site)).toBeNull());

  it("refuses everything when the product has no site", () => {
    expect(checkDestination("https://ledgerly.com/", null)).toBeNull();
  });
});

describe("UTM tags", () => {
  it("adds source, medium, campaign and the link's code, replacing any the page already had", () => {
    const url = new URL(
      withUtm(
        "https://ledgerly.com/pricing?plan=pro&utm_source=old&utm_term=keep",
        "reddit",
        "abcdef0123",
      ),
    );
    expect(url.searchParams.get("plan")).toBe("pro");
    expect(url.searchParams.get("utm_source")).toBe("reddit");
    expect(url.searchParams.get("utm_medium")).toBe("reply");
    expect(url.searchParams.get("utm_campaign")).toBe("feedyourbusiness");
    expect(url.searchParams.get("utm_content")).toBe("abcdef0123");
    expect(url.searchParams.get("utm_term")).toBe("keep");
  });

  it("uses a neutral source when the link has no platform", () => {
    expect(
      new URL(withUtm("https://ledgerly.com/", null, "abcdef0123")).searchParams.get("utm_source"),
    ).toBe("feedyourbusiness");
  });
});

describe("codes and short links", () => {
  it("knows a code", () => {
    expect(isCode("abcdef0123")).toBe(true);
    for (const bad of ["", "ABCDEF0123", "abcdef012", "abcdef01234", "abcdef012g", "../etc/passwd"])
      expect(isCode(bad)).toBe(false);
  });

  it("builds the short link from the site address", () => {
    expect(shortLink("https://app.example.test/", "abcdef0123")).toBe(
      "https://app.example.test/go/abcdef0123",
    );
  });
});

describe("which visits are counted", () => {
  const ok = {
    method: "GET",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0",
    headers: new Headers(),
  };

  it("counts an ordinary browser visit", () => expect(countsAsVisit(ok)).toBe(true));

  it.each([
    ["a HEAD request", { ...ok, method: "HEAD" }],
    ["no user agent", { ...ok, userAgent: "" }],
    ["a crawler", { ...ok, userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" }],
    ["a link preview", { ...ok, userAgent: "Slackbot-LinkExpanding 1.0" }],
    ["Bluesky's card fetcher", { ...ok, userAgent: "Bluesky Cardyb/1.1" }],
    ["curl", { ...ok, userAgent: "curl/8.5.0" }],
    ["a prefetch", { ...ok, headers: new Headers({ "sec-purpose": "prefetch" }) }],
    ["an old prefetch header", { ...ok, headers: new Headers({ purpose: "prefetch" }) }],
  ])("does not count %s", (_n, visit) => expect(countsAsVisit(visit)).toBe(false));
});

describe("following a stored destination", () => {
  it("follows a plain https host", () => {
    expect(isSafeDestination("https://ledgerly.com/pricing?x=1")).toBe(true);
    expect(isSafeDestination("https://docs.Ledgerly.com/")).toBe(true);
  });

  it.each([
    "https://evil.test\\.ledgerly.com/",
    "https://evil.test .ledgerly.com/",
    "https://evil%2Etest.ledgerly.com/",
    "https://user@ledgerly.com/",
    "https://ledgerly.com:8443/",
    "http://ledgerly.com/",
    "javascript:alert(1)",
    "https:///ledgerly.com",
    "",
  ])("refuses %s", (d) => expect(isSafeDestination(d)).toBe(false));
});
