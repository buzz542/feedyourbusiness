import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { unclaimedBlocks } from "../../../compliance/lib/claims-blocks";
import { getFoundPlan } from "@/server/audit/get-found";
import { buildReport } from "@/server/audit/rules";
import { GET_FOUND_COPY, GetFoundView } from "./get-found-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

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

  it("links each gap to the Find clients feed", () => {
    expect(html).toMatch(/data-gap=""[\s\S]*?href="\/app\/reply[^"]*"/);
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
