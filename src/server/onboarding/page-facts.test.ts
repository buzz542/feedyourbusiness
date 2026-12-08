import { describe, expect, it } from "vitest";
import { pageFacts } from "./page-text";

/** The facts the Get found site check reads from a page (docs/TASKS.md G4). Pages are invented. */

const GOOD = `<!doctype html><html><head>
<title>Acme Invoices: send invoices from your phone</title>
<meta name="description" content="Acme turns a photo of a receipt into an invoice, so freelancers get paid without a spreadsheet.">
<meta name="robots" content="index, follow">
<link rel="canonical" href="https://acme.example/">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Acme"}</script>
</head><body><h1>Invoices for freelancers</h1><main><p>${"Acme turns a photo of a receipt into an invoice in seconds. ".repeat(10)}</p></main></body></html>`;

describe("pageFacts", () => {
  it("reads title, description, canonical, one h1, structured data and visible text", () => {
    const f = pageFacts(GOOD);
    expect(f.title).toBe("Acme Invoices: send invoices from your phone");
    expect(f.description).toMatch(/^Acme turns a photo/);
    expect(f.canonical).toBe("https://acme.example/");
    expect(f.h1Count).toBe(1);
    expect(f.hasStructuredData).toBe(true);
    expect(f.robotsMeta).toEqual(["index, follow"]);
    expect(f.bodyChars).toBeGreaterThan(300);
  });

  it("counts every h1 and ignores one inside a script or a comment", () => {
    const f = pageFacts(
      `<body><h1>One</h1><!-- <h1>no</h1> --><script>var x = "<h1>no</h1>"</script><h1 class="b">Two</h1></body>`,
    );
    expect(f.h1Count).toBe(2);
  });

  it("collects robots meta for robots, googlebot and bingbot, lowercased", () => {
    const f = pageFacts(
      `<meta name="ROBOTS" content="NoIndex"><meta name="googlebot" content="noarchive"><meta name="other" content="x">`,
    );
    expect(f.robotsMeta).toEqual(["noindex", "noarchive"]);
  });

  it("does not count an empty or broken JSON-LD block, and accepts schema.org microdata", () => {
    expect(pageFacts(`<script type="application/ld+json"></script>`).hasStructuredData).toBe(false);
    expect(
      pageFacts(`<script type="application/ld+json">not json</script>`).hasStructuredData,
    ).toBe(false);
    expect(pageFacts(`<script>{"@type":"Organization"}</script>`).hasStructuredData).toBe(false);
    expect(
      pageFacts(`<div itemscope itemtype="https://schema.org/Product"></div>`).hasStructuredData,
    ).toBe(true);
  });

  it("sees almost no text on a page that only mounts a script", () => {
    const f = pageFacts(
      `<html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>`,
    );
    expect(f.bodyChars).toBeLessThan(20);
    expect(f.h1Count).toBe(0);
    expect(f.canonical).toBeNull();
  });

  it("costs linear time on hostile markup", () => {
    const started = Date.now();
    pageFacts("<script>".repeat(20_000) + "<h1".repeat(20_000));
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
