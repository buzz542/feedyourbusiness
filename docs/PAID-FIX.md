# The paid fix: what the market pays for and what we should build

Status: recommendation for the founder, 7 Dec 2026. Approved in principle 8 Dec 2026: linking and per-question
sites; the retention details below are proposed (docs/PLAN.md 6.9). The founder approved the claimed audit's
retention later on 8 Dec 2026 (kept until deleted, at most 20 an account, email and IP hash cleared); cited
domains only was recommended and applied after the founder's "Okay make those changes" reply, and the founder
confirms it when reviewing the SQL (docs/PLAN.md 6.9). Nothing else here is approved. It follows three research
passes (free audits, paying demand, what moves AI answers). The sandbox blocked nearly every vendor site, so
the evidence is search summaries, labeled below. No figure here may go into public copy or `docs/claims.md`
until someone opens its primary page. "Rank Hog" could not be found under any spelling; send the URL if you
want it studied.

## 1. What the evidence says

**Where people pay (self-reported unless marked).**

- Peec AI: ARR over $4M in Nov 2025 (TechCrunch, self-reported), $10M in May 2026 (TechCrunch saw dashboard
  data), a company release claiming $20M and 4,000+ customers in Nov 2026 (secondary). Roughly half its customers
  are agencies (a Sacra estimate).
- Big money and big buyers: Profound raised $180M at $1.8B (Sept 2026); HubSpot bought xFunnel and sells AEO at
  about $50 a month; Sitecore bought Scrunch (a reported $225M); Adobe closed its Semrush deal and Semrush sells
  an AI visibility add-on at $99 a month.
- Entry prices cluster at $29 to $100 a month: Otterly about $29 for 15 prompts, HubSpot about $50, LLMrefs about
  $79, Peec about $95 for 50 prompts, Semrush $99, Trakkr $100. Aggregator pages, with conflicts.
- What is paid for is almost always recurring monitoring: tracked prompts, competitor share, citations. No one-off
  paid fix report turned up.
- The common complaints: monitoring with no fix, answers that vary run to run, thin sampling, prompts that must
  be known in advance.
- Indie-scale revenue evidence is thin and self-reported. No evidence shows solo founders paying $69 a month.

**What moves AI answers (mostly vendor or correlational).**

- No universal top source. Wikipedia, Reddit, review sites and "best X" lists lead in different studies, and
  shares swing by engine and month.
- "Best X" prompts lean on third-party pages: updated roundups were the most-cited page type in one large Ahrefs
  study (Dec 2025). A brand's own site is cited far more for branded questions than for "best" ones.
- Own-site tricks (schema, llms.txt) show no measured effect. Branded web mentions correlate with visibility
  (Ahrefs, 75K brands), which is correlation, not cause.
- Answers vary so much that a ranking claim misleads (SparkToro and Gumshoe, Jan 2026). The same brands do recur.
  Honest framing is "named in X of N runs, on this date".
- Hacker News: no study. Do not claim it is cited.
- Reddit is removing brand-planted posts. UK law (DMCC Act, in force 6 Apr 2025) bans fake and concealed
  incentivised reviews. Our rule already requires saying you built it.

## 2. Reading the gap

Monitoring is being bundled into suites and commoditized. The unmet complaint is "monitoring without a fix". A
product at $69 can differ by pairing the check with an action list and with what we already do well: finding the
public conversations where buyers ask, and drafting a reply the user edits and posts. This is an inference from
the complaints, not measured demand. The 3-day trial and the funnel numbers will test it.

## 3. Recommendation: the weekly AI check (v1)

For a paying user, from their own audit:

1. **The check repeats weekly.** The user's approved questions rerun each week, each asked several times, and the
   page shows "named in X of N runs" with the date and a simple trend. Every figure carries its run count and date.
   It never says "ranking".
2. **An action list for each question where they were not named.** The pages the AI cited in those answers,
   grouped by plain type (a "best of" roundup, a review site, a community or forum, a company site), by fixed
   domain rules and never by a model reading the page. We still never open cited pages ourselves.
3. **A human-acts checklist beside it.** Reply in a real thread, disclosed (our existing "Say you built it");
   ask real customers for honest reviews and never reward or filter them (CMA guidance, to confirm); pitch the
   roundup's editor; fix a thin page on your own site. Software prepares, the user does. Hacker News stays
   "Write this one yourself".
4. **The bridge to the feed.** Conversations from the Reply feed that match the same topics sit next to the list.
5. **Honest copy.** Nothing promises that any action changes what AI says. The evidence for cause does not exist.

Cost: an audit run is about $0.34. Three runs a week for a month is on the order of $4 a user, inside the founder's
$15 to $18 variable-cost estimate, but it shares the $25 a day LLM cap, so the cap must be raised or the checks
spread across the day.

## 4. What needs the founder's yes before it is built

`CLAUDE.md` asks first for changes to stored fields and retention, so none of this starts without approval.

- Link an audit to a user account when they sign up (a new stored field; 30 day deletion for anonymous audits
  stays).
- Store per question the cited domains and their page type, not only counts (today the report holds brands per
  question and a global list of sources, so "pages cited where you were not named" cannot be computed).
- A weekly runs table and a weekly job (the plan keeps cron daily-only until Vercel Pro is confirmed).
- Plan and privacy notice edits, and a new migration with its tests (the existing four production migrations are
  already waiting on your yes).
- No new processor or outbound host is needed: it reuses Claude with web search.

## 5. Phases and acceptance

- **F1 Claim the audit:** the paywall's "Create an account" carries the audit to the account. Test: an audit is
  attached once, to one user, and deleted with them.
- **F2 Weekly check:** the job, run count and trend. Tests: spend caps hold, a failed run does not erase history,
  suppression and retention respected.
- **F3 Action list and checklist:** deterministic page types, honest copy with claims rows, no outcome promises.
- **F4 Bridge to the feed.**

Each ends with `npm run check`, both reviewers, a ticked `docs/TASKS.md` box and one commit.

## 6. What would change this recommendation

- If trial-to-paid stays low after a few dozen trials, the fix is not the missing piece and we revisit.
- If users ask for competitor tracking before an action list, monitoring comes first.
- If the Rank Hog product or any other source shows a different paid shape, we change course.
