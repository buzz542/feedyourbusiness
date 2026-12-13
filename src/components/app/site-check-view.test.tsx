import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { unclaimedBlocks } from "../../../compliance/lib/claims-blocks";
import { getFoundPlan } from "@/server/audit/get-found";
import { buildReport } from "@/server/audit/rules";
import {
  SITE_CHECK_COPY,
  SITE_CHECK_LABELS,
  SITE_CHECK_STEPS,
  type SiteCheckOutcome,
} from "@/server/audit/site-check-copy";
import { GET_FOUND_COPY, GetFoundView, onSiteLine } from "./get-found-view";
import { SiteChecksView } from "./site-check-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

/** The own-site section of Get found (docs/TASKS.md G4), from invented results. */

const checks = (failing: string[]): SiteCheckOutcome => ({
  kind: "checked",
  site: "https://ledgerly.example",
  checks: (Object.keys(SITE_CHECK_LABELS) as (keyof typeof SITE_CHECK_LABELS)[]).map((id) => ({
    id,
    label: SITE_CHECK_LABELS[id],
    ok: !failing.includes(id),
    steps: failing.includes(id) ? [SITE_CHECK_STEPS.canonical] : [],
  })),
});
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

const at = new Date("2026-12-06T10:00:00Z");
const report = buildReport({
  engine: "e",
  brand: "Ledgerly",
  domain: "ledgerly.example",
  items: [
    {
      question: "Best invoicing tool?",
      answer: { brands: ["Paybook"], citations: [], askedAt: at },
    },
  ],
});
const plan = getFoundPlan(report, "ledgerly.example");

describe("SiteChecksView", () => {
  it("shows Fix with its steps and Pass without, and the honest framing first", () => {
    const html = renderToStaticMarkup(<SiteChecksView site={checks(["canonical"])} />);
    expect(html.match(/data-ok="false"/g)).toHaveLength(1);
    expect(html.match(/data-ok="true"/g)).toHaveLength(8);
    expect(text(html)).toContain(SITE_CHECK_STEPS.canonical);
    expect(text(html)).toContain(SITE_CHECK_COPY.honest);
    expect(text(html)).toContain(SITE_CHECK_COPY.button);
    expect(html.indexOf(SITE_CHECK_COPY.honest.slice(0, 20))).toBeLessThan(html.indexOf("data-ok"));
  });

  it("says so when everything passed", () => {
    const html = renderToStaticMarkup(<SiteChecksView site={checks([])} />);
    expect(text(html)).toContain(SITE_CHECK_COPY.allPassed);
  });

  it("shows a clear message, not an error, when the site could not be reached", () => {
    const html = renderToStaticMarkup(
      <SiteChecksView site={{ kind: "unreachable", message: SITE_CHECK_COPY.unreachable }} />,
    );
    expect(text(html)).toContain(SITE_CHECK_COPY.unreachable);
    expect(html).not.toContain("data-site-check");
    expect(text(html)).toContain(SITE_CHECK_COPY.button);
  });

  it("shows a pending line without the button while the check runs", () => {
    const html = renderToStaticMarkup(<SiteChecksView site="pending" />);
    expect(text(html)).toContain(SITE_CHECK_COPY.pending);
    expect(text(html)).not.toContain(SITE_CHECK_COPY.button);
  });

  it("promises no ranking or recommendation and has no em dash", () => {
    const html = renderToStaticMarkup(
      <SiteChecksView site={checks(["canonical", "structured"])} />,
    );
    expect(text(html)).not.toMatch(
      /will (rank|get recommended|be recommended|improve)|guarantee|boost/i,
    );
    expect(html).not.toContain("—");
    expect(Object.values(SITE_CHECK_STEPS).join(" ")).not.toContain("—");
  });

  it("has a claims row for every fixed sentence, label and step", () => {
    const fixed = [
      ...Object.values(SITE_CHECK_COPY),
      ...Object.values(SITE_CHECK_LABELS),
      ...Object.values(SITE_CHECK_STEPS),
      GET_FOUND_COPY.onSitePassed,
      GET_FOUND_COPY.onSiteOpen,
      onSiteLine(checks(["canonical"])),
      "See the checks",
    ]
      .map((s) => `<p>${s}</p>`)
      .join("");
    expect(unclaimedBlocks(fixed).missing).toEqual([]);
  });
});

describe("Get found gaps pair the off-site and on-site parts", () => {
  it("each gap says how many own-site checks need a fix and links to them", () => {
    const html = renderToStaticMarkup(
      <GetFoundView plan={plan} site={checks(["canonical", "h1"])} />,
    );
    expect(text(html)).toContain("2 basic checks of your own site below need a fix.");
    expect(html).toMatch(/data-gap=""[\s\S]*?href="#on-site"/);
    expect(html).toContain('id="on-site"');
  });

  it("counts one fix in the singular, and says all passed", () => {
    expect(onSiteLine(checks(["h1"]))).toBe("1 basic check of your own site below needs a fix.");
    expect(onSiteLine(checks([]))).toBe(GET_FOUND_COPY.onSitePassed);
    expect(onSiteLine("pending")).toBe(GET_FOUND_COPY.onSiteOpen);
    expect(onSiteLine({ kind: "unreachable", message: "x" })).toBe(GET_FOUND_COPY.onSiteOpen);
  });

  it("with no claimed audit, shows no own-site section", () => {
    expect(renderToStaticMarkup(<GetFoundView plan={null} />)).not.toContain("on-site");
  });
});

describe("Copy prompt (the founder, 13 Dec 2026)", () => {
  it("is offered on each failing check and never on a passing one", () => {
    const html = renderToStaticMarkup(<SiteChecksView site={checks(["canonical", "title"])} />);
    expect(html.match(/Copy prompt/g)).toHaveLength(2);
    expect(renderToStaticMarkup(<SiteChecksView site={checks([])} />)).not.toContain("Copy prompt");
  });
});
