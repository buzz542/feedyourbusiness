# Data protection impact assessment

Draft, 5 Nov 2026. Covers collecting public posts, including through a vendor (Bright Data for
Reddit), and the site reader.

## Processing

- **What.** Public posts from Hacker News (official API), Bluesky (official API, a dedicated
  account) and Reddit (Bright Data's Web Scraper API, Reddit posts dataset, logged-out public pages).
  X (official API) is out of Launch 1 (the founder, 8 Nov 2026): its code stays switched off and
  every deployment holds it off; this assessment is updated before it is added. Stored: link, community, posted time, excerpt (at most 280
  characters), labels, keyed hash of the author id.
- **Invisible processing.** Posters are not told directly. Mitigation: the Article 14 notice in
  every footer, the sources page, and the removal form. **Question:** is that enough for Article
  14(5)(b)?
- **Scale.** Small: per customer, up to about 30 stored posts a day.

## Risks and mitigations

| Risk                                                                  | Likelihood | Severity | Mitigation                                                                                                                                                               |
| --------------------------------------------------------------------- | ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reddit objects to vendor collection                                   | Medium     | High     | Kill switch per source, 7-day retention, excerpts only with links back, licensed access requested (F9), provider port to swap in a licensed feed                         |
| A sensitive trait revealed by a community name next to an author hash | Medium     | High     | Sensitive-community list and patterns drop those posts before labeling and storage (`src/sources/sensitive-communities.ts`, reviewed by the founder); no username stored |
| A deleted post stays visible                                          | Medium     | Low      | Hacker News and Bluesky deletion sync daily; X lookups; Reddit re-checked once at about 72 hours; the rest bounded by 7-day retention                                    |
| Reddit deletion gap                                                   | Known      | Low      | A post deleted after the 72-hour re-check stays until day 7. Turning the re-check off needs this DPIA and the privacy notice updated first                               |
| Bluesky links carry the author's DID                                  | Known      | Low      | The DID is a public id that resolves to the handle; the privacy notice says so                                                                                           |
| A person's handle tracked as a rival or a search term                 | Low        | Medium   | The database refuses handles, emails, URLs and profile links in competitor names, aliases and search terms                                                               |
| Vendor keeps snapshots                                                | Unknown    | Medium   | Reddit stays off until Bright Data's snapshot retention is known and stated in the privacy notice (enforced in code)                                                     |
| Breach of the database                                                | Low        | Medium   | RLS on every table, no API access for anonymous users, secrets server-side only, minimal fields; breach plan                                                             |

## Special category data

People sometimes mention health or similar details in their own public posts. **Question:** can we
rely on Article 9(2)(e) (made manifestly public by the data subject) for what remains after the
sensitive-community filter, given that we never infer or tag such traits?

## Site reader

Reads up to 6 pages of the customer's own site, never another site, platform, store, review or
profile page, honoring robots.txt for all but the pasted page (and the home page when the pasted
page is about people). The text goes to Anthropic to draft the product profile; nothing fetched is
stored. Risk: names of people on the customer's site. Mitigation: people pages are never read, and
the draft prompt and filters refuse names of people.

## Free AI audit

Added 8 Dec 2026 at the founder's request, for the solicitor to review.

- **What.** A visitor gives a site address and an email. Anthropic's model writes 10 to 15 buyer questions and answers them with web search; the report stores the brands named and the sites cited, never the answer text. The report link is a long random token. Unclaimed audits are deleted after 30 days. A customer can claim an audit into their account, after which the visitor's email and connection hash are cleared, cited page links are cut to site names, and it is kept until the customer deletes it or their account.
- **Risks and mitigations.**
  - Anyone holding the report link can read it, and can claim it first (for example a forwarded link). Mitigation: the link is a 64-character random token, the report holds no personal data beyond what the visitor typed, the privacy notice says so, and only the owner can delete a claimed audit.
  - The email typed may not be the visitor's. Mitigation: the report email goes only to that address, and it is cleared at claim.
  - Indefinite retention of a claimed audit. Mitigation: it holds no answer text, no visitor data and no page links, is capped at 20 per account, and is deleted with the account.
- **Weekly check history (added 8 Dec 2026, docs/TASKS.md G5).** For a paying customer whose audit is in their account, the audit's questions may be asked again when the subscription starts and each week (off until `AUDIT_RECHECK_ENABLED` is on), through Anthropic's batch service, the same processor. Each run keeps its date, how many questions were answered and, per brand name, how many answers named it, for 52 weeks. Brand names are the product's and its rivals' (businesses), never a person; the table's check constraint refuses any other key, so no answer text, link or page can be stored. Risk: a brand name that is a person's name. Mitigation: the questions are the customer's own approved buyer questions, the names come from the report's existing brand list, and the history is deleted with the audit and the account. A failed run never deletes history.
- **Question:** is legitimate interests the right basis for the visitor audit, or should the form ask for consent to the email?

## Sign-off

To be signed by the founder before any collect source is switched on in production.
