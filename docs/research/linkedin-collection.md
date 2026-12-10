# Collecting LinkedIn posts for Reply: research (8 Dec 2026)

Asked by the founder: how easy is it to collect LinkedIn posts for the Reply feed, given he will change
the plan's rules if that is what it takes. Facts first, then a recommendation. Web research only, no
account, no live calls. Items I could not confirm are marked **unverified**. This is not legal advice.

## Short answer

**Do not build it.** There is no route that fits the existing rules, and the routes that exist are
either closed, wrong for the job, or break LinkedIn's terms. The blocker is not the rule list. It is that
nobody sells "posts from people asking for a product like mine" for LinkedIn the way they do for Reddit.

## Route 1: LinkedIn's own API

- Reading other members' posts needs the `r_member_social` permission. LinkedIn's Marketing Developer
  Platform FAQ says it is a closed permission and that access requests are not being accepted.
- The open permission, `w_member_social`, is for posting, commenting and liking as the signed-in member.
  It cannot read the feed or search posts. (We never post for users anyway.)
- The Community Management APIs read posts for pages and members you administer, and LinkedIn's use-case
  rules forbid using their data in a social feed.
- Keyword search of member posts: **no public endpoint found.**

Verdict: not available to us at any price. The compliant route does not exist.

## Route 2: a data vendor, the way Reddit works (Bright Data)

- Bright Data has a LinkedIn Posts scraper (dataset id `gd_lyy3tktm25m4avu764` in its docs). Documented
  modes: collect by post URL, discover by profile URL, discover by company URL. I found **no discover by
  keyword for posts** (keyword discovery exists for jobs and profiles). **Unverify-able without an account:**
  check the live API reference before anyone spends money.
- Our Reply feed works by searching a topic across a platform and keeping posts that ask for something.
  Profile or company discovery cannot do that. It needs a list of named people or companies to watch,
  which turns a topic feed into surveillance of individuals' feeds.
- Price: Bright Data's pay-as-you-go scraper API is quoted at about $1.50 per 1,000 records (the plan
  already uses that for Reddit); its pre-collected LinkedIn Posts dataset starts at about $2.50 per 1,000
  with a $250 minimum order. A dataset snapshot is not a daily feed for one user's topic.
- Records reportedly carry about 37 fields, including the author's name, headline and follower counts.
  We would receive and discard them (plan 2.3.1, 2.3.2), but receiving them is still processing.
- Reliability: LinkedIn blocks aggressively. It says it detects fake accounts within hours. A vendor that
  stays logged out gets less data and breaks more.

Verdict: the Reddit pattern (contracted vendor, REST, pinned dataset id, minimal storage) is buildable in
form, but the one input we need, keyword discovery, is not documented. Without it the feed cannot work.

## Route 3: no vendor, our own scraper or browser

Banned by CLAUDE.md (no logging in, no browser on a third-party site, no scraping SDKs) and the worst
legal position of the three. Not considered further.

## Legal picture

- **LinkedIn's User Agreement bans scraping and automated access.** Terms are the main weapon, not
  hacking law.
- **hiQ v LinkedIn** (2017 to 2022): hiQ won early rounds on the US computer-misuse law for public
  profiles, then lost. In Nov 2022 the court held hiQ breached the User Agreement; in Dec 2022 a
  consent judgment ordered $500,000, a permanent injunction, and deletion of the scraped data and code.
  Lesson: "it was public" did not save the contract claim.
- **Proxycurl** (sued Jan 2025): shut down, permanent injunction and data deletion by July 2025.
- **ProAPIs** (sued Oct 2025, N.D. Cal.): alleged millions of fake accounts, customers paying up to
  $15,000 a month. LinkedIn asked for destruction of data and notice to customers. Customers are named in
  the relief sought, which matters for a company that buys the data. Status after that: unknown to me.
- **Meta v Bright Data** (Jan 2024): the court sided with Bright Data on logged-out scraping of public
  Facebook and Instagram, because no login meant no accepted terms. That is a narrow district court ruling
  about Meta, not LinkedIn. I found **no ruling or suit between LinkedIn and Bright Data** (unverified,
  absence of results is not proof).
- Plan section 1 already says a vendor does not transfer legal risk. LinkedIn is more litigious than
  Reddit's record shows, and unlike Reddit it has a corporate owner with a long enforcement history.

## UK GDPR

- LinkedIn posts are tied to a real name, employer and job. A keyed hash of the author id (D5) does not
  make a post anonymous when the text names a company or role, so the "excerpt plus hash" model protects
  less here than on Reddit.
- Needs: Article 14 notice coverage, a Legitimate Interests Assessment that survives "these people
  expected a professional network, not a sales feed", a DPIA, and a DPA with the vendor naming LinkedIn.
- There is no equivalent of the sensitive subreddit list. Professional posts about health, politics and
  religion are common, and the drop rule (2.3.7) would have to run on text alone.
- Whether LinkedIn's terms bar the vendor is separate from whether UK GDPR allows us. Both have to be
  fine. I would want the solicitor to look before any live use.

## Is it even a good idea?

No, for this product, on the merits.

- Reply works because people on Reddit, Hacker News and Bluesky ask "what should I use?". LinkedIn is
  mostly people broadcasting. The buyer-asks-for-a-recommendation posts that remain are rare and rarely
  public to a logged-out viewer.
- Replying as the founder of a small product under a named professional profile, to a stranger's post, is
  a worse social setting than a pseudonymous forum. Users risk their own reputation.
- LinkedIn also limits what logged-out visitors see, which cuts the data further.

## What would fit instead

1. **Keep the search links** (already built): the user opens LinkedIn and searches. Zero legal exposure.
   Improve them: link to LinkedIn's content search with the product's keywords and "past 24 hours".
2. **Spend the effort on sources that work**: X is already built, and more Bluesky and Hacker News
   coverage costs nothing.
3. **Only if the founder insists**: a user-owned watch list of company pages or profiles (discover by
   URL) through Bright Data. About $1.50 per 1,000 records, two to three days of work (provider module,
   pinned dataset id, tests, DPIA, privacy notice, plan edits to 2.1.5 and 2.1.9 with the hash in
   `tests/docs/prd.test.ts`). I do not recommend it: it is the least defensible shape of this feature.

## What needs the founder

A decision, not a build: confirm LinkedIn stays search-links only. Nothing was built, and `docs/PLAN.md`
and `tests/docs/prd.test.ts` are untouched.

## Sources

- LinkedIn Marketing FAQ and Posts API (learn.microsoft.com/en-us/linkedin/marketing)
- Bright Data LinkedIn scraper docs and dataset page (docs.brightdata.com, brightdata.com/products/datasets/linkedin/posts)
- Proskauer and ZwillGen write-ups of the hiQ settlement (Dec 2022)
- LinkedIn newsroom on Proxycurl (July 2025) and ProAPIs (Oct 2025); Bloomberg Law coverage
- TechCrunch and JD Supra on Meta v Bright Data (Jan 2024)
