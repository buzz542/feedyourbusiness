import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { unclaimedBlocks } from "../../../compliance/lib/claims-blocks";
import type { AuditRun } from "@/server/audit/runs";
import { FOUND_CHART_COPY, FoundChart } from "./found-chart";

/** The Get found chart (docs/TASKS.md G5d), from invented runs. */

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const run = (over: Partial<AuditRun> = {}): AuditRun => ({
  runAt: new Date("2026-12-08T06:00:00Z"),
  trigger: "weekly",
  asked: 12,
  named: 3,
  brands: [
    { name: "Paybook", answers: 9, isYou: false },
    { name: "Ledgerly", answers: 3, isYou: true },
    { name: "Fynn", answers: 5, isYou: false },
  ],
  ...over,
});
const earlier = run({ runAt: new Date("2026-12-01T06:00:00Z"), named: 2 });

describe("FoundChart", () => {
  const html = renderToStaticMarkup(<FoundChart runs={[run(), earlier]} brand="Ledgerly" />);

  it("labels each bar with how many answers named the brand, out of the answers asked", () => {
    const t = text(html);
    expect(t).toContain("Paybook");
    expect(t).toContain("named in 9 of 12 answers");
    expect(t).toContain("named in 3 of 12 answers");
    expect(t).toContain("named in 5 of 12 answers");
  });

  it("ranks the bars, highlights your brand and sizes each bar by its share of the answers", () => {
    const names = [...html.matchAll(/data-bar="([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual(["Paybook", "Fynn", "Ledgerly"]);
    expect(html).toMatch(/data-bar="Ledgerly" data-you=""/);
    expect(html.match(/data-you=""/g)).toHaveLength(1);
    expect(html).toContain("width:75%");
    expect(html).toContain("width:25%");
  });

  it("keeps a bar visible at zero, and says it in words", () => {
    const zero = renderToStaticMarkup(
      <FoundChart
        runs={[run({ named: 0, brands: [{ name: "Paybook", answers: 9, isYou: false }] })]}
        brand="Ledgerly"
      />,
    );
    expect(zero).toMatch(/data-bar="Ledgerly" data-you=""/);
    expect(text(zero)).toContain("named in 0 of 12 answers");
  });

  it("has a text list for assistive technology and hides the drawing from it", () => {
    expect(html).toMatch(/<ul class="sr-only"/);
    expect(html).toMatch(/aria-hidden="true"/);
    expect(html).not.toContain("<svg");
  });

  it("shows the run date, and says answers vary and this is not a ranking", () => {
    const t = text(html);
    expect(t).toContain("December 8, 2026");
    expect(t).toContain("AI answers vary from run to run and by location.");
    expect(t).toContain("not a ranking");
  });

  it("adds at most one quiet line against the run before", () => {
    const t = text(html);
    expect(t).toContain("Named in 3 of 12 answers this run, and in 2 of 12 on December 1, 2026.");
    expect(t.match(/this run, and in/g)).toHaveLength(1);
    expect(
      text(renderToStaticMarkup(<FoundChart runs={[run()]} brand="Ledgerly" />)),
    ).not.toContain("this run, and in");
  });

  it("is one chart with no promise of a result, and fits a phone and dark mode by tokens only", () => {
    expect(html.match(/data-found-chart/g)).toHaveLength(1);
    expect(text(html)).not.toMatch(/will (rank|get recommended|be recommended)|guarantee|score/i);
    expect(html).not.toContain("—");
    expect(html).not.toMatch(/#[0-9a-f]{3,6}|rgb\(/i);
    expect(html).not.toMatch(/\bw-\[\d+px\]|min-w-\[\d{3,}px\]/);
  });

  it("shows an empty state before any run", () => {
    const empty = renderToStaticMarkup(<FoundChart runs={[]} brand="Ledgerly" />);
    expect(text(empty)).toContain(FOUND_CHART_COPY.empty);
    expect(empty).not.toContain("data-bar");
  });

  it("is claimed: every sentence it always shows is in the claims register", () => {
    const fixed = [FOUND_CHART_COPY.how, FOUND_CHART_COPY.empty].map((t) => `<p>${t}</p>`).join("");
    expect(unclaimedBlocks(fixed).missing).toEqual([]);
    expect(unclaimedBlocks(html, ["p"]).blocks.some((b) => b.includes(FOUND_CHART_COPY.how))).toBe(
      true,
    );
  });
});
