import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { unclaimedBlocks } from "../../../../../compliance/lib/claims-blocks";
import { loadDenylist } from "../../../../../compliance/lib/denylist.mjs";
import { checkCopy, claimNumbers } from "../../../../../compliance/lib/scan-copy";
import { renderAuditReport } from "../../../../../emails/audit-report";
import { buildReport } from "@/server/audit/rules";
import { safeNextPath } from "@/server/auth/next-path";
import { TRIAL_DAYS } from "@/server/billing/constants";
import { PRICE } from "../../_components/price";
import { SIGNUP_FROM_REPORT, signupFromReport } from "./paywall";
import { rankOf, ReportView } from "./report-view";
import { FixesView, WaitingView } from "./report-fixes";
import { buildFixes, publicFixes } from "@/server/audit/fixes";
import { SITE_CHECK_STEPS } from "@/server/audit/site-check-copy";

const TOKEN = "a".repeat(64);
const questions = Array.from(
  { length: 10 },
  (_, i) => `What is the best invoicing tool for case ${i}?`,
);
const report = buildReport({
  engine: "test-engine",
  brand: "Ledgerly",
  domain: "ledgerly.com",
  items: questions.map((question, i) => ({
    question,
    answer:
      i === 9
        ? null
        : {
            brands: i % 2 ? ["Xero"] : ["Xero", "Ledgerly"],
            citations: [
              "https://www.reddit.com/r/freelance/comments/abc/x",
              "https://ledgerly.com/pricing",
            ],
            askedAt: new Date("2026-12-06T10:00:00Z"),
          },
  })),
});

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const links = (html: string) => [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);

describe("the report page", () => {
  const html = renderToStaticMarkup(<ReportView report={report} token={TOKEN} />);

  it("shows the run date, the answers-vary note and the engine", () => {
    expect(html).toContain("AI answers vary from run to run and by location.");
    expect(html).toContain("December 6, 2026");
    expect(html).toContain("test-engine");
  });

  it("leads with the score out of 100 as the one heading, then the plain sentence", () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    // 5 of 9 answers named Ledgerly: 56 out of 100.
    expect(text(/<h1[\s\S]*?<\/h1>/.exec(html)![0])).toContain("56 out of 100");
    expect(text(html)).toContain("Ledgerly was named in 5 of 9 answers.");
    expect(text(html)).toContain(
      "The score is the share of answers that named you, out of 100. It is not a ranking.",
    );
    // Only the name truncates; the "you" badge sits outside the clipped element.
    expect(html).toMatch(
      /data-you=""[\s\S]*?<span class="[^"]*\btruncate\b[^"]*">Ledgerly<\/span><span[^>]*>you<\/span>/,
    );
    expect(html).toContain("1 of your 10 questions got no answer.");
    expect(renderToStaticMarkup(<ReportView report={report} domain="ledgerly.com" />)).toContain(
      "AI visibility score for ledgerly.com",
    );
  });

  it("ranks the brands with bars that are decoration, the count in words beside each", () => {
    const start = html.indexOf("data-brand-list");
    const list = html.slice(start, html.indexOf("</ol>", start));
    const rows = [...list.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => m[0]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Xero");
    expect(rows[0]).toContain("9 of 9 answers");
    expect(rows[1]).toContain("5 of 9 answers");
    for (const row of rows) {
      // The bar is hidden from assistive technology; the text beside it says the same number.
      expect(row).toMatch(/<span aria-hidden="true"[^>]*><span[^>]*style="width:[\d.]+%"/);
    }
    expect(rows[0]).toContain("width:100%");
  });

  it("shows one mark per answer, hidden from screen readers because the heading says it", () => {
    const marks = /<div aria-hidden="true" data-answer-marks=""[^>]*>([\s\S]*?)<\/div>/.exec(
      html,
    )![1]!;
    expect(marks.match(/<span/g)).toHaveLength(9);
    expect(marks.match(/data-named=""/g)).toHaveLength(5);
  });

  it("lists every buyer question, whether it named you, and who was named instead", () => {
    const start = html.indexOf("data-question-list");
    const list = html.slice(start, html.indexOf("</ol>", start));
    const rows = [...list.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => text(m[0]));
    expect(rows).toHaveLength(10);
    expect(rows[0]).toContain("Named you");
    expect(rows[0]).toContain("Also named: Xero");
    expect(rows[1]).toContain("Not named");
    expect(rows[1]).toContain("Named instead: Xero");
    expect(rows[9]).toContain("No answer");
  });

  it("never shows a cited page or an answer's text", () => {
    expect(html).not.toContain("reddit.com");
    expect(html).not.toContain("ledgerly.com/pricing");
    expect(html).not.toContain("data-source");
  });

  it("puts a See how we would fix this button above the buyer questions, with the price", () => {
    const top = html.indexOf("data-audit-top-cta");
    expect(top).toBeGreaterThan(-1);
    expect(top).toBeLessThan(html.indexOf("audit-questions"));
    const block = html.slice(top, html.indexOf("audit-questions"));
    expect(block).toContain("See how we would fix this");
    expect(text(block)).toContain(`${PRICE} a month`);
  });

  it("has one trial button, twice on a phone (the sticky bar), plus the top button, all to sign-up with the claim step", () => {
    const all = links(html);
    expect(all).toHaveLength(3);
    const href = signupFromReport(TOKEN);
    const labels = all.map((a) => a.replace(/^.*>([^<]*)<\/a>$/s, "$1"));
    expect(labels.filter((l) => l === "Start 3-day free trial")).toHaveLength(2);
    expect(labels.filter((l) => l === "See how we would fix this")).toHaveLength(1);
    for (const a of all) {
      expect(a).toContain(`href="${href.replace(/&/g, "&amp;")}"`);
    }
    const next = new URL(href, "https://app.example.test").searchParams.get("next");
    expect(safeNextPath(next)).toBe(`/app/claim-audit/${TOKEN}`);
    expect(html).toMatch(/data-sticky-cta=""[^>]*md:hidden/);
    // The bar stays on screen, so the full price is in it too (no drip pricing).
    const bar = html.slice(html.indexOf("data-sticky-cta"));
    expect(text(bar)).toContain(
      `Free for ${TRIAL_DAYS} days, then ${PRICE} a month, tax included where it applies.`,
    );
  });

  it("shows the full price beside the button, tax included, so nothing is dripped", () => {
    expect(text(html)).toContain(
      `The audit is free. Every fix is in the Founder plan: a free ${TRIAL_DAYS}-day trial, then ${PRICE} a month, tax included where it applies.`,
    );
    const none = text(
      renderToStaticMarkup(<ReportView report={report} token={TOKEN} trialDays={0} />),
    );
    expect(none).toContain(
      `The audit is free. Every fix is in the Founder plan: ${PRICE} a month, tax included where it applies.`,
    );
    expect(none).not.toMatch(/trial/i);
  });

  it("has a claims row for every fixed sentence of the action and passes the copy gate", () => {
    // The result above the action is live data from the run, not a claim.
    const claims = readFileSync("docs/claims.md", "utf8");
    const action = (out: string) => out.slice(out.indexOf("data-audit-action"));
    for (const page of [
      html,
      renderToStaticMarkup(<ReportView report={report} token={TOKEN} trialDays={0} />),
      renderToStaticMarkup(<ReportView report={report} token={TOKEN} claimed owner />),
    ]) {
      const out = action(page);
      expect(out).not.toBe("");
      expect(unclaimedBlocks(out).missing).toEqual([]);
      expect(
        checkCopy([{ text: text(out), line: 1 }], "report", loadDenylist(), claimNumbers(claims)),
      ).toEqual([]);
    }
    expect(claims).toMatch(/\| audit-report-fix +\|/);
  });

  it("without a valid token, the trial button still goes to plain sign-up", () => {
    const out = renderToStaticMarkup(<ReportView report={report} />);
    expect(out).toContain(`href="${SIGNUP_FROM_REPORT.replace(/&/g, "&amp;")}"`);
    expect(signupFromReport("../../admin")).toBe(SIGNUP_FROM_REPORT);
  });

  it("a claimed report shows its owner the way to Get found instead of Fix this", () => {
    const out = renderToStaticMarkup(<ReportView report={report} token={TOKEN} claimed owner />);
    const all = links(out);
    expect(all).toHaveLength(1);
    expect(all[0]).toContain('href="/app/get-found"');
    expect(out).not.toContain("free trial");
    expect(out).not.toContain("/signup");
    expect(out).not.toContain("tax included");
    expect(out).not.toContain("data-sticky-cta");
  });

  it("a claimed report shows anyone else no action at all", () => {
    const out = renderToStaticMarkup(<ReportView report={report} token={TOKEN} claimed />);
    expect(links(out)).toHaveLength(0);
    expect(out).not.toContain("free trial");
  });

  it("ranks ties the same (competition ranking) and leaves brands with no answers unranked", () => {
    const counts = [5, 3, 3, 1, 0];
    expect(counts.map((n) => rankOf(n, counts))).toEqual([1, 2, 2, 4, null]);
    const tied = buildReport({
      engine: "test-engine",
      brand: "Ledgerly",
      domain: "ledgerly.com",
      items: questions.map((question) => ({
        question,
        answer: { brands: ["Xero", "Ledgerly"], citations: [], askedAt: new Date() },
      })),
    });
    const out = renderToStaticMarkup(<ReportView report={tied} />);
    const start = out.indexOf("data-brand-list");
    const list = out.slice(start, out.indexOf("</ol>", start));
    const ranks = [...list.matchAll(/<li\b[^>]*><span[^>]*>(\d*)<\/span>/g)].map((m) => m[1]);
    expect(ranks).toEqual(["1", "1"]);
  });

  it("marks the user's own brand with a defined token, not an unknown class", () => {
    expect(html).not.toContain("bg-wash");
  });

  it("has no em dash, no author field and no outcome promise", () => {
    expect(html).not.toContain("—");
    expect(html).not.toMatch(/author|handle/i);
    expect(text(html)).not.toMatch(/will (rank|get recommended|be recommended)/i);
  });
});

describe("the report email", () => {
  const email = renderAuditReport({
    brand: "Ledgerly",
    reportUrl: "https://app.example.test/ai-audit/abc",
    runDateText: "6 December 2026",
    named: 5,
    answered: 9,
  });

  it("carries the link, the counts and the answers-vary note, and nothing else", () => {
    expect(email.text).toContain("https://app.example.test/ai-audit/abc");
    expect(email.text).toContain("5");
    expect(email.text).toMatch(/vary from run to run/);
    expect(email.html).toContain('href="https://app.example.test/ai-audit/abc"');
    expect(email.text + email.html).not.toContain("—");
    expect(email.html).not.toMatch(/<img/i);
  });

  it("escapes a brand name in the html", () => {
    const e = renderAuditReport({
      brand: '<script>alert("x")</script>',
      reportUrl: "https://app.example.test/ai-audit/abc",
      runDateText: "6 December 2026",
      named: 0,
      answered: 5,
    });
    expect(e.html).not.toContain("<script>");
  });
});

describe("the fix list on the free report", () => {
  const all = buildFixes(report, "ledgerly.com", {
    kind: "checked",
    site: "https://ledgerly.com/",
    checks: [
      { id: "indexable", label: "x", ok: false, steps: [SITE_CHECK_STEPS.noindex] },
      { id: "sitemap", label: "x", ok: false, steps: [SITE_CHECK_STEPS.sitemap] },
      { id: "title", label: "x", ok: true, steps: [] },
    ],
  });
  const view = (site: "checked" | "unreachable" = "checked") =>
    renderToStaticMarkup(
      <FixesView
        fixes={publicFixes(all)}
        site={site}
        unlockHref={signupFromReport(TOKEN)}
        unlockLabel="Start 3-day free trial"
        priceLine={`Free for 3 days, then ${PRICE} a month on the Founder plan, tax included where it applies. A card is required to start the trial.`}
      />,
    );

  it("shows one fix in full, and the count, titles and impact of the rest", () => {
    const out = view();
    expect(text(out)).toContain(`${all.length} fixes from your answers and your site`);
    expect(out).toContain("data-sample-fix");
    expect(text(out)).toContain(SITE_CHECK_STEPS.noindex);
    expect(text(out)).toContain(`${all.length - 1} more fixes`);
    expect(text(out)).toContain("Search engines cannot find your sitemap");
    expect(out.match(/data-locked-shape/g)).toHaveLength(all.length - 1);
  });

  it("never sends a locked fix's steps to the browser, not even hidden", () => {
    const out = view();
    for (const fix of all.slice(1)) for (const step of fix.steps) expect(out).not.toContain(step);
    expect(out).not.toMatch(/blur-|sr-only|class="[^"]*\bhidden\b/);
  });

  it("says when the site could not be checked", () => {
    expect(text(view("unreachable"))).toContain(
      "We could not check your site just now, so this list has no site fixes.",
    );
  });

  it("has a claims row for every fixed sentence and passes the copy gate", () => {
    const claims = readFileSync("docs/claims.md", "utf8");
    const out = view("unreachable");
    // Fix titles and steps are fixed copy with their own rows; the counts are live data.
    const fixed = out.replace(/<ol data-locked-fixes[\s\S]*?<\/ol>/, "");
    expect(
      unclaimedBlocks(fixed).missing.filter((m) => !/^\d+ fixes from|^Remove the noindex/.test(m)),
    ).toEqual([]);
    // The counts are live data from the run, not claims.
    const words = text(out).replace(/\b\d+ (more )?(fix|fixes)\b/g, "");
    expect(
      checkCopy([{ text: words, line: 1 }], "report", loadDenylist(), claimNumbers(claims)),
    ).toEqual([]);
  });
});

describe("the conversations teaser", () => {
  const out = renderToStaticMarkup(
    <WaitingView waiting={{ count: 37, platform: "Hacker News", terms: ["Xero", "Wave"] }} />,
  );

  it("shows the count from a quick search, says it is unchecked, and links nowhere", () => {
    expect(text(out)).toContain(
      "A quick search found 37 mentions on Hacker News in the last 30 days of brands the answers named: Xero, Wave.",
    );
    expect(text(out)).toContain("We have not checked them for fit.");
    expect(links(out)).toHaveLength(0);
    expect(out.match(/data-waiting-shape/g)).toHaveLength(2);
  });

  it("shows nothing when there is no count", () => {
    expect(renderToStaticMarkup(<WaitingView waiting={null} />)).toBe("");
  });
});

describe("Next, to the customers step (the founder, 13 Dec 2026)", () => {
  const withNext = renderToStaticMarkup(
    <ReportView
      report={report}
      domain="ledgerly.com"
      token={TOKEN}
      nextHref={`/ai-audit/${TOKEN}/customers`}
    />,
  );
  const plain = renderToStaticMarkup(
    <ReportView report={report} domain="ledgerly.com" token={TOKEN} />,
  );

  it("replaces the bottom trial button and the phone bar's with one Next, to the customers page", () => {
    const hrefs = [...withNext.matchAll(/<a[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [
      m[1],
      m[2],
    ]);
    const next = hrefs.filter(
      ([, label]) => label === "Next: see people asking for what you built",
    );
    expect(next).toHaveLength(2);
    for (const [href] of next) expect(href).toBe(`/ai-audit/${TOKEN}/customers`);
    expect(withNext).not.toContain("Start 3-day free trial");
    expect(withNext).toContain("data-audit-next");
  });

  it("says no account is needed, and shows the fourth step", () => {
    expect(text(withNext)).toContain("Public Reddit posts that fit your site. No account needed.");
    expect(text(withNext)).toContain("Your customers");
  });

  it("is unchanged when the step is off", () => {
    expect(plain).not.toContain("Next: see people asking");
    expect(plain).not.toContain("Your customers");
    expect(plain).toContain("Start 3-day free trial");
  });
});
