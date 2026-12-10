# Pricing tiers: Starter $29, Founder $69, Growth $149, Agency $349 (10 Dec 2026)

The founder's brief, 10 Dec 2026: "$29 is the search customers, then $69 is the current product, then $149
we will need to add some things, and $349 for now." This file checks what the market charges, what each
tier would have to contain to be worth its price, what it costs us to serve, and what is built.

**How this was researched.** The vendors' own pricing pages (peec.ai, gojiberry.ai, otterly.ai,
octolens.com, syften.com, tryprofound.com) could not be reached from the build session: the network
refused every one of those hosts. The figures below come from third-party roundups and reviews found by
web search on 10 Dec 2026 (listed under Sources). They disagree in places, which is noted. **Check each
vendor's own page before quoting any of these numbers anywhere public.** We never name a competitor on
the site (`.claude/rules/copy.md`), so none of this goes on a public page anyway.

## 1. What the market charges

### AI visibility trackers (our "Get found" half)

| Vendor   | Plan       | Price a month   | What the price buys                                                                                   |
| -------- | ---------- | --------------- | ----------------------------------------------------------------------------------------------------- |
| Peec AI  | Starter    | $95             | 50 tracked prompts, 3 AI models of your choice, 1 country, 1 project, unlimited seats                 |
| Peec AI  | Pro        | $245            | 150 prompts, 3 models, 3 countries, 2 projects                                                        |
| Peec AI  | Advanced   | $495            | 350 prompts, 3 models, 3 countries, 5 projects                                                        |
| Peec AI  | add-on     | $35 to $165     | each extra AI model, by plan                                                                          |
| Peec AI  | Enterprise | custom          | more models (sources say 13 or 26), API                                                               |
| Otterly  | Lite       | $29             | 15 tracked prompts; Claude, Gemini and Google AI Mode are paid add-ons                                |
| Otterly  | Standard   | $189            | 100 prompts                                                                                           |
| Otterly  | Premium    | $489            | 400 prompts                                                                                           |
| Profound | (unclear)  | $99 to custom   | sources disagree: some list a $99 Starter (50 prompts), others say only a trial and Enterprise remain |
| Profound | agency     | $399 (reported) | one client workspace, 100 prompts                                                                     |

Peec's prices changed in September 2026 per two sources; older articles quote euro prices.

### Lead and conversation finders (our "Find clients" half)

| Vendor    | Plan     | Price a month      | What the price buys                                                                             |
| --------- | -------- | ------------------ | ----------------------------------------------------------------------------------------------- |
| Gojiberry | Pro      | $99                | LinkedIn intent signals (30+ kinds), 2 AI agents, up to about 1,800 prospects contacted a month |
| Gojiberry | add-on   | $59                | one more agent (one more ideal customer profile and one more LinkedIn sender)                   |
| Octolens  | Pro      | $199 ($159 yearly) | 10 keywords, 15,000 mentions                                                                    |
| Octolens  | Scale    | $599 ($499 yearly) | 40 keywords                                                                                     |
| Syften    | Entry    | $29.95             | keyword monitoring; X +$40 and YouTube +$20 on higher plans                                     |
| Syften    | Standard | $49.95             |                                                                                                 |
| Syften    | PRO      | $119.95            |                                                                                                 |
| F5Bot     | free     | $0                 | 5 keywords, Reddit, Hacker News, Lobsters                                                       |
| F5Bot     | Gold     | $49.99             | 200 keywords, AI filtering                                                                      |
| F5Bot     | Platinum | $214.99            | adds API access                                                                                 |

Gojiberry's model (LinkedIn signals and automated outreach) is one we will never copy: we never collect
LinkedIn and never post or message for anyone (PLAN 2.1.5, 2.2.1). It is here for price, not features.

### What the market says about the four prices

- **$29 is a real price point** for a single-job tool: Otterly Lite, Syften Entry and F5Bot's lower tiers
  sit there. A Reply feed with suggested replies is worth $29 on its own.
- **$69 is cheap for what we bundle.** Peec's cheapest plan is $95 for tracking alone, with no lead feed.
  Our Founder plan tracks one engine and 10 to 15 questions, so it is not a like-for-like match, but the
  bundle is defensible.
- **$149 needs volume or breadth.** In both categories the jump to about $150 to $250 buys more tracked
  prompts (100 to 150), more AI models, more projects or more keywords. Nothing in our product today scales
  along any of those lines.
- **$349 is an agency price.** Around $350 to $500 the market sells several projects or client
  workspaces, more prompts (350 to 400), and in some cases white-label or agency seats.

## 2. What each tier would contain

Legend: **built** works today; **buildable** fits the plan as written; **needs the founder** touches a
decision in PLAN section 1 or 2 (a processor, a data source, D9's one product per account, D6's daily
crons), so it cannot be built without his yes.

### Free audit (built)

Site in, one run of 10 to 15 buyer questions through Claude with web search, the brands named, a visibility
score, the site checks, one fix shown in full. No account.

### Starter, $29: Find clients (built)

- Reply feed: Hacker News, Bluesky and Reddit (and X when switched on), relevance-scored, daily. **Built.**
- Suggested replies on Reddit, X and Bluesky cards (D8 caps). **Built.**
- Rivals and Results, which live inside Find clients today. **Built.** (The brief says "Reply feed,
  suggested replies". I kept Rivals and Results in Starter because they are part of the Find clients tab
  and cost almost nothing extra to serve. Say if you want them in Founder only.)
- Not included: the Get found tab, the claimed audit and its weekly re-run.

### Founder, $69: everything today (built)

- Everything in Starter.
- Get found: the claimed audit, its insights (trend, sources, position, rival gaps, per-question history),
  the own-site checks, and the weekly re-run once `AUDIT_RECHECK_ENABLED` is on. **Built.**

### Growth, $149: what would justify it

| Feature                                                     | Status                                                                            |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 50 tracked buyer questions instead of 15                    | buildable: `MAX_QUESTIONS` and the report shape check (a migration) cap it at 15  |
| Re-check twice a week or daily, not weekly                  | buildable on the daily cron; costs scale linearly (section 3)                     |
| Up to 10 tracked competitors with their own trend           | buildable from the runs we store (brand counts per run)                           |
| CSV export of runs and of the Reply feed (links, no text)   | buildable; the export rules in PLAN 2.3.14 apply                                  |
| Email alert when you drop out of an answer or a rival joins | buildable on Resend, which we already use                                         |
| 3 products or sites                                         | **needs the founder**: D9 says one product per account                            |
| More AI assistants (ChatGPT, Perplexity, Gemini)            | **needs the founder**: each is a new processor and outbound host (PLAN 12.4, D11) |
| A bigger Reddit budget per day                              | buildable (a budget setting), costs about $5 a month more per doubling            |

My honest view: the first five lines are features people pay for, but on their own they are a thin reason
to pay twice the Founder price. The thing that moves people to $149 in this market is **more AI
assistants** and **more projects**. Both need your decision. Without at least one of them, Growth reads as
"Founder with bigger numbers", and I would not sell it yet.

### Agency, $349: what would justify it

| Feature                                                            | Status                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------- |
| 10 client workspaces, each its own product, audit and Reply feed   | **needs the founder**: D9, plus a new data model (workspaces) |
| White-label PDF report per client (your logo, no FeedYourBusiness) | buildable once workspaces exist; PDF generation is new work   |
| 3 seats                                                            | buildable but new: accounts are single-user today             |
| Everything in Growth                                               | see above                                                     |

Agency is the biggest build of the four: workspaces touch nearly every table and every RLS policy. It is
weeks of work, not days. Do not sell it before that work exists.

## 3. Cost to serve per tier (a month, per customer)

From `src/server/llm/prices.ts` (Haiku 5.5 $0.10 per million input tokens, $0.50 output; web search $0.01
each), `src/server/audit/claude-engine.ts` (at most 2 searches and 900 output tokens a question) and PLAN
section 18 (the Reply feed). Estimates, not invoices.

- One audit run of 15 questions: at most 30 searches ($0.30) plus about $0.03 of tokens, about **$0.33**.
- Weekly re-run of 15 questions through Message Batches (tokens at half, searches not): about $0.32 a run,
  4.3 runs a month, about **$1.40**.
- Reply feed at default budgets (Reddit through the data vendor, classification, suggested replies): about
  **$7.90** (PLAN 18; suggested replies are capped at $1.50 a month, `REPLY_DRAFTS_MONTHLY_USD`).
- Merchant of record: Stripe Managed Payments takes a percentage on top of card fees. I could not confirm
  the current rate from this session; the table assumes **8 percent all in** as a placeholder. Check it in
  your Stripe dashboard and I will redo the margins.

| Tier    | Price | Variable cost                                    | MoR (8%) | Margin a month | Margin % |
| ------- | ----- | ------------------------------------------------ | -------- | -------------- | -------- |
| Starter | $29   | about $7.90 (Reply feed)                         | $2.32    | about $18.78   | 65%      |
| Founder | $69   | about $9.30 (feed plus weekly re-run)            | $5.52    | about $54.18   | 79%      |
| Growth  | $149  | about $25 (feed x1.5, 50 questions twice a week) | $11.92   | about $112     | 75%      |
| Agency  | $349  | about $95 (10 clients at Founder cost)           | $27.92   | about $226     | 65%      |

The Growth and Agency rows assume the features in section 2 exist; with more AI assistants added, add
roughly $1 to $3 a month per assistant per 50 questions weekly, depending on that vendor's API prices.

Fixed costs (Vercel Pro, Supabase Pro, Resend, about $65 to $85 a month) are covered by two Founder
customers.

## 4. Push-back

1. **Starter will eat into Founder.** Most people come for leads. Starter gives them the whole Find
   clients tab for $29, and Founder asks $40 more for one-engine AI tracking. Expect most sign-ups to pick
   Starter. That may still be right (a cheaper door in), but watch the Starter to Founder mix in the first
   month, and be ready to move Rivals and Results to Founder.
2. **Do not sell Growth or Agency yet.** Nothing behind them is built, and the features that would justify
   the price need your decisions on D9 (more than one product) and new processors (more AI assistants).
   The pricing page shows both as "Coming soon" with a way to say you are interested. In code, a tier is
   sold only when its features are marked built and its Stripe price exists, so this cannot slip by
   accident (`src/server/billing/tiers.ts`, tested).
3. **"Founder" as a plan name** reads like a plan for the company's founder. It is fine for an audience of
   founders, but "Pro" would be clearer. Your call; it is one constant.
4. **Four tiers on day one is a lot** for a product with no paying customers yet. Two live tiers and two
   "coming soon" is a reasonable middle.

## 5. Recommendation

- Sell **Starter $29** and **Founder $69** now. Both are built.
- Show **Growth $149** and **Agency $349** as "Coming soon", collect interest (a mailto to the support
  address, no new data stored), and decide with the interest you see.
- Decide on two things before building Growth: (a) more AI assistants (which vendors, DPAs, hosts) and
  (b) whether an account may hold more than one product (D9).

## Sources

Third-party pages found by web search on 10 Dec 2026. The vendors' own pages could not be loaded from
the build session.

- Peec AI: theseoagent.ai/blog/peec-ai-pricing, circlify.ai/blog/peec-ai-pricing,
  xtrusio.com/blog/peec-ai-pricing-plans-prompt-limits, tools8020.com/tools/peec-ai/pricing,
  ogtool.com/blog/peec-ai-pricing, mavek.ai/blog/peec-ai-review
- Gojiberry: heyreach.io/blog/gojiberry-ai-review, tomba.io/blog/gojiberry-ai-pricing-reviews-pros-and-cons,
  salesforge.ai/blog/gojiberry-ai-review, runwhatworks.com/blog/gojiberry-ai-review
- Otterly and Profound: aeolabs.ai/blog/otterly-ai-pricing, rankscope.ai/blog/ai-visibility-tool-pricing,
  canlah.ai/blog/ai-visibility-tool-pricing-2026, industrycontents.com/ai-visibility-tool-pricing
- Octolens, Syften, F5Bot: communitymentions.com/octolens-pricing, octosift.com/alternatives,
  okara.ai/blog/f5bot-alternatives, xenti.app/blog/reddit-monitoring-tool-pricing-compared
- Our own costs: `src/server/llm/prices.ts`, `src/server/audit/claude-engine.ts`, `docs/PLAN.md` section 18
