import { describe, expect, it, vi } from "vitest";
import { createGoHandler, type GoDeps } from "./go";

const NOW = new Date("2026-12-06T10:00:00Z");
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0";

function setup(found: { destination: string; platform: string | null; code: string } | null) {
  const lookup = vi.fn<GoDeps["lookup"]>(async () => found);
  const handle = createGoHandler({ lookup, clock: { now: () => NOW } });
  return { lookup, handle };
}
const request = (agent = BROWSER, method = "GET", headers: Record<string, string> = {}) =>
  new Request("https://app.example.test/go/abcdef0123", {
    method,
    headers: {
      "user-agent": agent,
      cookie: "session=secret",
      "x-forwarded-for": "203.0.113.9",
      ...headers,
    },
  });

describe("the /go redirect", () => {
  const found = {
    destination: "https://ledgerly.com/pricing",
    platform: "reddit",
    code: "abcdef0123",
  };

  it("counts the visit and sends the visitor on with UTM tags", async () => {
    const { handle, lookup } = setup(found);
    const response = await handle(request(), "abcdef0123");
    expect(response.status).toBe(302);
    const to = new URL(response.headers.get("location")!);
    expect(to.origin + to.pathname).toBe("https://ledgerly.com/pricing");
    expect(to.searchParams.get("utm_source")).toBe("reddit");
    expect(to.searchParams.get("utm_content")).toBe("abcdef0123");
    expect(lookup).toHaveBeenCalledWith("abcdef0123", NOW, true);
  });

  it("sets no cookie, and is never cached", async () => {
    const { handle } = setup(found);
    const response = await handle(request(), "abcdef0123");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("passes the database nothing but the code, the time and whether to count", async () => {
    const { handle, lookup } = setup(found);
    await handle(request(), "abcdef0123");
    expect(JSON.stringify(lookup.mock.calls)).not.toMatch(/203\.0\.113|Firefox|secret/);
  });

  it("still redirects a crawler or a preview, without counting it", async () => {
    const { handle, lookup } = setup(found);
    const response = await handle(request("Slackbot-LinkExpanding 1.0"), "abcdef0123");
    expect(response.status).toBe(302);
    expect(lookup).toHaveBeenCalledWith("abcdef0123", NOW, false);
    await handle(request(BROWSER, "HEAD"), "abcdef0123");
    expect(lookup).toHaveBeenLastCalledWith("abcdef0123", NOW, false);
    await handle(request(BROWSER, "GET", { "sec-purpose": "prefetch" }), "abcdef0123");
    expect(lookup).toHaveBeenLastCalledWith("abcdef0123", NOW, false);
  });

  it("returns 404 for a malformed or unknown code, without asking the database for a bad one", async () => {
    const bad = setup(found);
    expect((await bad.handle(request(), "../etc/passwd")).status).toBe(404);
    expect(bad.lookup).not.toHaveBeenCalled();
    const unknown = setup(null);
    expect((await unknown.handle(request(), "ffffffffff")).status).toBe(404);
  });

  it("answers 503 when the database fails, and logs only the error class", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const handle = createGoHandler({
      lookup: async () => {
        throw new TypeError("secret detail");
      },
      clock: { now: () => NOW },
    });
    const response = await handle(request(), "abcdef0123");
    expect(response.status).toBe(503);
    expect(log.mock.calls.flat().join(" ")).not.toContain("secret detail");
    log.mockRestore();
  });

  it("refuses a stored destination whose host a browser would read differently", async () => {
    const { handle } = setup({
      destination: "https://evil.test\\.ledgerly.com/",
      platform: null,
      code: "abcdef0123",
    });
    expect((await handle(request(), "abcdef0123")).status).toBe(404);
  });

  it("refuses to redirect off the site if a stored destination is not https", async () => {
    const { handle } = setup({
      destination: "javascript:alert(1)",
      platform: null,
      code: "abcdef0123",
    });
    expect((await handle(request(), "abcdef0123")).status).toBe(404);
  });
});
