import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { unclaimedBlocks } from "../../../compliance/lib/claims-blocks";
import { buildInsights } from "@/server/audit/insights";
import { buildReport } from "@/server/audit/rules";
import type { AuditRun } from "@/server/audit/runs";
import { FOUND_INSIGHTS_COPY, FoundInsights } from "./found-insights";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

/** The Get found insights (docs/research/peec-gap.md, G6 to G9), from invented data. */

const at = new Date("2026-12-06T10:00:00Z");
const ask = (question: string, brands: string[], citations: string[] = []) => ({
  question,
  answer: { brands, citations, askedAt: at },
});
const report = buildReport({
  engine: "e",
  brand: "Ledgerly",
  domain: "ledgerly.example",
  items: [
    ask(
      "Best invoicing tool for freelancers?",
      ["Paybook", "Ledgerly"],
      ["https://blog.example/best-invoicing-tools"],
    ),
    ask(
      "Cheap invoicing for a one person shop?",
      ["Paybook", "Billo"],
      ["https://blog.example/best-invoicing-tools"],
    ),
  ],
});
const run = (day: number, named: number): AuditRun => ({
  runAt: new Date(Date.UTC(2026, 11, day)),
  trigger: "weekly",
  asked: 2,
  named,
  brands: [
    { name: "Ledgerly", answers: named, isYou: true },
    { name: "Paybook", answers: 2, isYou: false },
  ],
});
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("FoundInsights", () => {
  const html = renderToStaticMarkup(
    <FoundInsights insights={buildInsights(report, "ledgerly.example", [run(13, 0), run(6, 1)])} />,
  );

  it("shows the trend, oldest first, once there are two runs", () => {
    expect(html).toContain("data-found-trend");
    expect(text(html)).toMatch(/December 6.*named in 1 of 2/);
    expect(text(html)).toContain("share of voice");
  });

  it("hides the trend with one run", () => {
    const one = renderToStaticMarkup(
      <FoundInsights insights={buildInsights(report, "ledgerly.example", [run(6, 1)])} />,
    );
    expect(one).not.toContain("data-found-trend");
  });

  it("ranks cited sites by domain only, never as a link", () => {
    expect(html).toContain("data-found-sources");
    expect(text(html)).toContain("blog.example");
    expect(html).not.toMatch(/<a [^>]*blog\.example/);
  });

  it("shows where you came in the answers that name you", () => {
    expect(text(html)).toContain("2 of 2");
  });

  it("lists rivals named where you were not, and links each question to the Reply feed", () => {
    expect(html).toContain("data-found-rivals");
    expect(text(html)).toContain("Billo");
    expect(html).toMatch(/href="\/app\/reply\?view=all&(?:amp;)?q=invoicing"/);
  });

  it("shows question by question once two runs carry per-question data", () => {
    const withQ = (day: number, position: number): AuditRun => ({
      ...run(day, 1),
      questions: [{ i: 0, named: true, position }],
    });
    const out = renderToStaticMarkup(
      <FoundInsights
        insights={buildInsights(report, "ledgerly.example", [withQ(13, 1), withQ(6, 2)])}
      />,
    );
    expect(out).toContain("data-found-questions");
    expect(text(out)).toContain("Best invoicing tool for freelancers?");
    expect(text(out)).toMatch(/named, 2nd.*named, 1st/);
    expect(html).not.toContain("data-found-questions");
    expect(unclaimedBlocks(out, ["p"]).missing).toEqual([]);
  });

  it("is claimed, has no em dash, and promises nothing", () => {
    const fixed = Object.values(FOUND_INSIGHTS_COPY)
      .map((t) => `<p>${t}</p>`)
      .join("");
    expect(unclaimedBlocks(fixed).missing).toEqual([]);
    expect(unclaimedBlocks(html, ["p"]).missing).toEqual([]);
    expect(html).not.toContain("—");
    expect(text(html)).not.toMatch(/guarantee|will rank|ranking of/i);
  });
});
