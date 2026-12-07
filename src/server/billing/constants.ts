/** Billing constants from docs/BRIEF.md, "Payments and consumer law". Changing one needs founder sign-off. */

/**
 * The trial: 3 days, card required, free (the founder, 2 Dec 2026, replacing the £1 fee of D7).
 * Nothing is charged until it ends.
 */
export const TRIAL_DAYS = 3;

/**
 * The one plan as the public pages state it (docs/claims.md "plan-price"): $69 a month, tax
 * included (the founder, 7 Dec 2026: US dollars, up from £29, which was down from £39 on 2 Dec). /api/health reports the Stripe price invalid unless it is exactly this, so the pricing
 * page can never show a number Checkout does not charge.
 */
export const ADVERTISED_PRICE = { unitAmount: 6900, currency: "usd", interval: "month" } as const;

/**
 * The full refund window on the first payment, in hours (the founder's own policy, 1 Dec 2026; the
 * terms and CONSENT_WORDING in consent.ts state it). Shown on public pages, never used to decide a
 * refund: the founder makes refunds in Stripe. Change it together with the terms and the consent.
 */
export const FULL_REFUND_HOURS = 24;

/** Reminder email goes out at least this long before the first charge (DMCC subscription rules). */
export const REMINDER_HOURS_BEFORE_CHARGE = 48;

/**
 * How often the trial-reminder cron runs, in hours. Must match `vercel.json`, which
 * tests/deploy/vercel-config.test.ts checks: 24 on Vercel Hobby (daily), 1 once the founder
 * confirms Vercel Pro (hourly). The reminder window widens with the period so the email still
 * lands at least 48 hours before the charge.
 */
export const REMINDER_CRON_PERIOD_HOURS = 1;

/** Allowance for scheduler jitter: Vercel Hobby fires a daily cron anywhere within its hour. */
export const REMINDER_SCHEDULER_SLACK_HOURS = 1;

/**
 * Runs the reminder may miss (a failed send, an outage, a skipped invocation) and still land at
 * least 48 hours before the charge. Each tolerated miss widens the window by one cron period.
 */
export const REMINDER_MISSED_RUNS_TOLERATED = 1;

/** App paths the billing flow links to (docs/PLAN.md, section 4.2). */
export const BILLING_PATHS = {
  settings: "/app/settings",
  // Stripe fills in {CHECKOUT_SESSION_ID}; the welcome step confirms the session server-side.
  checkoutSuccess: "/app/reply?welcome=1&session_id={CHECKOUT_SESSION_ID}",
  checkoutCanceled: "/app/billing?checkout=canceled",
} as const;

/**
 * Subscription statuses that unlock the product. `past_due` is deliberately excluded: the
 * brief does not say how long a failed card keeps access, so the safe default is none.
 * Decide this with the founder before launch (docs/PHASE0-FINDINGS.md).
 */
export const ENTITLED_STATUSES = ["trialing", "active"] as const;

/**
 * Statuses where a Stripe subscription still exists and may bill. A second checkout in any of
 * these would create a duplicate subscription and double-charge, so it is refused. For past_due
 * and unpaid the right move is the billing portal, to fix the payment method.
 */
export const LIVE_SUBSCRIPTION_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "unpaid",
  "paused",
] as const;
