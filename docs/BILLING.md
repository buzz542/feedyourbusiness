# Billing setup (Stripe, test mode first)

Billing code lives in `src/server/billing/`. It runs in test mode only until you unlock live mode yourself.
Nothing here needs a live key, and Claude should never ask for one.

## How it works

- **Checkout:** `POST /api/billing/checkout` (signed-in user, same-origin only) creates a Stripe Checkout
  Session: subscription, free 3-day trial (since 2 Dec 2026; the £1 fee is gone), card required, the renewal terms shown on the payment page, Managed
  Payments (merchant of record) on. It refuses if the user already has a live subscription, including `past_due`.
- **Webhook:** `POST /api/billing/webhook` verifies the signature on the raw body, then applies the event. It
  re-fetches the subscription from Stripe instead of trusting the payload, ignores events older than the last
  one applied, and skips events it has already processed.
- **Cancel:** `POST /api/billing/cancel` with `{ "action": "cancel" | "resume" }` schedules cancellation at the
  end of the period. The Settings page (M8) calls it after one confirmation click: two clicks in total.
- **Portal:** `POST /api/billing/portal` opens the Stripe billing portal, for updating the card.
- **Reminder:** `GET /api/cron/trial-reminders` sends the email at least 48 hours before the first charge, even
  if one run fails. On the Hobby plan `vercel.json` runs it daily (73 to 98 hours ahead); once Vercel Pro is on
  it runs hourly (50 to 52 hours). `REMINDER_CRON_PERIOD_HOURS` must match the schedule, and live billing
  refuses to start until it is hourly (`docs/PLAN.md`, D6 and section 13).

Access follows `profiles.plan`, which only the webhook can change. `trialing` and `active` unlock the product.

## Tiers (the founder, 10 Dec 2026)

Four tiers live in `src/server/billing/tiers.ts`; docs/research/pricing-tiers.md has the reasoning.

| Tier    | Price        | Stored as `profiles.plan` | Env var                                         | On sale when                           |
| ------- | ------------ | ------------------------- | ----------------------------------------------- | -------------------------------------- |
| Starter | $29 a month  | `starter`                 | `STRIPE_PRICE_ID_STARTER`                       | the env var is set                     |
| Founder | $69 a month  | `pro` (its old name)      | `STRIPE_PRICE_ID_FOUNDER`, or `STRIPE_PRICE_ID` | always (every existing customer)       |
| Growth  | $149 a month | `growth`                  | `STRIPE_PRICE_ID_GROWTH`                        | the env var is set (built 11 Dec 2026) |
| Agency  | $349 a month | `agency`                  | `STRIPE_PRICE_ID_AGENCY`                        | never yet: nothing is built behind it  |

- Starter has Find clients only. Get found shows an upgrade note, and the weekly audit re-run skips Starter.
- Checkout charges the tier's price and refuses any Stripe price that is not exactly its advertised amount,
  tax-inclusive, USD, monthly. `/api/health` checks every tier whose env var is set.
- The webhook maps the subscription's price back to its tier and writes `plan`. A price that is none of ours
  is treated as Founder (`pro`), which is what every subscription was before tiers.
- The pricing page and terms read the price env vars and `AUDIT_RECHECK_ENABLED` at build time: redeploy
  after changing any of them.
- Growth is built (11 Dec 2026): twice the daily feed volume, Rivals over time, CSV downloads, and checks
  every 3 days while the weekly re-run is on. It sells once `STRIPE_PRICE_ID_GROWTH` is set ($149.00 USD,
  monthly, tax-inclusive) and production has the tiers migration. Agency is `built: false` and not listed on the pricing page at all (the founder, 12 Dec 2026): its core
  (client workspaces, seats) needs your decision on D9, so its env var does nothing.
- Before Starter goes on sale, run the migration `audit_conversion_tiers` on production (it adds `starter`
  to the allowed plans). Until then a Starter subscription could not be written.

### Stripe steps for the tiers (you do these; Claude never creates Stripe objects)

1. **Starter price.** In Stripe (test mode first, then live), on a product named "FeedYourBusiness Starter"
   (or on the existing product, your choice), add a recurring price: **$29.00 USD, monthly, tax behavior
   "inclusive"**. Copy its `price_...` ID.
2. **Founder price.** Nothing new: the existing $69 price stays. Optionally copy it into
   `STRIPE_PRICE_ID_FOUNDER` too; `STRIPE_PRICE_ID` keeps working.
3. **Growth and Agency.** Growth: when you want to sell it, add a $149.00 USD monthly, tax-inclusive price and
   set `STRIPE_PRICE_ID_GROWTH`; add it to the portal's plan switching too. Agency: do not create a price yet.
4. **Customer portal: plan switching.** In Settings, Billing, Customer portal, turn on "Customers can switch
   plans" and add the Starter and Founder prices (only those two). Until you do, the pricing page and the
   Get found upgrade note tell people to email you, and you switch them in the Dashboard. The webhook
   listens for `customer.subscription.updated`, so either way `profiles.plan` follows by itself. Tell Claude
   when the portal can switch plans, and the copy can point to Settings instead.
5. **Production migration first.** Tell Claude "yes" to the migration `audit_conversion_tiers` on production
   before anything else in this list goes live. Without it the database refuses `plan = starter`, so a
   Starter customer would pay and get no access. `/api/health` reports `stripe_price` invalid if a Starter
   price is set while the migration is missing.
6. **Vercel.** Add `STRIPE_PRICE_ID_STARTER` (Production, and Preview if you test there). Paste the ID to
   Claude and it can add it with the Vercel connector (it is not a secret), then redeploy: the pricing page
   reads the env at build time.
7. **Check.** `curl -H "Authorization: Bearer $CRON_SECRET" https://feedyourbusiness.app/api/health`:
   `stripe_price` should end with "tiers priced: starter, founder". Then a test checkout from
   `/pricing`, Starter button: the Stripe page shows $29, and `profiles.plan` becomes `starter`.

Starter has no free trial and no suggested replies (the founder, 12 Dec 2026); only Founder keeps
the 3-day trial; Growth has none either. When you move someone to Starter by hand in Stripe while they are trialing,
end the trial in the same change, or they keep a trial Starter never offers.

## Steps

1. **Authorize Stripe.** In claude.ai, open Settings, then Connectors, and authorize Stripe. Until then Claude
   cannot create Stripe objects. You can also do steps 3 to 5 in the Dashboard.
2. **Confirm Managed Payments.** In the Stripe Dashboard check that your account is eligible for Managed
   Payments (https://docs.stripe.com/payments/managed-payments). Note its fees, the countries it supports, how it
   shows tax, and whether it supports free trials. If it does not fit, the brief's fallback is Paddle.
3. **Create the price** (test mode first, tax-inclusive, in US dollars). The product "FeedYourBusiness" gets one
   recurring monthly price of $69 USD (`STRIPE_PRICE_ID`; it was £29 until 7 Dec 2026, and £39 before 2 Dec 2026). The trial is free, so
   there is no trial price, and `STRIPE_TRIAL_PRICE_ID` is no longer read. Checkout and `/api/health`
   refuse any other amount or currency. Then run a test checkout and confirm nothing is charged at
   checkout and $69 is charged after the 3-day trial. Confirm
   Managed Payments supports USD first; if it does not, tell the session before anything is built on it.
4. **Customer portal:** enable it in test mode and allow payment method updates. Cancellation happens in our
   own Settings page, so the portal is only for cards.
5. **Webhook endpoint:** add `https://<your-domain>/api/billing/webhook` for exactly these events:
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`. Copy the signing secret (`whsec_...`). Locally use
   `stripe listen --forward-to localhost:3000/api/billing/webhook` and its printed secret.
6. **Environment variables.** Production values go in Vercel only. For `.env.local` and the Claude Code
   session use the development Supabase project and Stripe test keys (`docs/PLAN.md`, F12), never the
   production Supabase secret key. Never commit them.

   | Variable                               | Value                                                     |
   | -------------------------------------- | --------------------------------------------------------- |
   | `STRIPE_SECRET_KEY`                    | `sk_test_...`                                             |
   | `STRIPE_WEBHOOK_SECRET`                | `whsec_...`                                               |
   | `STRIPE_PRICE_ID`                      | `price_...` ($69 a month, USD, the Founder tier)          |
   | `STRIPE_PRICE_ID_STARTER`              | `price_...` ($29 a month, USD), when Starter goes on sale |
   | `STRIPE_MANAGED_PAYMENTS`              | `true` (the default)                                      |
   | `NEXT_PUBLIC_SITE_URL`                 | your deployed URL, or `http://localhost:3000`             |
   | `NEXT_PUBLIC_SUPABASE_URL`             | `https://hoqbflkszzoojdswbrgy.supabase.co`                |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | from the Supabase dashboard, API keys                     |
   | `SUPABASE_SECRET_KEY`                  | from the Supabase dashboard, API keys. Server only.       |
   | `RESEND_API_KEY`, `EMAIL_FROM`         | from Resend, with the sending domain verified             |
   | `CRON_SECRET`                          | a long random string (Vercel sends it as a Bearer token)  |

7. **Check the wiring** with one request (`docs/PLAN.md`, section 16):
   `curl -H "Authorization: Bearer $CRON_SECRET" https://<your-domain>/api/health`. `stripe_config`,
   `stripe_price` and `stripe_webhook` must all say `ok`; anything else names what is missing.
8. **Test end to end** with Stripe's test cards: start checkout, complete it, and watch `profiles` change
   (`plan = pro`, `subscription_status = trialing`). Cancel from the portal or the cancel route and confirm
   `cancel_at_period_end`. `stripe trigger customer.subscription.created` checks the endpoint answers: the
   webhook acknowledges it as ignored (200), because a triggered subscription carries no FeedYourBusiness user.

## Before going live (you do this yourself, in manual mode)

- [ ] Managed Payments (or Paddle) is confirmed and live on the account.
- [ ] Vercel Pro is on, `vercel.json` runs `trial-reminders` hourly and `REMINDER_CRON_PERIOD_HOURS` is 1.
- [ ] Business details, support email, Terms and Privacy URLs, and statement descriptor are set in Stripe.
- [ ] The pricing page shows the full price, tax included where it applies, and renewal and cancellation terms
      before checkout.
- [ ] Test-mode run passed: checkout, trial reminder email, two-click cancel, account deletion.
- [ ] A separate live webhook endpoint exists, with its own signing secret.
- [ ] You set `STRIPE_SECRET_KEY` to the live key **and** `BILLING_LIVE_ENABLED=true`. Without both, and with
      Managed Payments off, the app refuses to start billing in live mode.
- [ ] Take one real payment with your own card, then refund it.
- [ ] A solicitor has reviewed the terms, refund wording and consent at checkout.
