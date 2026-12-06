import { countsAsVisit, isCode, withUtm } from "./links";

/**
 * The redirect behind /go/<code>. Thin on purpose: it asks the database for the destination (and,
 * for a real visit, adds one to today's counter), then sends the visitor on with UTM tags. It sets
 * no cookie and passes nothing about the visitor to anyone: not the address, not the browser.
 */

export interface GoDeps {
  /** record_link_click: the destination for a code, counting the visit when `count` is true. */
  lookup(
    code: string,
    now: Date,
    count: boolean,
  ): Promise<{ destination: string; platform: string | null; code: string } | null>;
  clock: { now: () => Date };
}

/** A stored destination is always https; anything else is never followed. */
const HTTPS = /^https:\/\//;

const plain = (status: number, body: string) =>
  new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

export function createGoHandler(deps: GoDeps) {
  return async function go(request: Request, code: string): Promise<Response> {
    if (!isCode(code)) return plain(404, "Not found");
    const count = countsAsVisit({
      method: request.method,
      userAgent: request.headers.get("user-agent"),
      headers: request.headers,
    });
    let found: Awaited<ReturnType<GoDeps["lookup"]>>;
    try {
      found = await deps.lookup(code, deps.clock.now(), count);
    } catch (error) {
      console.error(`[go] lookup failed: ${error instanceof Error ? error.name : "Error"}`);
      return plain(503, "Try again in a minute");
    }
    if (!found || !HTTPS.test(found.destination)) return plain(404, "Not found");
    return new Response(null, {
      status: 302,
      headers: {
        location: withUtm(found.destination, found.platform, found.code),
        "cache-control": "no-store",
      },
    });
  };
}
