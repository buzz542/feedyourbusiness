import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { unclaimedBlocks } from "../../../compliance/lib/claims-blocks";
import { loadDenylist } from "../../../compliance/lib/denylist.mjs";
import { checkCopy, claimNumbers } from "../../../compliance/lib/scan-copy";
import { PRICE } from "@/app/(marketing)/_components/price";
import { ADVERTISED_PRICE, TRIAL_DAYS } from "@/server/billing/constants";
import Home, { maxDuration, metadata } from "./page";

// The hero holds the audit's start form (12 Dec 2026), a client component that uses the router.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/(marketing)/ai-audit/actions", () => ({
  startAuditAction: vi.fn(),
  runDraftAction: vi.fn(),
}));

/** The landing page (docs/PLAN.md 9.6, M9). */

const html = renderToStaticMarkup(<Home />);
const text = html
  .replace(/<[^>]+>/g, " ")
  .replace(/&#x27;/g, "'")
  .replace(/\s+/g, " ");
const claims = readFileSync("docs/claims.md", "utf8");

describe("landing page", () => {
  it("writes the trial and price the billing constants hold", () => {
    // The terms under each action are built from the constants; the FAQ and pricing lines are
    // hand-written, so this pins them: change the trial or price and this fails until they match.
    expect(TRIAL_DAYS).toBe(3);
    expect(PRICE).toBe("$69");
    expect(ADVERTISED_PRICE.interval).toBe("month");
    expect(text).toContain(`Start with a free ${TRIAL_DAYS}-day trial.`);
    expect(text).toContain(`then ${PRICE} every month until you cancel.`);
  });

  it("has a claims row for every sentence, and for its description", () => {
    const { blocks, missing } = unclaimedBlocks(html);
    expect(blocks.length).toBeGreaterThanOrEqual(15);
    expect(missing).toEqual([]);
    expect(claims).toContain(metadata.description as string);
  });

  it("passes the copy gate as rendered", () => {
    expect(checkCopy([{ text, line: 1 }], "landing", loadDenylist(), claimNumbers(claims))).toEqual(
      [],
    );
  });

  it("says who built it, in the founder's own words, and what the first step is (4 Dec 2026)", () => {
    expect(text).toContain("Why I built it");
    expect(text).toContain("finding the first customers was the hardest part");
    expect(text).toContain("Toby, founder");
    expect(text).toContain("Paste your website");
    expect(text).toContain("Know why each conversation matched before you reply.");
    expect(text).not.toContain("Not another feed to scroll");
  });

  it("shows the features beyond finding posts, and keeps the FAQ honest about suggested replies", () => {
    for (const title of ["Suggested replies", "Rivals", "Tracked links", "Mark a customer"]) {
      expect(text).toContain(title);
    }
    // Scoped to the section, so a mention elsewhere on the page cannot satisfy it.
    const section = /aria-labelledby="features"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    expect(section.match(/<h3/g)).toHaveLength(4);
    expect(text).not.toContain("A free AI audit");
    expect(text).toContain("Hacker News replies are always yours to write.");
    expect(text).toContain("you are responsible for what you post.");
    expect(text).toContain("we can suggest a reply. You change it into your own words");
    // Build is not shipped (its tab is an empty state) and Rivals is not counted by week.
    expect(text).not.toMatch(/what to build next|counted by issue and week/);
    expect(text).not.toMatch(/guarantee|will get you customers|autopilot/i);
  });

  it("labels the example as invented and shows no handle", () => {
    expect(text).toContain("Example, invented");
    expect(text).not.toMatch(/(^|\s)@\w|\bu\/\w/);
  });

  it("shows the example from a source collected at launch, never from one out of launch", () => {
    // Reddit is collected at launch (live since 26 Nov 2026); X is not, and LinkedIn never is.
    const example = /aria-label="Example post card"[\s\S]*?<\/figure>/.exec(html)?.[0] ?? "";
    expect(example).toMatch(/Reddit|Hacker News|Bluesky/);
    expect(example).not.toMatch(/\bX\b|LinkedIn|Facebook|Threads/);
  });

  it("follows the brief: one primary action, the example near the hero, the price beside it", () => {
    expect(text).toContain("Find people already asking for what you built.");
    expect(html.indexOf('aria-label="Example post card"')).toBeLessThan(html.indexOf('id="how"'));
    expect(html).toContain('href="#example"');
  });

  it("shows the disclosure on the example card, as the real Reply card does (PLAN 2.2.3)", () => {
    const example = /aria-label="Example post card"[\s\S]*?<\/figure>/.exec(html)![0];
    expect(example).toContain("Say you built it.");
  });

  it("puts every word of the example card in its claims row", () => {
    const row = claims.split("\n").find((l) => l.startsWith("| landing-example "))!;
    const example = /aria-label="Example post card"[\s\S]*?<\/figure>/.exec(html)![0];
    const pieces = [...example.matchAll(/>([^<>]+)</g)]
      // A highlight splits a sentence; the punctuation left at a piece's edge is not a word.
      .map((m) =>
        m[1]!
          .replace(/&#x27;/g, "'")
          .replace(/^[\s?.,·]+/, "")
          .trim(),
      )
      .filter(Boolean);
    expect(pieces.length).toBeGreaterThan(5);
    for (const piece of pieces) expect(row, piece).toContain(piece);
  });

  it("ends with the price and a way to start, and folds the questions into a list you can open", () => {
    const closing = html.slice(html.lastIndexOf('aria-labelledby="start"'));
    expect(closing).toContain("$69 a month, tax included where it applies");
    expect(closing).toMatch(/href="\/login\?next=%2Fapp"/);
    expect(html.match(/<details/g)?.length).toBeGreaterThanOrEqual(6);
  });

  it("says where posts come from, with the provider on the sources page, and shows the full price", () => {
    expect(text).toContain("Reddit through a web data company");
    expect(html).toContain('href="/sources"');
    expect(text).toContain("$69 a month, tax included where it applies");
  });

  it("says the free 3-day trial up front, in the first screen and in the pricing, with the way to skip it", () => {
    // The founder, 2 Dec 2026: make the trial unmissable.
    expect(text).toContain("Free for 3 days");
    expect(text).toContain("Prefer to skip the trial? Start the plan now and pay $69 today.");
  });

  it("puts the trial in the main button and the risk-free reasons right under it (3 Dec 2026)", () => {
    // Free-trial practice: name the free trial in the action itself, then answer the worries
    // (cost today, being charged without warning, getting out) right under it.
    vi.stubEnv("LAUNCH_OPEN", "true");
    let open = "";
    try {
      open = renderToStaticMarkup(<Home />);
    } finally {
      vi.unstubAllEnvs();
    }
    const hero = open.slice(open.indexOf('id="hero"'), open.indexOf('id="example"'));
    const heroText = hero.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(heroText).toContain("Start your free trial");
    // One line under the button, not five (a Reddit reader, 5 Dec 2026): the price stays beside it.
    expect(heroText).toContain("Free for 3 days, then $69 a month, tax included where it applies.");
    expect(heroText).not.toContain("Reminder 48 hours before you pay");
    expect(heroText).not.toContain("$0 today");
  });

  it("labels the hero mockup as an example inside it, with no caption line above (3 Dec 2026)", () => {
    expect(text).not.toContain("Example, invented, for a product that sends invoice reminders");
    expect(text).toContain("Example product");
    expect(text).not.toContain("Your product");
  });

  it("says X is coming later while X is off, and no other sentence mentions X", () => {
    expect(text).toContain("X is coming later.");
    const sentences = text.split(/(?<=[.?!])\s+/);
    expect(sentences.filter((s) => /\bX\b/.test(s))).toEqual(["X is coming later."]);
  });

  it("names X with the official APIs once X is switched on, and keeps 7 days for it (2 Dec 2026)", () => {
    vi.stubEnv("SOURCE_X_ENABLED", "true");
    try {
      const on = renderToStaticMarkup(<Home />)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ");
      expect(on).toContain("Hacker News, Bluesky and X through their official APIs.");
      expect(on).not.toContain("X is coming later.");
      expect(on).toContain("or 7 days for Reddit and X.");
      expect(on).toContain("For Reddit, X and Bluesky posts, we draft a reply");
      expect(on).toContain("For Reddit, X and Bluesky posts we can suggest a reply.");
      // Every sentence the X-on page can render is in the register too.
      const onHtml = renderToStaticMarkup(<Home />);
      expect(unclaimedBlocks(onHtml).missing).toEqual([]);
      expect(
        checkCopy([{ text: on, line: 1 }], "landing", loadDenylist(), claimNumbers(claims)),
      ).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("shows no testimonials, counts or badges", () => {
    expect(text).not.toMatch(/testimonial|customers love|trusted by|as seen on|users\b/i);
  });

  it("makes the free audit the one primary action once it is open (docs/DESIGN-V2.md 4.1)", () => {
    vi.stubEnv("AI_AUDIT_ENABLED", "1");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    vi.stubEnv("AI_AUDIT_EMAIL_OPTIONAL", "1");
    let open = "";
    try {
      open = renderToStaticMarkup(<Home />);
    } finally {
      vi.unstubAllEnvs();
    }
    // The audit has its own sections now (10 Dec 2026): proof strip, problem, Audit, Fix, Find
    // buyers, and a sample report; the features lead with finding buyers.
    expect(open).toContain("The audit needs no account and no card");
    expect(open).toContain("Example: the Get found tab");
    expect(open).toContain("Then find the people asking.");
    const features = open.slice(open.indexOf('aria-labelledby="features"'));
    expect(features.indexOf(">A daily feed of buyers<")).toBeLessThan(
      features.indexOf(">Get found<"),
    );
    expect(open).not.toContain("See an example");
    // The hero says both halves: get found (audit, search basics), then find customers (Reply feed).
    // The founder, 13 Dec 2026 (after a buyer's feedback): lead with the feed, and the audit is
    // the free way in.
    expect(open).toContain("Find people already asking for what you built.");
    expect(open).toContain("Start with a free check of what AI assistants say about your site.");
    expect(open).not.toContain("Get found. Find them.");
    expect(html).not.toContain("Start with a free check of what AI assistants say");
    expect(unclaimedBlocks(open).missing).toEqual([]);
    // The hero holds the website box and the audit button itself (12 Dec 2026), then the report.
    const hero = open.slice(open.indexOf('id="hero"'), open.indexOf('id="sample"'));
    // One bigger button, straight to the website box (the founder, 13 Dec 2026), with no "Talk to
    // sales" and nothing under it. It is not called a trial: it opens the free audit.
    expect(hero).not.toContain("Talk to sales");
    expect(hero).not.toContain("mailto:");
    expect(hero).toMatch(/<a[^>]*href="\/ai-audit"[^>]*>Try it free on your website<\/a>/);
    expect(hero.match(/<a[^>]*href="\/ai-audit"/g)).toHaveLength(1);
    expect(hero).not.toContain("Start free trial");
    const heroText = hero.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(heroText).not.toContain("No account needed.");
    expect(heroText).not.toContain("tax included");
    // The pricing block sells the trial, not the audit.
    const pricing = open.slice(
      open.indexOf('aria-labelledby="pricing"'),
      open.indexOf('aria-labelledby="faq"'),
    );
    expect(pricing).not.toContain('href="/ai-audit"');
    expect(pricing).toMatch(
      /<a[^>]*href="\/login\?next=%2Fapp"[^>]*>(Start your free trial|Sign in with your invitation)<\/a>/,
    );
    const final = open.slice(open.lastIndexOf('aria-labelledby="start"'));
    expect(final).toContain('href="/ai-audit"');
    expect(unclaimedBlocks(open).missing).toEqual([]);
  });

  it("keeps sign-in as the action while the audit is closed, never a link to a closed page", () => {
    expect(html).not.toContain('href="/ai-audit"');
  });
});

describe("the platforms the home page names (compliance review, 10 Dec 2026)", () => {
  it("names only the collect sources switched on, never Reddit while it is off", () => {
    vi.stubEnv("AI_AUDIT_ENABLED", "1");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    vi.stubEnv("SOURCE_HACKERNEWS_ENABLED", "true");
    vi.stubEnv("SOURCE_BLUESKY_ENABLED", "true");
    vi.stubEnv("SOURCE_REDDIT_ENABLED", "");
    let page = "";
    try {
      page = renderToStaticMarkup(<Home />)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ");
    } finally {
      vi.unstubAllEnvs();
    }
    expect(page).toContain("Hacker News and Bluesky, read for you each day");
    expect(page).toContain("Hacker News and Bluesky, collected for you each day.");
    expect(page).not.toMatch(/Reddit, (read|collected) for you each day/);
  });
});

describe("the hero's audit actions", () => {
  it("get the same minute as /ai-audit, so an audit started from the hero is not cut off", () => {
    expect(maxDuration).toBe(60);
  });
});
