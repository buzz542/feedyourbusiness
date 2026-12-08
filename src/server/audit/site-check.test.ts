import { describe, expect, it } from "vitest";
import { OwnSiteError, type OwnSitePage } from "@/server/net/own-site";
import { checkSite, SITE_CHECK_COPY, type SiteCheckOutcome } from "./site-check";

/** The Get found own-site check (docs/TASKS.md G4). A fake fetch and invented pages. */

const SITE = "https://acme.example/";
const BODY = "Acme turns a photo of a receipt into an invoice in seconds. ".repeat(10);
const page = (body: string, url = SITE): OwnSitePage => ({ url, contentType: "text/html", body });
const text = (body: string, url: string): OwnSitePage => ({ url, contentType: "text/plain", body });

const HOME = `<!doctype html><html><head>
<title>Acme Invoices: send invoices from your phone</title>
<meta name="description" content="Acme turns a photo of a receipt into an invoice, so freelancers get paid without a spreadsheet.">
<link rel="canonical" href="https://acme.example/">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Acme"}</script>
</head><body><h1>Invoices for freelancers</h1>
<main><p>${BODY}</p><a href="/pricing">Pricing</a></main></body></html>`;

type Answer = OwnSitePage | OwnSiteError;
function fake(routes: Record<string, Answer>) {
  const calls: string[] = [];
  const fetchPage = async (url: string): Promise<OwnSitePage> => {
    calls.push(url);
    const answer = routes[url];
    if (!answer)
      throw new OwnSiteError("http_status", "acme.example", "The site answered 404", 404);
    if (answer instanceof OwnSiteError) throw answer;
    return answer;
  };
  return { fetchPage, calls };
}
const good = (): Record<string, Answer> => ({
  [SITE]: page(HOME),
  "https://acme.example/robots.txt": text(
    "User-agent: *\nAllow: /\n",
    "https://acme.example/robots.txt",
  ),
  "https://acme.example/sitemap.xml": new OwnSiteError(
    "unsupported_type",
    "acme.example",
    "Not HTML",
  ),
  "https://acme.example/pricing": page("<h1>Pricing</h1>", "https://acme.example/pricing"),
});

const checked = (o: SiteCheckOutcome) => {
  if (o.kind !== "checked") throw new Error("expected a check");
  return o;
};
const byId = (o: SiteCheckOutcome, id: string) => checked(o).checks.find((c) => c.id === id)!;

describe("checkSite", () => {
  it("passes a healthy site on every check, with no steps", async () => {
    const out = checked(await checkSite(SITE, fake(good())));
    expect(out.checks.map((c) => c.id)).toEqual([
      "indexable",
      "canonical",
      "title",
      "description",
      "h1",
      "sitemap",
      "structured",
      "plain_text",
      "pricing",
    ]);
    expect(out.checks.every((c) => c.ok && c.steps.length === 0)).toBe(true);
  });

  it("only ever asks for the user's own site, one page at a time, at most five pages", async () => {
    const f = fake(good());
    await checkSite(SITE, f);
    expect(f.calls.length).toBeLessThanOrEqual(5);
    expect(f.calls.every((u) => new URL(u).hostname === "acme.example")).toBe(true);
    expect(f.calls[0]).toBe(SITE);
  });

  it("fails indexable for a noindex tag, with the step that removes it", async () => {
    const routes = good();
    routes[SITE] = page(HOME.replace("<title>", '<meta name="robots" content="noindex"><title>'));
    const c = byId(await checkSite(SITE, fake(routes)), "indexable");
    expect(c.ok).toBe(false);
    expect(c.steps.join(" ")).toMatch(/noindex/);
  });

  it("fails indexable when robots.txt blocks the home page for everyone, and passes when it blocks only elsewhere", async () => {
    const routes = good();
    routes["https://acme.example/robots.txt"] = text("User-agent: *\nDisallow: /\n", "x");
    const blocked = byId(await checkSite(SITE, fake(routes)), "indexable");
    expect(blocked.ok).toBe(false);
    expect(blocked.steps.join(" ")).toMatch(/robots\.txt/);
    routes["https://acme.example/robots.txt"] = text("User-agent: *\nDisallow: /admin\n", "x");
    expect(byId(await checkSite(SITE, fake(routes)), "indexable").ok).toBe(true);
  });

  it("treats a missing robots.txt as allowed", async () => {
    const routes = good();
    delete routes["https://acme.example/robots.txt"];
    expect(byId(await checkSite(SITE, fake(routes)), "indexable").ok).toBe(true);
  });

  it("fails canonical, title length, description length and h1 count with a step each", async () => {
    const routes = good();
    routes[SITE] = page(
      `<html><head><title>Hi</title><meta name="description" content="Short."></head><body><h1>A</h1><h1>B</h1><main><p>${BODY}</p></main></body></html>`,
    );
    const out = await checkSite(SITE, fake(routes));
    for (const id of ["canonical", "title", "description", "h1"]) {
      const c = byId(out, id);
      expect(c.ok, id).toBe(false);
      expect(c.steps.length, id).toBeGreaterThan(0);
    }
    expect(byId(out, "h1").steps.join(" ")).toMatch(/one h1/i);
  });

  it("fails a missing h1 with its own step", async () => {
    const routes = good();
    routes[SITE] = page(HOME.replace("<h1>Invoices for freelancers</h1>", ""));
    const c = byId(await checkSite(SITE, fake(routes)), "h1");
    expect(c.ok).toBe(false);
    expect(c.steps.join(" ")).toMatch(/Add one h1/);
  });

  it("fails a title or description that is too long", async () => {
    const routes = good();
    routes[SITE] = page(
      HOME.replace(/<title>.*<\/title>/, `<title>${"Long ".repeat(30)}</title>`).replace(
        /content="Acme turns[^"]*"/,
        `content="${"word ".repeat(60)}"`,
      ),
    );
    const out = await checkSite(SITE, fake(routes));
    expect(byId(out, "title").ok).toBe(false);
    expect(byId(out, "description").ok).toBe(false);
  });

  it("fails structured data and plain text for a page that only mounts a script", async () => {
    const routes = good();
    routes[SITE] = page(
      `<html><head><title>Acme Invoices: send invoices from your phone</title></head><body><div id="root"></div><script src="/a.js"></script></body></html>`,
    );
    const out = await checkSite(SITE, fake(routes));
    expect(byId(out, "structured").ok).toBe(false);
    expect(byId(out, "plain_text").ok).toBe(false);
    expect(byId(out, "plain_text").steps.join(" ")).toMatch(/scripts/);
  });

  it("finds the sitemap named in robots.txt, and fails when it cannot be reached", async () => {
    const routes = good();
    delete routes["https://acme.example/sitemap.xml"];
    routes["https://acme.example/robots.txt"] = text(
      "User-agent: *\nAllow: /\nSitemap: https://acme.example/maps/site.xml\n",
      "x",
    );
    routes["https://acme.example/maps/site.xml"] = new OwnSiteError(
      "unsupported_type",
      "acme.example",
      "xml",
    );
    expect(byId(await checkSite(SITE, fake(routes)), "sitemap").ok).toBe(true);
    delete routes["https://acme.example/maps/site.xml"];
    const c = byId(await checkSite(SITE, fake(routes)), "sitemap");
    expect(c.ok).toBe(false);
    expect(c.steps.join(" ")).toMatch(/sitemap\.xml/);
  });

  it("ignores a Sitemap line that points to another site", async () => {
    const routes = good();
    delete routes["https://acme.example/sitemap.xml"];
    routes["https://acme.example/robots.txt"] = text(
      "Sitemap: https://other.example/sitemap.xml\n",
      "x",
    );
    const f = fake(routes);
    expect(byId(await checkSite(SITE, f), "sitemap").ok).toBe(false);
    expect(f.calls.some((u) => u.includes("other.example"))).toBe(false);
  });

  it("finds a pricing page from a link on the home page, else tries /pricing once, else fails", async () => {
    const routes = good();
    routes[SITE] = page(HOME.replace('href="/pricing"', 'href="/plans"'));
    routes["https://acme.example/plans"] = page("<h1>Plans</h1>", "https://acme.example/plans");
    expect(byId(await checkSite(SITE, fake(routes)), "pricing").ok).toBe(true);

    const bare = good();
    bare[SITE] = page(HOME.replace('<a href="/pricing">Pricing</a>', ""));
    expect(byId(await checkSite(SITE, fake(bare)), "pricing").ok).toBe(true);

    delete bare["https://acme.example/pricing"];
    const c = byId(await checkSite(SITE, fake(bare)), "pricing");
    expect(c.ok).toBe(false);
    expect(c.steps.length).toBeGreaterThan(0);
  });

  it("says plainly when the site cannot be reached, never throws", async () => {
    const f = fake({ [SITE]: new OwnSiteError("timeout", "acme.example", "slow") });
    const out = await checkSite(SITE, f);
    expect(out).toEqual({ kind: "unreachable", message: SITE_CHECK_COPY.unreachable });
    const refused = await checkSite(
      SITE,
      fake({ [SITE]: new OwnSiteError("platform_host", "x", "no") }),
    );
    expect(refused.kind).toBe("unreachable");
    const odd = await checkSite(SITE, {
      fetchPage: async () => {
        throw new TypeError("boom");
      },
    });
    expect(odd.kind).toBe("unreachable");
  });

  it("is not a site it can check when the address is not https or not valid", async () => {
    const out = await checkSite("http://acme.example/", fake(good()));
    expect(out.kind).toBe("unreachable");
    expect((await checkSite("not a url", fake(good()))).kind).toBe("unreachable");
  });

  it("keeps the honest framing and never promises an outcome", () => {
    const all = Object.values(SITE_CHECK_COPY).join(" ");
    expect(SITE_CHECK_COPY.honest).toMatch(/llms\.txt/);
    expect(SITE_CHECK_COPY.honest).toMatch(/no one can promise/i);
    expect(all).not.toMatch(/will (rank|get recommended|be recommended|improve)|guarantee|boost/i);
    expect(all).not.toContain("—");
  });
});
