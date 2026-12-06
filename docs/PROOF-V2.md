# Proof it worked, version 2: matching real sales (plan only, nothing built)

Status: a plan for the founder to approve or reject. No code, no new processor and no new data exists
for it. Version 1 (built 6 Dec 2026) is the Results tab: tracked links with UTM tags, daily click
counts, and customers the user marks by hand with optional revenue.

## What version 1 cannot know

- Whether a click turned into a sale. Clicks are counted on our redirect; what happens on the user's
  site is invisible to us.
- Whether a customer came from a reply. The user marks it, so it depends on them remembering.
- Revenue is typed in by the user, so it can be wrong or missing.

## What version 2 would do

Match Stripe payments to a tracked link, so the user does not have to remember. Two ways to do it,
smallest first.

### Option A: carry the link's code into checkout (no access to the user's Stripe account)

1. The redirect already adds `utm_content=<code>`. The user's site reads it, and passes it to Stripe
   Checkout as `client_reference_id` or session metadata. This is the user's own work on their own
   site; we give them a short snippet in the docs.
2. The user pastes a Stripe webhook secret for a one-way endpoint we host? No. That needs their key.
   Instead, the user exports payments (CSV) or enters the code with the sale.
3. We would add "Mark customer from a payment code" so a customer mark can reference the code.

Cost to us: one small form and a CSV import. No new processor. Weakness: the user must change their
checkout, which many indie makers will not do.

### Option B: read-only Stripe connection (recommended if we do version 2)

1. The user connects Stripe with Stripe Connect OAuth, read-only scope (or pastes a restricted key
   that can read charges and checkout sessions, nothing else).
2. Each day we read new Checkout Sessions and payments for the user's account. For each one that
   carries our `utm_content` code (in metadata or `client_reference_id`) we create a customer mark
   with the amount and currency, tied to that tracked link. Nothing else is stored: no customer
   name, email, card detail or Stripe id beyond an opaque payment reference used to avoid counting
   the same payment twice.
3. The user can disconnect at any time, which deletes the stored token and stops reads.

Cost to us: Stripe Connect is a new processor relationship and a new outbound host. Running
reads for every user has a Stripe API cost of zero but a support cost.

## Questions the founder must answer before any build

1. Which option, A or B, or neither?
2. Is a new processor (Stripe Connect for the users' accounts, separate from our own billing) allowed?
   CLAUDE.md says ask before adding one, and the plan's processor list (12.4) would change.
3. Revenue rule: show gross charge or net of refunds? Refunds would need webhooks or a daily read.
4. Retention: how long do we keep a payment reference? Proposal: for as long as the customer mark
   exists, and never more than the user's account.

## UK GDPR notes

- A payment reference alone is not personal data about the buyer if we keep no name, email or card
  detail, but it is a pointer into the user's Stripe account, so treat it as sensitive: encrypt the
  stored token, keep it server-side only, never log it.
- We would be a processor for the user's own customer data if we read buyer details; reading only
  amounts and our own code keeps us clear of that. Do not widen the read scope later without
  revisiting this.
- Never build a cross-platform profile of a buyer. A mark ties a payment to a link, not to a person.

## What would not change

FeedYourBusiness still never posts, replies, votes, follows or messages anyone. The user still posts
every reply themselves.
