# Design v2: brand, funnel and app feel

Status: draft for the founder, 7 Dec 2026. Written from the founder's brief in chat plus three research
passes (notes are in the session scratchpad, summarized in section 1). Nothing here changes `docs/PLAN.md`
sections 1 or 2 until the founder approves it (section 8). The rules in `CLAUDE.md` and `docs/PLAN.md`
section 2 apply to every task below. `docs/BRIEF.md` is never edited.

## 0. What the founder decided (7 Dec 2026)

1. The free AI audit is the front door. Visitor runs it, sees the result, and the fix sits behind a paywall.
2. The funnel is: free audit, then the 3-day free trial (card required, as billed today), then the paid plan.
   The audit comes before the trial; the trial stays, so billing does not change. (Corrected 7 Dec 2026: an
   earlier draft of this plan read "no trial", which was a misunderstanding.)
3. The logo changes from letters to an icon, because startups use icons.
4. The paywall is the trial offer: a short signed note, then a plain timeline of what happens today, before the
   reminder and when the first charge lands (section 4.3).
5. The audit report keeps its sign-up link tagged `utm_source=ai-audit`.
6. Stripe Tax is set up before merge (reminder set; `docs/TASKS.md`).
7. The whole app and site get redesigned to feel like a funded startup: fast, calm, confident.

## 1. Research digest, and how far to trust it

Three research passes ran. The environment blocked almost every company site, so nearly everything comes from
search summaries, not first-hand reads. Treat the points below as direction, not proof, and check any figure
against its primary page before it enters `docs/claims.md`.

**Brand and logo (OBSERVED unless marked).** The documented startup marks are one or two flat shapes built to
survive a 16px favicon: Vercel (a triangle), Cursor (a cube with a pointer inside), Perplexity (an
asterisk-like mark), Anthropic (a starburst), OpenAI (a six-curve blossom), Cal.com (wordmark in a custom
face), Granola (deliberately hand-drawn). Leaders use custom or carefully chosen type: Geist (open source),
Inter Display with an accent serif, Lausanne, custom grotesques. Clichés named by trend writers (OPINION):
default Inter with nothing else, blue-to-purple gradients, sparkles and orbs, three identical icon cards, the
stock hero-cards-CTA-footer rhythm. The "most startups use abstract icons" figure is unsourced. Gap: no verified
palettes, radii or spacing for Linear, Stripe, Notion, Ramp or Mercury.

**App feel (MEASURED where stated).**

- Response limits from Nielsen Norman Group: 0.1 s feels instant, 1 s keeps flow, 10 s loses attention.
- Animation of about 200 to 300 ms with ease-out; over 500 ms drags.
- Vercel's published interface guidelines: delay a loading indicator about 150 to 300 ms and then keep it at
  least 300 to 500 ms, update optimistically with undo, animate only transform and opacity, honor
  `prefers-reduced-motion`.
- Linear's speed comes from architecture (local-first sync, optimistic updates), not decoration.
- Skeletons versus spinners: the evidence is small and conflicting. Do not claim skeletons feel faster.
- Accessibility: WCAG 2.2 AA targets at least 24 by 24 px (aim for 44 on mobile), a non-drag alternative to every
  swipe, focus never hidden by sticky bars, 16 px inputs so iOS does not zoom.
- Onboarding: define activation as an observable action (for us, editing or copying the first suggested
  reply). Vendor benchmarks (Userpilot about 37.5% activation, Amplitude 7% day-7 return as top quartile) are
  vendor data and inconsistent; do not quote them.

**Conversion (labeled by the researcher).**

- The incumbents already sell "free result, paid fix". HubSpot's AI Search Grader is free with a form for the
  full report and upsells a $50 a month monitoring product. Ahrefs' checker needs no sign-up, shows a capped
  preview, and leads to a paid tool. Paid AI-visibility trackers run from about $29 to about $90 a month.
  $69 sits mid-range. (Vendor pages, via search summaries.)
- No published visitor-to-email or email-to-paid rate was found for any named free tool. Do not plan on a
  conversion number; measure ours.
- Trial versus no trial is the weak spot. RevenueCat 2026 (mobile apps, large sample): hard-paywall trials
  convert to paid at a median 10.7% against 2.1% for freemium, with near-equal one-year retention (27% and 28%).
  A ProfitWell figure, cited second-hand, says trials beat freemium above $50 a month. One undated test on a
  $197 product found a visible 30 day guarantee lifted sales 21% but a trial still won on revenue. All of that
  is about other products and funnels. It does not show a free-result-then-paywall funnel with no trial is
  worse, but it does not show it is better either. The founder's call stands. The risk is named in section 8.
- Refund medians in that RevenueCat data: 3.5% (non-AI apps), 4.2% (AI apps). Plan for a few percent.
- Stripe's own figures (vendor): Apple Pay lifts checkout 10% to 22%, Link 7% to 14%. Turn both on.
- Law (confirm with a solicitor, section 8): UK drip pricing is banned and the CMA's final price guidance (18 Nov 2025) wants the total price shown. The FTC click-to-cancel rule was vacated on 8 July 2025 and rulemaking
  restarted, but ROSCA and many state auto-renewal laws still apply. The UK subscription regime under the DMCC
  Act (renewal reminders, a 14 day cooling-off on renewals) is reported to start in 2027; it covers consumers,
  not businesses, and how it treats sole traders is unconfirmed.

## 2. Principles (what "unicorn startup" means for us)

1. **Show the product, early.** Real UI in the hero, not stock art. A real audit result, with a real example.
2. **One idea per screen.** One heading, one primary action. The audit page asks for one site address.
3. **Fast is a feature.** Interactions answer inside 100 ms, optimistic where safe, never a fake delay.
4. **Calm density.** A near-black, near-white, one accent. Borders and spacing, not shadows and gradients.
5. **Distinct, not generic.** Custom icon, a deliberate type pair, one memorable detail. Avoid the clichés
   in section 1.
6. **Honest by construction.** No fake logos, counts, testimonials, urgency or activity. A startup feel built
   on fake proof is the worst kind of generic, and our rules ban it.

## 3. Brand

### 3.1 The icon

- Replace the letter mark (`public/brand/fyb-mark.png`, `src/components/ui/brand.tsx`) with an abstract icon.
- Draw it from what the product does, not from a trend: finding the one conversation worth joining in a
  stream of posts. Candidate ideas for the designer to explore: a single speech-bubble form with one notch or
  one highlighted segment; a stream of lines resolving into one; a pointer landing on one of several marks. Reject
  sparkles, starbursts, orbs and gradient blobs, which read as AI-generic.
- Constraints: one flat color, legible at 16 px (favicon) and 512 px, on white and on near-black, built on a
  simple grid, distinct from any named brand's mark. Deliver SVG, a mask-friendly version so it takes the text
  color as today, a favicon set, an app icon and an Open Graph image.
- Wordmark: "FeedYourBusiness" set in the chosen sans beside the icon, with the icon alone for tight spaces.
  The icon and name stay separate files so either can change.
- No third-party logos anywhere (`CLAUDE.md`).

### 3.2 Type, color, shape

- Type: one neutral sans for the product and one distinctive display face for the marketing headings
  (the site already uses a serif for headings; keep a serif or choose a grotesque, but choose on purpose and
  say why). Open-licensed faces only. Self-host, no third-party font host (the host allowlist is a hard rule).
- Color: keep the existing token system (`src/app/globals.css`: paper, panel, surface, ink, muted, rule,
  accent, highlight, positive and negative). The contrast test pins every pair at 4.5:1 text and 3:1 controls in
  both themes. Add at most one brand accent, and it must pass the same test. Light public site, dark app, as now.
- Shape: one corner radius scale, hairline borders, almost no shadows, no gradients except possibly one subtle
  surface, motion limited to transform and opacity, 150 to 250 ms, reduced-motion respected.

## 4. The funnel

### 4.1 Pages

- **Home:** one headline that names the outcome, one action (run the free audit), a real product screenshot
  rendered from a synthetic example, how it works in three steps, the price shown plainly ($69 a month, tax
  included where it applies), and a final action. No logo wall, no counts, no testimonials.
- **`/ai-audit`:** one field (site address), then the questions step, then the run. Keep the existing safeguards.
- **Report (`/ai-audit/[token]`):** the result stays free and complete as built (brands named, cited pages,
  question by question). Below it, the paywall card (4.3).
- **Sign-up:** create account, verify, then checkout. The `utm_source=ai-audit` tag stays on the report link.
  Counting it first-party and without cookies is a later task and is listed in the plan before it is built.
- **Pricing:** one plan, full price up front, the 24 hour refund, two-click cancel, FAQ on cancellation and tax.

### 4.2 What is free and what is behind the paywall

Free: the audit result as it is today. Behind the paywall: the plan to fix it, which today is the product
itself (the daily list of public conversations worth replying to, suggested replies you edit and post yourself,
rival complaints, patterns in requests). **The "fix" as a distinct, per-report deliverable does not exist yet.**
Until it is defined (section 8), the paywall sells the product, and no locked section may show invented
content. Do not render a blurred fake teaser.

### 4.3 The paywall: a short note, then the trial timeline

The funnel is audit, then trial, then plan. The paywall card is the trial offer. In the reel the founder shared,
the two best-ranked screens were a note from the team and a three-step trial timeline (today, a reminder, the
day the plan starts). We use both: the note explains why we charge, and the timeline shows exactly what happens.
That ranking is one creator's opinion on a consumer app with no data shown, so it is a design direction, not
proof. The first-party funnel events decide whether it works.

Content, in order, on one screen:

1. No repeat of the audit result: the report headline right above the card already says it ("Ledgerly was named
   in 2 of 9 answers"), so the card opens with the note.
2. The note, signed with the founder's name, short and true. It makes no claim about team size, and says
   feedback decides what is built only if that is the practice. Unsigned until the founder sets the name.
3. The trial timeline, from the billing constants: today, when you start the trial, full access and nothing
   charged; the reminder email at least 48 hours before the first charge; the day the first charge lands, with
   the price, unless you cancel. Every date and hour comes from `TRIAL_DAYS` and `REMINDER_HOURS_BEFORE_CHARGE`,
   never typed by hand, and the reminder step shows only when the reminder cron can send it in time (the trial
   is at least the reminder's hours plus one cron period and the scheduler's slack).
4. The full price, $69 a month in US dollars, tax included where it applies; a card is required to start.
5. The 24 hour full refund already in the terms, and cancel in two clicks.
6. One button: "Create an account". After sign-up, checkout opens with Apple Pay and Link on.

No countdowns, no "only today", no fake scarcity, no pre-ticked boxes, no hidden charges.

### 4.4 Capturing the lead

The audit already takes an email and sends the report as a one-off service email with no marketing and one
link. Keep it that way. A follow-up sequence needs a separate unticked consent box and a solicitor's view on the
soft opt-in (section 8). "Potential customer number" turned out to mean the founder's target, not a data
feature (section 8).

## 5. The app

- **Speed:** a command palette (open with Cmd or Ctrl+K) and keyboard triage on the Reply list (next and
  previous, copy reply, mark replied, hide, save). Shortcuts never fire inside the reply field. After an
  action, focus moves to the next row. Optimistic updates with Undo.
- **Layout:** keep the list and detail pattern. Tighter, calmer rows: source, an intent label, a one-line
  excerpt-free summary as today, time. Rivals shows the "Included" label as built. Results stays as built.
- **First run:** within two minutes a new user sees their first real conversations. Activation is "edited or
  copied a suggested reply", measured with the existing first-party events. No sample data shown as real.
- **States:** designed empty, loading (indicator only after a 150 to 300 ms wait), error and retry states.
- **Mobile:** 44 px targets, no horizontal scroll at 375 px, every swipe has a button, 16 px inputs.
- **Accessibility:** WCAG 2.2 AA, visible focus never hidden by a sticky bar, reduced motion.

## 6. Hard constraints (from `CLAUDE.md`, restated for the designer)

No fake testimonials, reviews, user counts, badges, logos or "as seen on". Platform names in text only, no
third-party logos in `public/`. Every public claim and number needs a `docs/claims.md` row and the copy gate
must pass. No em dashes in UI copy, emails or docs; US English. Full price up front, tax included where it
applies. No analytics, cookie or processor not already in the plan. No outbound host that is not in the plan,
so fonts are self-hosted. Never build anything that posts, replies, votes, follows or messages on a platform.
Rivals and Build never show author names or handles. Emails carry links and our own labels, never post
excerpts. Billing stays in Stripe test mode. The reply "fix" never targets Hacker News with a draft.

## 7. Phases and acceptance

Each phase ends with `npm run check` exiting 0, compliance-reviewer and code-reviewer with no blocking
findings, a box ticked in `docs/TASKS.md`, and one focused commit.

- **P1 Brand:** the icon in SVG (plus favicon set, app icon, Open Graph image), new `BrandMark` and
  `Wordmark`, type pair, tokens. Tests: the icon renders at 16 and 512 px in both themes; contrast test passes;
  no raster logo left in use; `seo.test.ts` and the header tests updated.
- **P2 Funnel UI:** new home, audit page, report paywall card, pricing, sign-up. Tests: every number and
  paragraph has a claims row; the paywall card shows the same price as `ADVERTISED_PRICE`; no em dash; no
  horizontal scroll at 375 px; page tests for each route.
- **P3 App feel:** command palette, keyboard triage, designed states, tighter rows. Tests: shortcut handlers
  ignore text fields; focus moves after an action; Undo restores; reduced motion removes transitions.
- **P4 Billing without a trial: dropped (7 Dec 2026).** The trial stays, so billing, D7 and the pinned hash
  do not change. The paywall card and P2 copy keep reading price, trial days, reminder hours and refund hours
  from the billing constants.
- **P5 Audit polish and icon round two (7 Dec 2026):** the audit's start, questions, running, report, failed and
  closed states designed to the same standard as the home page, and several icon concepts to choose from.

## 8. Open decisions and risks for the founder

1. **The goal.** 10 paid users by the end of December from an estimated 400 to 500 trials, which is about a 2 to
   2.5% trial-to-paid rate. That conversion assumption is modest. The bottleneck is getting that many card-required
   trials. The audit's site-wide limit is 40 a day (about 960 in 24 days) and the shared spending cap is $25 a day,
   so 400 to 500 trials would need roughly half of all possible audits to turn into a trial, which is not
   realistic. Either the audit limits go up or the trial target comes down. Where the visitors come from is not
   yet planned.
2. **Define "the fix."** The report today shows who the AI names and which pages it cites, and says nothing about
   what to do. Options: (a) the fix is the product as it is, the daily list of public conversations where your
   buyers ask and a draft reply you edit and post yourself, sold honestly without promising it changes AI answers;
   (b) build a per-report fix list from the audit (pages the AI cites that name rivals and not you, the
   communities behind them); (c) both, (a) now and (b) later. The audit currently tells the search to ignore
   Reddit, so its cited pages show no Reddit threads, which makes (b) weaker until that is decided.
3. **Measure the funnel.** Audit started, report viewed, sign-up, checkout started, trial started, paid. The
   report link's `utm_source=ai-audit` is not read anywhere yet. First-party and cookieless, and the plan must
   list it before it is built.
4. **Solicitor items:** whether your buyers count as consumers or businesses (including sole traders); who owes
   UK subscription-law duties when Stripe is merchant of record; the wording that waives the 14 day right; whether
   a free audit counts as a "negotiation for a sale" for the soft opt-in; how Managed Payments shows tax to US and
   UK buyers.
5. **Stripe Tax,** before merge: the total at checkout must read exactly $69 for a US and a UK test address.
6. **Research gaps.** First-hand reads of company sites were blocked. If you want them, allow those hosts in the
   session's network settings and the research can be re-run.
7. **Who is "we."** The note must be signed by a real person. Set the name in `PAYWALL_NOTE_SIGNATURE`.
