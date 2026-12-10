# Peec AI against what FeedYourBusiness has (8 Dec 2026)

Public pages and docs only (peec.ai, docs.peec.ai, review sites). No account. Prices on review sites
disagree, so treat them as rough.

## What Peec does

An AI-visibility tracker. You enter tracked prompts, it asks several AI engines on a schedule, and shows:

- **Visibility**: share of answers that mention your brand.
- **Position**: average rank of your brand among the brands named.
- **Sentiment**: how the answers describe you.
- **Share of voice**: your mentions against competitors'.
- **Sources**: every URL an answer retrieved (sources) and used (citations), by domain and by URL,
  with a page type (article, listicle, comparison, how-to, product page) and a trend.
- **Gap analysis**: sources that mention your competitors but not you, scored by how many competitors
  they mention times how often AI uses them. Higher means a better target.
- Prompt tags, country and language splits, up to 26 models on enterprise, an API.
- Price: roughly $95 a month for 50 prompts, about $245 for 150 to 350, higher tiers above.
- Peec does not write content and does not see AI crawler traffic.

## What we already have

Free audit, then in the account (Get found tab): the claimed audit's 10 to 15 questions rerun weekly
through Haiku Message Batches; per-question brands, cited domains with a page type (fixed rules, no
model), a bar chart of the latest run, a fixed action list per gap, a link from each gap to the Reply
feed, and own-site SEO checks. History is kept 52 weeks: when, questions answered, questions naming you,
and a count per brand. One engine (Claude with web search), one location.

## Gaps worth closing (all fit the plan)

| Peec feature                  | Our gap                                                                                              | Cost                         | Built now                        |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------- | -------------------------------- |
| Visibility over time          | Runs are stored but only the latest is drawn                                                         | no model call, no migration  | Yes: G6                          |
| Share of voice over time      | Same data, never shown                                                                               | none                         | Yes: G6                          |
| Source and citation breakdown | Domains shown per question, never as one ranking with page type and "cited where you were not named" | none                         | Yes: G7                          |
| Position                      | The order brands are named in is kept per question but never shown                                   | none for the latest run      | Yes: G8                          |
| Competitor gap                | Questions where a rival is named and you are not, with who, linked to Reply                          | none                         | Yes: G9                          |
| Per-question history          | Runs store counts only, so one question's trend needs a stored per-question result                   | new migration, bounded shape | No: G10, needs the founder's yes |

## Not worth copying

- **Dozens of engines and countries**: each is another full set of web-search answers. Cost multiplies
  and our users have 10 to 15 questions, not hundreds. One engine, honestly labeled, is the right size.
- **Prompt volume and "demand" estimates**: Peec-style numbers are modeled guesses. We would be
  inventing a number, and claims.md forbids that.
- **Sentiment scores**: a model grading its own tone about a brand is noisy, and a single run varies. A
  number would look more certain than it is.
- **A composite visibility score or ranking**: our copy says answers vary and this is not a ranking.
  Keep counts.
- **Hundreds of prompts, tags and projects, enterprise API, Looker export**: agencies' needs. We have
  one product per account (D9).
- **Per-URL tracking**: needs storing cited paths. P4 (8 Dec 2026) keeps domains only for claimed audits.

## Cost

All built items read data already stored and need no model call. Weekly reruns stay on Haiku Batches at
half token price, under `AUDIT_RECHECK_DAILY_SHARE`. Nothing here changes spend.

## Claims

New public sentences are in `docs/claims.md` as `get-found-trend`, `get-found-sources`,
`get-found-position` and `get-found-rivals`.
