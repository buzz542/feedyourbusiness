# The automated replies option (saved 13 Dec 2026)

The founder, 13 Dec 2026: another product in this space shows about $4,400 of revenue in 30 days on a
revenue-tracking site, and sells "reply first on Reddit, a plan to rank on Google and ChatGPT, and
warmed-up Reddit accounts, on guarded autopilot". "Save the plan of automated replies. If I really
can't get this to work maybe we switch."

This file saves the option and the rules for it, so the decision can be made later with the facts
in one place. Nothing here is approved or built. The figures come from a screenshot of a third-party
page about a competitor, so treat them as a sign that people pay for this, not as a number we can
plan on.

## What the competitor sells, in three parts

| Part                                 | What it is                                                   | Can we do it?                                                                                     |
| ------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Spot new threads so you reply first  | A daily list of posts worth replying to                      | Already built: the Reply tab.                                                                     |
| A plan to rank on Google and ChatGPT | Which threads and sites get cited, and what to do about it   | Mostly built: Get found, the ranked fix list and Copy prompt. One gap, see "The plan part" below. |
| Warmed-up accounts and autopilot     | Accounts that post replies for you, with or without approval | Not as described. See "What we will not build".                                                   |

## The plan part (where we can improve)

Get found already shows which brands the answers named, which sites they cited, and a ranked fix
list. The one thing a competitor shows that we do not is the specific cited threads: not just
"reddit.com", but the thread itself, so the user can go and answer it.

- Today the audit keeps cited domains only, on purpose (src/server/audit/get-found.ts: "never a link
  to a cited page"). Showing the thread links means storing third-party URLs in the audit report.
- That is a stored-fields change, so it needs the founder's decision (CLAUDE.md, "Ask before you").
  The link is only shown, never fetched, and the user opens it in their own browser.
- If approved: keep the cited URL per question, show it as "Answers cite this thread", and keep it
  to the same retention as the report.

## What we will not build

These are lines the plan already draws (docs/PLAN.md section 2, D1 and D8) and the reasons are not
only ours:

- **Warming up accounts.** Making accounts look like ordinary members before they promote something
  is deceptive by design. Reddit bans it, and bans the accounts and the domains involved. One ban
  can end the product's main channel, and the customer's own accounts go with it.
- **Posting for the user with no approval, on any platform.** Our rule is that we never post, reply,
  vote or message for anyone (D8). Replies are drafts the user changes and posts themselves.
- **Logging in to a platform with a user's account, or running a browser against it.** This is the
  Route C rule (D1), and it is also how the account bans happen.
- **Reddit posting at all.** There is no official, permitted path for a third party to post to
  Reddit on a customer's behalf that fits our rules.

## What would be allowed, if the founder wants to go further

A ladder, from least to most change. Each rung needs the founder's approval first.

1. **One-click open and copy** (built). The user opens the thread, pastes the reply and posts it.
2. **Approve and post on X and Bluesky through their official APIs, on the user's own account.**
   The user approves each reply, one at a time, and the product posts it as them. No batches, no
   schedule, no unattended posting. Needs: the user's own OAuth connection, a change to D8 and the
   hard rules, a new processor entry and the privacy notice. Not Reddit, and not Hacker News (its
   guidelines ban machine-written comments).
3. **A reply queue with reminders** (for example "reply to these 5 today"), still posted by hand.
   No rule change.

Rung 2 is the most we should consider. Anything past it is the account-warming product above.

## When to decide

Switching is a business call, not a technical one, so decide it on results, not on a feeling:

- **Check first:** whether the problem is the product or the distribution. Today the site may not be
  in Google yet, the first Product Hunt launch got 2 points, and no one outside has used it. That is
  a distribution problem, and a different product would have it too.
- **A fair test:** a set number of weeks with Search Console and Bing set up, guides published, real
  mentions earned, and a fixed target for paid trials. Write the target down before the test.
- **If the test fails:** rung 2 above is the only part of "automated replies" that fits our rules,
  and it is a small step, not a switch. A full switch to the competitor's model would mean a
  different company with different risk (platform bans, customer accounts lost), and should be
  decided with that in view.
