import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { unclaimedBlocks } from "../../../compliance/lib/claims-blocks";
import { getFoundPlan } from "@/server/audit/get-found";
import { buildReport } from "@/server/audit/rules";
import { buildFixes } from "@/server/audit/fixes";
import { buildInsights } from "@/server/audit/insights";
import { GET_FOUND_COPY, GetFoundView } from "./get-found-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// The prompt is a prop of a client component, so the test sees it through a stand-in button.
vi.mock("./copy-prompt-button", () => ({
  CopyPromptButton: ({ prompt }: { prompt: string }) => (
    <button data-prompt={prompt}>Copy prompt</button>
  ),
}));

/** The Get found tab (the founder, 8 Dec 2026), from invented data. */

const at = new Date("2026-12-06T10:00:00Z");
const report = buildReport({
  engine: "test-engine",
  brand: "Ledgerly",
  domain: "ledgerly.example",
  items: [
    {
      question: "Best invoicing tool for freelancers?",
      answer: {
        brands: ["Paybook"],
        citations: [
          "https://www.reddit.com/r/freelance/comments/abc/x",
          "https://blog.example/best-invoicing-tools",
        ],
        askedAt: at,
      },
    },
    {
      question: "Which invoicing app sends reminders?",
      answer: { brands: ["Ledgerly"], citations: [], askedAt: at },
    },
  ],
});
const plan = getFoundPlan(report, "ledgerly.example");
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");

describe("GetFoundView", () => {
  const html = renderToStaticMarkup(<GetFoundView plan={plan} />);

  it("leads with the headline and date from the latest claimed audit", () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(text(html)).toContain("Ledgerly was named in 1 of 2 answers.");
    expect(text(html)).toContain("December 6, 2026");
    expect(text(html)).toContain("AI answers vary from run to run and by location.");
  });

  it("shows each question where you were not named, its cited sites by type, and the steps", () => {
    const gaps = html.match(/data-gap=""/g) ?? [];
    expect(gaps).toHaveLength(1);
    const t = text(html);
    expect(t).toContain("Best invoicing tool for freelancers?");
    expect(t).not.toContain("Which invoicing app sends reminders?");
    expect(t).toMatch(/reddit\.com\s+community/);
    expect(t).toMatch(/blog\.example\s+roundup/);
    expect(t).toContain("Reply in a real thread where people ask this, and say you built it.");
    expect(t).toContain("Contact the author of a roundup");
    // Domains only, never a link out to a cited page.
    expect(html).not.toContain("https://www.reddit.com");
    expect(html).not.toContain("/r/freelance");
  });

  it("links each gap to the Find clients feed filtered to the same topic, and only links", () => {
    expect(html).toMatch(/data-gap=""[\s\S]*?href="\/app\/reply\?view=all&(?:amp;)?q=invoicing"/);
  });

  it("draws the latest run as one chart, or an empty state before any run", () => {
    expect(html).toContain("data-found-chart");
    expect(text(html)).toContain("No check has run yet.");
    const run = {
      runAt: new Date("2026-12-08T06:00:00Z"),
      trigger: "weekly" as const,
      asked: 2,
      named: 1,
      brands: [
        { name: "Paybook", answers: 2, isYou: false },
        { name: "Ledgerly", answers: 1, isYou: true },
      ],
    };
    const withRuns = renderToStaticMarkup(<GetFoundView plan={plan} runs={[run]} />);
    expect(withRuns.match(/data-found-chart/g)).toHaveLength(1);
    expect(text(withRuns)).toContain("named in 2 of 2 answers");
    expect(text(withRuns)).not.toContain("No check has run yet.");
  });

  it("shows the insights below the chart when given, and not otherwise", () => {
    const withIns = renderToStaticMarkup(
      <GetFoundView plan={plan} insights={buildInsights(report, "ledgerly.example", [])} />,
    );
    expect(withIns).toContain("data-found-sources");
    expect(withIns.indexOf("data-found-chart")).toBeLessThan(withIns.indexOf("data-found-sources"));
    expect(html).not.toContain("data-found-sources");
  });

  it("says plainly that nothing here promises a change in what AI assistants say", () => {
    expect(text(html)).toContain(GET_FOUND_COPY.honest);
    expect(text(html)).not.toMatch(/will (rank|get recommended|be recommended)|guarantee/i);
    expect(html).not.toContain("—");
  });

  it("says so when every answer named you", () => {
    const all = buildReport({
      engine: "e",
      brand: "Ledgerly",
      domain: "ledgerly.example",
      items: [{ question: "q?", answer: { brands: ["Ledgerly"], citations: [], askedAt: at } }],
    });
    const out = renderToStaticMarkup(<GetFoundView plan={getFoundPlan(all, "ledgerly.example")} />);
    expect(out).not.toContain("data-gap");
    expect(text(out)).toContain(GET_FOUND_COPY.allNamed);
  });

  it("with no claimed audit, links to the free audit", () => {
    const out = renderToStaticMarkup(<GetFoundView plan={null} />);
    expect(out).toContain('href="/ai-audit"');
    expect(text(out)).toContain(GET_FOUND_COPY.empty);
  });

  it("has a claims row for every fixed sentence", () => {
    const fixed = Object.values(GET_FOUND_COPY)
      .map((s) => `<p>${s}</p>`)
      .join("");
    expect(unclaimedBlocks(fixed).missing).toEqual([]);
    const steps = plan.gaps.flatMap((g) => g.actions.map((a) => `<li>${a}</li>`)).join("");
    expect(unclaimedBlocks(steps).missing).toEqual([]);
    expect(readFileSync("docs/claims.md", "utf8")).toMatch(/\| get-found +\|/);
  });
});

describe("What to fix, right under the results (the founder, 13 Dec 2026)", () => {
  const fixes = buildFixes(report, "ledgerly.example", {
    kind: "checked",
    site: "https://ledgerly.example",
    checks: [
      { id: "title", label: "Page title", ok: false, steps: ["Set a title of a sensible length."] },
      { id: "h1", label: "Main heading", ok: true, steps: [] },
    ],
  });
  const render = (site: "pending" | null = null) =>
    renderToStaticMarkup(
      <GetFoundView
        plan={plan}
        site={site}
        fixes={fixes}
        domain="ledgerly.example"
        insights={buildInsights(report, "ledgerly.example", [])}
      />,
    );

  it("ranks every fix, answers and site checks together, with a Copy prompt on each", () => {
    const html = render();
    const section = html.slice(html.indexOf('id="fixes"'));
    expect(text(section)).toContain("What to fix");
    expect(text(section)).toContain('Not named for "Best invoicing tool for freelancers?"');
    expect(text(section)).toContain("Your page title is too short or too long");
    expect(html.match(/Copy prompt/g)).toHaveLength(fixes.length);
  });

  it("comes after the results and before the per-question detail", () => {
    const html = render();
    const results = html.indexOf("Who the answers named");
    const fix = html.indexOf('id="fixes"');
    const detail = html.indexOf("data-gap");
    expect(results).toBeGreaterThan(-1);
    expect(fix).toBeGreaterThan(results);
    expect(detail).toBeGreaterThan(fix);
  });

  it("names the user's own site in each prompt", () => {
    const prompts = [...render().matchAll(/data-prompt="([^"]*)"/g)].map((m) => m[1]!);
    expect(prompts).toHaveLength(fixes.length);
    for (const p of prompts) expect(p).toContain("ledgerly.example");
  });

  it("says the site is still being checked while it runs, never a half list as if complete", () => {
    expect(text(render("pending"))).toContain("Checking your site for more fixes");
  });

  it("says plainly when there is nothing to fix", () => {
    const html = renderToStaticMarkup(<GetFoundView plan={plan} fixes={[]} domain="x.example" />);
    expect(text(html)).toContain("We found nothing to fix");
  });
});
