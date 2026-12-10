# Experiment: card-required trial vs no-card trial (plan only, 10 Dec 2026)

Status: **plan only. The no-card arm is not built and does not ship without the founder's yes.** Today's
checkout collects a card for every trial (`payment_method_collection: "always"` in
`src/server/billing/checkout.ts`).

## Hypothesis

Removing the card from the 3-day trial raises **paid customers per completed free audit**, because many
more audit visitors start a trial, and enough of them add a card before the trial ends to beat the
card-required arm.

The opposite is just as plausible: no-card trials usually convert to paid at a much lower rate, and our
trial is only 3 days, which leaves little time to add a card. That is why the metric is paid customers, not
trial starts. A no-card trial will always "win" on trial starts.

## Arms

- **A (control): card required.** As today.
- **B: no card.** Checkout with `payment_method_collection: "if_required"` and
  `trial_settings.end_behavior.missing_payment_method: "cancel"`, so a trial without a card ends cleanly
  and nobody is charged by surprise. The trial reminder email (48 hours before the charge) becomes "add a
  card to keep access" for trials without one. Because the trial is 3 days and the reminder goes at least
  48 hours ahead, the reminder for arm B goes out on day 1.

## Assignment

- Unit: the completed audit (its token), so the same visitor sees the same arm from report to checkout.
- Assignment: a hash of the audit token, 50/50, computed server-side. No cookie, no third party, nothing
  stored on the visitor (the events table only, PLAN 12.6). The arm travels to checkout as a parameter the
  server re-derives from the token, never trusted from the browser.
- Visitors who reach checkout without an audit (straight from pricing) stay in arm A and are excluded from
  the analysis.

## Metric

- **Primary:** paid conversions per completed audit, where "paid" means the first charge succeeded (the
  subscription moved from `trialing` to `active`). Measured from the events table: `audit_completed` (the
  denominator, by arm) and the `trialing` to `active` change from the Stripe webhook (the numerator).
- **Secondary:** trial starts per audit (`trial_started`), trial-to-paid rate, 30-day retention of paid
  customers (a no-card arm may bring in people who churn after one month), refunds in the first 24 hours.

## Sample size at realistic traffic

Two-sided test, 5 percent significance, 80 percent power, equal arms. Assume today's arm A converts 2.5
percent of completed audits to paid (for example 5 percent start a trial and half of those pay). That
baseline is a guess until we have a month of `audit_completed` and `trial_started` events; replace it then.

| Arm A paid per audit | Arm B paid per audit | Relative lift | Audits needed per arm | Total audits |
| -------------------- | -------------------- | ------------- | --------------------- | ------------ |
| 2.5%                 | 3.5%                 | +40%          | about 4,560           | about 9,100  |
| 2.5%                 | 3.75%                | +50%          | about 3,040           | about 6,100  |
| 2.5%                 | 5.0%                 | +100%         | about 900             | about 1,800  |
| 1.5%                 | 2.5%                 | +67%          | about 3,070           | about 6,150  |

Formula: n per arm = (1.96 + 0.84)^2 x (p1(1 - p1) + p2(1 - p2)) / (p2 - p1)^2.

## Duration

- At 30 completed audits a day, detecting a doubling takes about **60 days**; detecting +40 percent takes
  about **300 days**. At 100 audits a day, about 18 and 91 days.
- Add 4 days at the end for the last trials to reach their first charge (3-day trial plus a day for the
  webhook and retries).
- Run whole weeks, so weekday and weekend traffic are in both arms equally.

**Honest read:** at early traffic this test can only detect a large effect. If audits stay under about 50 a
day, a classic A/B test is not worth running yet. The better first step is a **sequential switch**: run arm
B for a fixed four weeks, compare paid per audit with the four weeks before, and accept that it is weak
evidence. Or wait until traffic supports the test. Decide which before starting, never after looking.

## Guardrails (stop the test early if any trips)

- Paid conversions per audit in arm B fall below half of arm A after 300 audits per arm.
- Refunds or chargebacks in arm B more than double arm A's.
- Card-testing or abuse: more than 5 trials a day from accounts that never open the app (a no-card trial is
  cheap to abuse; each one triggers a first run that costs us money on the Reply feed).
- Spend: the first-run cost of no-card trials exceeds $100 in a week.
- Any complaint that someone was charged without expecting it (should be impossible in arm B).

## What has to be built for arm B (not built)

1. Arm assignment from the audit token, carried to checkout.
2. A checkout branch with `payment_method_collection: "if_required"` and cancel on a missing card.
3. The reminder email variant ("add a card to keep access") and its claims rows.
4. Pricing and checkout copy for arm B: "No card needed for the trial" and what happens at the end. Every
   sentence gets a `docs/claims.md` row, and the terms and consent wording change, so the solicitor sees it.
5. The analysis query in `/admin`.

## Decision needed from the founder

Yes or no to building arm B, and which design: the A/B test (needs about 50 or more audits a day) or the
four-week sequential switch.
