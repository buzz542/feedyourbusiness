import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { unclaimedBlocks } from "../../../../../compliance/lib/claims-blocks";
import { loadDenylist } from "../../../../../compliance/lib/denylist.mjs";
import { checkCopy, claimNumbers } from "../../../../../compliance/lib/scan-copy";
import {
  ADVERTISED_PRICE,
  FULL_REFUND_HOURS,
  REMINDER_CRON_PERIOD_HOURS,
  REMINDER_HOURS_BEFORE_CHARGE,
  REMINDER_SCHEDULER_SLACK_HOURS,
  TRIAL_DAYS,
} from "@/server/billing/constants";
import { CONSENT_WORDING } from "@/server/billing/consent";
import { formatMoney } from "@/server/billing/terms";
import { safeNextPath } from "@/server/auth/next-path";
import { PAYWALL_NOTE_SIGNATURE, SIGNUP_FROM_REPORT, signupFromReport } from "./paywall";
import { PaywallCard } from "./paywall-card";

/**
 * The report's paywall card (docs/DESIGN-V2.md 4.3): a short note, the trial as steps, the full
 * price, the refund, two-click cancel and one button. The report headline above carries the result.
 * Price and terms come from the billing constants, so the card stays true if billing changes.
 */
const claims = readFileSync("docs/claims.md", "utf8");
const render = (props: Partial<Parameters<typeof PaywallCard>[0]> = {}) =>
  renderToStaticMarkup(<PaywallCard {...props} />);
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const price = formatMoney(ADVERTISED_PRICE.unitAmount, ADVERTISED_PRICE.currency).replace(
  /\.00$/,
  "",
);

describe("the paywall card", () => {
  const html = render();
  const t = text(html);

  it("does not repeat the result: the report headline above already says it", () => {
    expect(html).not.toContain("data-audit-result");
    expect(t).not.toMatch(/Your result|was named in/);
  });

  it("states the advertised price, tax included, and the trial only while billing has one", () => {
    expect(price).toBe("$69");
    expect(t).toContain(`${price} a ${ADVERTISED_PRICE.interval}, tax included where it applies.`);
    if (TRIAL_DAYS > 0) expect(t).toContain(`Free for ${TRIAL_DAYS} days, then ${price} a month`);
    const noTrial = text(render({ trialDays: 0 }));
    expect(noTrial).not.toMatch(/trial|Free for/i);
    expect(noTrial).toContain(`${price} a month, tax included where it applies.`);
  });

  it("states the full refund in the same hours as the terms and the checkout consent", () => {
    expect(CONSENT_WORDING).toContain(`within ${FULL_REFUND_HOURS} hours of my first payment`);
    expect(t).toContain(
      `If you ask within ${FULL_REFUND_HOURS} hours of your first ${price} payment, we refund that payment in full.`,
    );
    expect(t).toContain("Cancel online in Settings in two clicks.");
  });

  it("has one action, Create an account, tagged as coming from the audit report", () => {
    expect(SIGNUP_FROM_REPORT).toBe("/signup?utm_source=ai-audit&utm_medium=report");
    // The one action, plus the plain link to how a refund is asked for.
    expect(html.match(/<a\b/g)).toHaveLength(2);
    expect(html).toContain('href="/terms#cooling-off"');
    expect(html.match(/<button\b/g)).toBeNull();
    expect(html).toMatch(
      /<a[^>]*href="\/signup\?utm_source=ai-audit&amp;utm_medium=report"[^>]*>Create an account<\/a>/,
    );
  });

  it("carries the report through sign-up to the claim step, as a safe app path (PAID-FIX F1)", () => {
    const token = "c".repeat(64);
    const href = signupFromReport(token);
    const next = new URL(href, "https://app.example.test").searchParams.get("next");
    expect(next).toBe(`/app/claim-audit/${token}`);
    // The sign-up, code and sign-in steps keep it only through safeNextPath.
    expect(safeNextPath(next)).toBe(`/app/claim-audit/${token}`);
    expect(href).toContain("utm_source=ai-audit&utm_medium=report");
    const card = render({ token });
    expect(card).toContain(`href="${href.replace(/&/g, "&amp;")}"`);
    // A malformed token is never put into the link.
    expect(signupFromReport("../../admin")).toBe(SIGNUP_FROM_REPORT);
  });

  it("signs the note with the founder's name, and never claims a team", () => {
    expect(PAYWALL_NOTE_SIGNATURE).toBe("Toby Burrows");
    expect(html).toMatch(/data-paywall-signature[^>]*>Toby Burrows</);
    expect(render({ signature: null })).not.toContain("data-paywall-signature");
    expect(t).not.toMatch(
      /\b(our team|the team|we are a|small team|solo|one person|indie team)\b/i,
    );
    const signed = render({ signature: "Sam Example" });
    expect(signed).toMatch(/data-paywall-signature[^>]*>Sam Example</);
  });

  it("tells the founder's story only when the note is signed", () => {
    expect(text(render({ signature: null }))).not.toMatch(
      /Every time I started|I built FeedYourBusiness/,
    );
    const signed = text(render({ signature: "Sam Example" }));
    expect(signed).toContain("Every time I started a business of my own");
    expect(signed).toContain("I built FeedYourBusiness to find the people");
  });

  it("says a card is required while there is a trial, and nothing about a card without one", () => {
    if (TRIAL_DAYS > 0) expect(t).toContain("A card is required to start the trial.");
    expect(text(render({ trialDays: 0 }))).not.toMatch(/card is required/i);
  });

  it("shows the trial as three steps in order: today, the reminder, the first charge", () => {
    const steps = /<ol[^>]*data-trial-timeline[^>]*>([\s\S]*?)<\/ol>/.exec(html)?.[1] ?? "";
    const items = [...steps.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => text(m[0]).trim());
    expect(items).toHaveLength(3);
    expect(items[0]).toMatch(
      /^Today, when you start the trial Full access, and nothing is charged today\.$/,
    );
    expect(items[1]).toContain(
      `We email you at least ${REMINDER_HOURS_BEFORE_CHARGE} hours before your first charge.`,
    );
    expect(items[2]).toContain(`In ${TRIAL_DAYS} days`);
    expect(items[2]).toContain(
      `Your card is charged ${price}, unless you cancel before then. After that, ${price} every month until you cancel.`,
    );
    // Timeline, then price, then the one action.
    expect(html.indexOf("data-trial-timeline")).toBeGreaterThan(html.indexOf("data-paywall-note"));
    expect(html.indexOf("data-trial-timeline")).toBeLessThan(html.indexOf("tax included"));
    expect(html.indexOf("tax included")).toBeLessThan(html.indexOf("Create an account"));
  });

  it("takes every day and hour from the billing constants", () => {
    const t5 = text(render({ trialDays: 5, reminderHours: 72 }));
    expect(t5).toContain("In 5 days");
    expect(t5).toContain("Free for 5 days, then");
    expect(t5).toContain("We email you at least 72 hours before your first charge.");
    const oneDay = text(render({ trialDays: 1 }));
    expect(oneDay).toContain("In 1 day ");
    // A 48 hour reminder cannot come before a charge 24 hours away: the card does not promise one.
    expect(oneDay).not.toMatch(/We email you/);
  });

  it("promises the reminder only when the reminder cron can send it in time", () => {
    // The first run after the trial starts can come one cron period plus the scheduler's slack
    // later, and must still be at least the reminder's hours before the charge.
    const fits =
      TRIAL_DAYS * 24 >=
      REMINDER_HOURS_BEFORE_CHARGE + REMINDER_CRON_PERIOD_HOURS + REMINDER_SCHEDULER_SLACK_HOURS;
    expect(/We email you/.test(t)).toBe(fits);
    // The shipped cadence fits; if it changes so it does not, the default card drops the step.
    expect(fits).toBe(true);
    // A daily cron (Vercel Hobby): 48 + 24 + 1 hours do not fit in a 3 day trial.
    expect(text(render({ trialDays: 3, cronPeriodHours: 24 }))).not.toMatch(/We email you/);
    expect(text(render({ trialDays: 3, schedulerSlackHours: 24 }))).not.toMatch(/We email you/);
    expect(text(render({ trialDays: 3, cronPeriodHours: 23, schedulerSlackHours: 1 }))).toMatch(
      /We email you/,
    );
  });

  it("stays true with no trial: no timeline, no reminder, no card line, the plan starts today", () => {
    const none = render({ trialDays: 0 });
    expect(none).not.toContain("data-trial-timeline");
    expect(text(none)).not.toMatch(/trial|reminder|Free for|nothing is charged/i);
    expect(text(none)).toContain(`${price} a month, tax included where it applies.`);
    expect(none).toMatch(/>Create an account<\/a>/);
  });

  it("has no countdown, scarcity, pre-ticked box or blurred teaser", () => {
    expect(t).not.toMatch(/only today|hurry|left at this price|limited|expires|ends in/i);
    expect(html).not.toMatch(/<input|blur|countdown/i);
  });

  it("has a claims row for every sentence and passes the copy gate", () => {
    const fixed = html;
    const { blocks, missing } = unclaimedBlocks(fixed);
    expect(blocks.length).toBeGreaterThanOrEqual(5);
    expect(missing).toEqual([]);
    expect(
      checkCopy([{ text: text(fixed), line: 1 }], "paywall", loadDenylist(), claimNumbers(claims)),
    ).toEqual([]);
    expect(claims).toMatch(/\| paywall-note .*founder to verify/);
  });
});
