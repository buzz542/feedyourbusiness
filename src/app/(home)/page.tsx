import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/ui/brand";
import { isLaunchOpen } from "@/lib/launch";
import { isEnabled, isLaunchSource, sources, xCollecting } from "@/sources/registry";
import { listInWords } from "@/app/(marketing)/_components/source-list";
import { SITE_NAME_SCHEMA, SOFTWARE_APPLICATION } from "@/lib/seo";
import { auditLinkOpen } from "@/server/audit/wiring";
import { ADVERTISED_PRICE, TRIAL_DAYS } from "@/server/billing/constants";
import { PRICE } from "@/app/(marketing)/_components/price";
import { CtaLink, ExampleViewed } from "@/app/(marketing)/_components/tracked";
import { runDraftAction, startAuditAction } from "@/app/(marketing)/ai-audit/actions";
import { StartForm } from "@/app/(marketing)/ai-audit/start-form";
import { auditEmailOptional } from "@/server/audit/config";
import { dollars, isSellable, priceIdsFromEnv, TIERS } from "@/server/billing/tiers";

const DESCRIPTION =
  "FeedYourBusiness finds public conversations about the problem your product solves. See why each one matches, then reply in your own words.";

const META_DESCRIPTION =
  "FeedYourBusiness shows which brands AI assistants name when your buyers ask, helps you fix the basics that make your site easier for search engines to read, and finds public conversations about the problem your product solves.";

/**
 * The hero runs the free audit's server actions (12 Dec 2026), which use this page's limit:
 * reading the site and asking the questions each take up to a minute, as on /ai-audit.
 */
export const maxDuration = 60;

export const metadata: Metadata = {
  title: { absolute: "FeedYourBusiness: get found, and find people asking for what you built" },
  description: META_DESCRIPTION,
  alternates: { canonical: "/" },
};

/**
 * The hero says both halves of the product once the free audit is open (the founder, 10 Dec 2026: "get found and find them", a short punch line):
 * the audit and the search basics help people find you, the Reply feed helps you find customers.
 * While the audit is closed the hero stays about the Reply feed alone. Neither promises a result.
 */
const HERO_TITLE = "Find people already asking for what you built.";
const HERO_TITLE_WITH_AUDIT = "Get found. Find them.";
const HERO_SUB_WITH_AUDIT =
  "See which brands an AI assistant names when your buyers ask, and fix the basics that help search engines read your site. Then find the public conversations where people are asking for what you built.";

const EXAMPLE_BEFORE = "Does anyone know a tool that ";
const EXAMPLE_MARK = "chases late invoices for me";
const EXAMPLE_AFTER = "? I am tired of writing reminder emails every week.";
const EXAMPLE_WHY = "They are asking for a tool that sends invoice reminders.";

/** What the product does beyond finding posts. Each line is a row in docs/claims.md (landing-features). */
const features = (xOn: boolean, audit: boolean): Array<[string, string]> => [
  [
    "Suggested replies",
    `For ${xOn ? "Reddit, X and Bluesky" : "Reddit and Bluesky"} posts, we draft a reply that helps first and says you built the product. Change it into your own words and post it yourself. Hacker News replies are always yours to write.`,
  ],
  [
    "Rivals",
    "See posts about the tools you compete with, sorted by what the writer wants, with the issue they raise. Turn on an email when someone looks ready to switch.",
  ],
  ...(audit
    ? [
        [
          "A free AI audit",
          "Find out which brands an AI assistant names when your buyers ask. No account needed.",
        ] as [string, string],
      ]
    : []),
  [
    "Tracked links",
    "Make a link to your own site, put it in your reply and see how many clicks it gets. We count clicks by day and nothing about the visitor.",
  ],
  [
    "Mark a customer",
    "Note which conversations became customers, with revenue if you want it, and see the results in one place. We keep no name and no email.",
  ],
];

/**
 * With the audit open, the features lead with finding buyers (the founder's brief, 10 Dec 2026):
 * the daily feed first, then replies, rivals, Get found and results. Each line has a claims row
 * (landing-features, landing-features-open).
 */
const featuresOpen = (xOn: boolean): Array<[string, string]> => [
  [
    "A daily feed of buyers",
    "Each day, public posts where someone asks for a tool like yours or describes the problem you solve, with why each one matched.",
  ],
  ...features(xOn, false).filter(
    ([title]) => title !== "Tracked links" && title !== "Mark a customer",
  ),
  [
    "Get found",
    "Keep your audit in your account with every fix, see which brands are named for each buyer question, and check your own site's basics.",
  ],
  ...features(xOn, false).filter(
    ([title]) => title === "Tracked links" || title === "Mark a customer",
  ),
];

/**
 * The platforms collected right now, in a fixed order: only collect sources in the launch list
 * whose switch is on, so a page never names one we do not read (compliance review, 10 Dec 2026).
 */
function collectedNow(): string[] {
  return sources
    .filter((s) => s.mode === "collect" && isLaunchSource(s) && isEnabled(s))
    .map((s) => s.displayName);
}

/** The proof strip: facts about what the product does, as text. No logos, counts or badges. */
const proof = (collected: readonly string[]): string[] => [
  "Claude answers your buyers' questions, with web search on",
  ...(collected.length > 0 ? [`${listInWords(collected)}, read for you each day`] : []),
  "The audit needs no account and no card",
  "Cancel in Settings in two clicks",
];

/** The three steps once the audit is open: Audit, Fix, Find buyers. */
const STEPS_OPEN: Array<[string, string]> = [
  [
    "Audit",
    "Run the free audit. See your score out of 100 and which brands an AI assistant names when your buyers ask.",
  ],
  [
    "Fix",
    "Work through your fixes, ranked by impact: the answers that left you out and your site's basics.",
  ],
  [
    "Find buyers",
    "Get a daily feed of public conversations where people ask for what you built, and reply in your own words.",
  ],
];

/**
 * The product shot under the hero: the report the audit produces, wide, in a plain window frame.
 * Invented and labeled "Example, invented"; drawn in the report's own shapes, never a screenshot of
 * a real audit.
 */
function ReportShot() {
  const brands: Array<[string, number, boolean]> = [
    ["Paydrift", 2, false],
    ["Billnest", 2, false],
    ["Ledgerly", 1, true],
  ];
  return (
    <figure aria-label="Example report" className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-3xl border border-rule bg-panel shadow-2xl shadow-black/10">
        <div
          aria-hidden="true"
          className="flex items-center gap-1.5 border-b border-rule px-5 py-3"
        >
          <span className="size-2.5 rounded-full bg-control/40" />
          <span className="size-2.5 rounded-full bg-control/40" />
          <span className="size-2.5 rounded-full bg-control/40" />
        </div>
        <div className="grid gap-6 bg-surface p-6 sm:p-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-10">
          <div className="flex flex-col gap-5">
            <p className="text-xs font-medium tracking-wide text-muted uppercase">
              Example, invented
            </p>
            <div className="flex flex-col gap-1">
              <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
                AI visibility score for ledgerly
              </p>
              <p className="font-display text-6xl tracking-tight sm:text-7xl">
                <span className="text-negative">33</span>
                <span className="text-muted"> out of 100</span>
              </p>
              <p className="text-muted">Ledgerly was named in 1 of 3 answers.</p>
            </div>
            <div role="list" className="flex flex-col divide-y divide-rule border-y border-rule">
              {brands.map(([name, n, you]) => (
                <div
                  role="listitem"
                  key={name}
                  className="flex items-center gap-3 py-2.5 text-[15px]"
                >
                  <span className={you ? "w-24 font-semibold" : "w-24"}>{name}</span>
                  <span aria-hidden="true" className="h-2 flex-1 rounded-full bg-selected">
                    <span
                      className={
                        you ? "block h-2 rounded-full bg-ink" : "block h-2 rounded-full bg-control"
                      }
                      style={{ width: `${(n / 3) * 100}%` }}
                    />
                  </span>
                  <span className="w-24 text-right text-sm text-muted tabular-nums">{`${n} of 3 answers`}</span>
                </div>
              ))}
            </div>
          </div>
          <SampleReportBody />
        </div>
      </div>
    </figure>
  );
}

/** The questions and one locked fix, shared by the product shot. */
function SampleReportBody() {
  const rows: Array<[string, string, string]> = [
    ["What is a good invoicing app for freelancers?", "Named you", "Also named: Paydrift"],
    ["How do I stop chasing late invoices?", "Not named", "Named instead: Paydrift, Billnest"],
    ["Which invoice tool sends reminders by itself?", "Not named", "Named instead: Billnest"],
  ];
  return (
    <div className="flex flex-col gap-5">
      <div role="list" className="flex flex-col divide-y divide-rule border-y border-rule">
        {rows.map(([q, named, who]) => (
          <div role="listitem" key={q} className="flex flex-col gap-1 py-3 text-[15px]">
            <span className="flex flex-wrap justify-between gap-x-4">
              <span className="font-medium">{q}</span>
              <span className="text-sm text-muted">{named}</span>
            </span>
            <span className="text-sm text-muted">{who}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 rounded-2xl border border-rule p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-negative px-2.5 py-0.5 text-xs font-semibold text-paper">
            High impact
          </span>
          <span className="text-muted">Steps in your trial</span>
        </div>
        <span className="font-medium">Search engines cannot find your sitemap</span>
        <span aria-hidden="true" className="flex flex-col gap-2">
          <span className="h-2.5 w-11/12 rounded-full bg-selected" />
          <span className="h-2.5 w-2/3 rounded-full bg-selected" />
        </span>
      </div>
    </div>
  );
}

/** The questions; `xOn` says whether X is collected now, which changes the retention line. */
const faq = (
  xOn: boolean,
  collected: readonly string[],
  multi: boolean,
): Array<[string, ReactNode]> => [
  [
    "What does FeedYourBusiness do?",
    "It finds public conversations about the problem your product solves and explains why each one matches. You decide which ones to answer.",
  ],
  [
    "Does it send replies for me?",
    `No. FeedYourBusiness never posts, replies, votes or messages for you on any platform. For ${xOn ? "Reddit, X and Bluesky" : "Reddit and Bluesky"} posts we can suggest a reply. You change it into your own words and post it yourself. Be helpful and disclose that you built the product.`,
  ],
  [
    "Which platforms does it support?",
    <>
      {collected.length > 0 ? `${listInWords(collected)}, collected for you each day. ` : ""}
      LinkedIn, Facebook and Threads as one-tap searches you open yourself. Our{" "}
      <Link href="/sources" className="underline underline-offset-2 hover:no-underline">
        sources page
      </Link>{" "}
      has the details.
    </>,
  ],
  [
    "How does the trial work?",
    multi
      ? "Every plan starts with a free 3-day trial. A card is required to start it, and nothing is charged today. When the trial ends, your card is charged your plan's monthly price, then every month until you cancel."
      : "Start with a free 3-day trial. A card is required to start it, and nothing is charged today. When the trial ends, your card is charged $69, then $69 every month until you cancel.",
  ],
  [
    "How do I cancel?",
    "In Settings, in two clicks. You keep access until the end of your trial or the month you paid for.",
  ],
  [
    "Will every conversation be a perfect match?",
    "No. Read the context and decide whether your product is relevant. You can hide anything that is not a fit.",
  ],
  [
    "Where do the conversations come from?",
    <>
      Hacker News and Bluesky through their official APIs, and Reddit through a data provider. Our{" "}
      <Link href="/sources" className="underline underline-offset-2 hover:no-underline">
        sources page
      </Link>{" "}
      names the provider and says what it collects.
    </>,
  ],
  [
    "What do you store and for how long?",
    `For each post: the link, the community, when it was posted, a short excerpt, our labels and a keyed hash of the author, never their username. Posts are deleted from FeedYourBusiness after 30 days, or 7 days for ${xOn ? "Reddit and X" : "Reddit"}.`,
  ],
  [
    "You show a post I wrote. How do I remove it?",
    <>
      Use our{" "}
      <Link href="/remove-my-post" className="underline underline-offset-2 hover:no-underline">
        remove my post form
      </Link>
      . We delete your posts and make sure we never store them again.
    </>,
  ],
];

/**
 * One primary action everywhere (the brief; docs/DESIGN-V2.md 4.1): the free AI audit once it is
 * open, because it is the try-before-you-buy; until then, the trial when sign-up is open, else
 * sign-in. Never a link to the audit while it says "not open yet".
 */
function PrimaryCta({
  placement,
  audit,
}: {
  placement: "hero" | "sample" | "pricing" | "final";
  audit: boolean;
}) {
  return (
    <CtaLink
      placement={placement}
      href={audit ? "/ai-audit" : `/login?next=${encodeURIComponent("/app")}`}
      className="inline-flex min-h-12 items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink transition-opacity duration-150 hover:opacity-90"
    >
      {audit
        ? "Run the free AI audit"
        : isLaunchOpen()
          ? "Start your free trial"
          : "Sign in with your invitation"}
    </CtaLink>
  );
}

/** What the audit is, in one line under its button. */
function AuditLine({ audit }: { audit: boolean }) {
  if (!audit) return null;
  return (
    <p className="text-sm text-muted">
      Free, with no account. See which brands an AI assistant names when your buyers ask.
    </p>
  );
}

/**
 * The terms right under the button, in one line (a Reddit reader, 5 Dec 2026: "simplify"): the
 * price and the trial are still beside the call to action, and the full terms are in the pricing
 * section and on /pricing. Under the audit button it says the audit is free first, so no reader
 * takes the $69 for the price of the audit (docs/DESIGN-V2.md 4.3, 7 Dec 2026).
 */
function Terms({ audit, from }: { audit: boolean; from: string | null }) {
  const every = ADVERTISED_PRICE.interval;
  // More than one plan on sale: the lowest price, said as "from", and each plan is in the pricing.
  if (from)
    return (
      <div className="flex flex-col gap-2 text-sm text-muted">
        <p className="font-medium text-ink">
          {audit
            ? `The audit is free. Plans have a free ${TRIAL_DAYS}-day trial, then cost from ${from} a ${every}, tax included where it applies.`
            : `Free for ${TRIAL_DAYS} days, then from ${from} a ${every}, tax included where it applies.`}
        </p>
        {isLaunchOpen() ? null : (
          <p>FeedYourBusiness is in private beta. Until launch, sign-in is by invitation.</p>
        )}
      </div>
    );
  return (
    <div className="flex flex-col gap-2 text-sm text-muted">
      <p className="font-medium text-ink">
        {audit
          ? `The audit is free. The product has a free ${TRIAL_DAYS}-day trial, then ${PRICE} a ${every}, tax included where it applies.`
          : `Free for ${TRIAL_DAYS} days, then ${PRICE} a ${every}, tax included where it applies.`}
      </p>
      {isLaunchOpen() ? null : (
        <p>FeedYourBusiness is in private beta. Until launch, sign-in is by invitation.</p>
      )}
    </div>
  );
}

function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="scroll-mt-28 text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl"
    >
      {children}
    </h2>
  );
}

/** The dark app, as an example: a compact sidebar, Today and one conversation (the brief). */
function AppPreview() {
  return (
    <figure aria-label="Example post card" className="flex flex-col gap-3">
      <div className="theme-dark overflow-hidden rounded-3xl border border-rule bg-panel p-2 text-ink shadow-2xl shadow-black/10 sm:p-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
          <div className="hidden flex-col gap-1 p-3 text-sm sm:flex" aria-hidden="true">
            <span className="mb-3 inline-flex items-center gap-2 font-semibold">
              <BrandMark className="size-4" />
              Example product
            </span>
            <span className="rounded-lg bg-selected px-2.5 py-1.5 text-ink">Today</span>
            <span className="px-2.5 py-1.5 text-muted">Saved</span>
            <span className="px-2.5 py-1.5 text-muted">Replied</span>
            <span className="px-2.5 py-1.5 text-muted">Hidden</span>
          </div>
          <div className="flex flex-col gap-4 rounded-2xl bg-paper p-4 sm:p-6">
            <p className="text-xl font-semibold tracking-tight" aria-hidden="true">
              Today
            </p>
            <article className="flex flex-col gap-4 rounded-2xl border border-rule bg-surface p-5">
              <p className="text-sm text-muted">
                <span className="font-medium text-ink">Reddit</span>
                {" · "}r/freelance
              </p>
              <p className="text-[15px] leading-relaxed">
                {EXAMPLE_BEFORE}
                <mark>{EXAMPLE_MARK}</mark>
                {EXAMPLE_AFTER}
              </p>
              <div className="rounded-xl bg-selected p-3.5 text-sm">
                <p className="font-medium">Why it matched</p>
                <p className="mt-1 text-muted">{EXAMPLE_WHY}</p>
              </div>
              <p className="text-sm font-medium">Say you built it.</p>
              {/* The Reply card's actions for the eye only: the example cannot be clicked. */}
              <div aria-hidden="true" className="flex flex-wrap gap-2">
                <span className="inline-flex min-h-9 items-center rounded-full px-3.5 text-sm font-medium bg-accent-fill text-accent-ink">
                  View conversation
                </span>
                <span className="inline-flex min-h-9 items-center rounded-full px-3.5 text-sm font-medium border border-control">
                  Save
                </span>
                <span className="inline-flex min-h-9 items-center rounded-full px-3.5 text-sm font-medium border border-control">
                  Hide
                </span>
              </div>
            </article>
          </div>
        </div>
      </div>
      <p className="text-sm text-muted">
        You decide whether you can help. You post every reply yourself.
      </p>
    </figure>
  );
}

/**
 * The homepage (the founder's redesign brief, 27 Nov 2026; docs/PLAN.md 9.6). One primary action,
 * the product shown early, the full price beside every call to action, and every sentence a row in
 * docs/claims.md (the test checks). The example is labeled, invented and shows no handle. No
 * testimonials, counts, badges or competitor names.
 */
export default function Home() {
  const xOn = xCollecting();
  const audit = auditLinkOpen();
  // Plans on sale (src/server/billing/tiers.ts): one shows the Founder block as before.
  const priceIds = priceIdsFromEnv();
  const onSale = TIERS.filter((t) => isSellable(t, priceIds));
  const from = onSale.length > 1 ? dollars(Math.min(...onSale.map((t) => t.unitAmount))) : null;
  return (
    <div className="flex flex-col gap-24 pb-8 sm:gap-32">
      {/* What the product is, for search engines (src/lib/seo.ts). Our own constant, not user input. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(SOFTWARE_APPLICATION) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_NAME_SCHEMA) }}
      />
      {audit ? (
        <>
          {/* The hero once the audit is open (the founder, 12 Dec 2026): the website box and the
              button in the first screen, then the report it produces, large, as the product shot. */}
          <section aria-labelledby="hero" className="flex flex-col gap-7 pt-6 lg:pt-14">
            <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
              For founders doing their own marketing
            </p>
            <h1
              id="hero"
              className="max-w-4xl text-6xl leading-[0.98] tracking-tight text-balance sm:text-8xl"
            >
              {HERO_TITLE_WITH_AUDIT}
            </h1>
            <p className="max-w-[38rem] text-lg leading-relaxed text-muted sm:text-xl">
              {HERO_SUB_WITH_AUDIT}
            </p>
            <div className="w-full max-w-2xl">
              <StartForm
                start={startAuditAction}
                runDraft={runDraftAction}
                emailRequired={!auditEmailOptional()}
              />
            </div>
            <AuditLine audit />
            <Terms audit from={from} />
            {/* What the form keeps, where it is collected (as on /ai-audit). */}
            <p className="max-w-2xl text-sm leading-relaxed text-muted">
              {auditEmailOptional()
                ? "We keep your site address, your questions and the report for 30 days, then delete them. Your email too, only if you ask us to send you the report."
                : "We keep your site address, your email, your questions and the report for 30 days, then delete them."}{" "}
              More in our{" "}
              <Link href="/privacy" className="underline underline-offset-4">
                privacy notice
              </Link>
              .
            </p>
            <p className="max-w-2xl text-sm leading-relaxed text-muted">
              It shows what one assistant says, not every AI assistant. It is one run on one day: AI
              answers vary, so it is not a ranking.
            </p>
          </section>
          <section aria-labelledby="sample" className="-mt-8 scroll-mt-28 sm:-mt-12">
            <h2 id="sample" className="sr-only">
              Example report
            </h2>
            <ReportShot />
          </section>
        </>
      ) : (
        <section
          aria-labelledby="hero"
          className="grid items-center gap-12 pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:pt-16"
        >
          <div className="flex flex-col gap-6">
            <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
              For founders doing their own marketing
            </p>
            <h1
              id="hero"
              className="text-5xl leading-[1.02] tracking-tight text-balance sm:text-7xl"
            >
              {audit ? HERO_TITLE_WITH_AUDIT : HERO_TITLE}
            </h1>
            <p className="max-w-[34rem] text-lg leading-relaxed text-muted">
              {audit ? HERO_SUB_WITH_AUDIT : DESCRIPTION}
            </p>
            <div className="flex flex-wrap gap-3">
              <PrimaryCta placement="hero" audit={audit} />
              {/* One primary button once the audit is open (10 Dec 2026): the example is a quiet
                text link, not a second button. */}
              {audit ? (
                <a
                  href="#sample"
                  className="inline-flex min-h-12 items-center text-base font-medium underline underline-offset-4"
                >
                  See a sample report
                </a>
              ) : (
                <a
                  href="#example"
                  className="inline-flex min-h-12 items-center justify-center rounded-full border border-control bg-surface px-6 text-base font-medium transition-colors duration-150 hover:border-ink"
                >
                  See an example
                </a>
              )}
            </div>
            <AuditLine audit={audit} />
            <Terms audit={audit} from={from} />
          </div>
          <ExampleViewed id="example" className="scroll-mt-28">
            <AppPreview />
          </ExampleViewed>
        </section>
      )}

      {audit ? (
        <section aria-label="What you get" className="-mt-12 sm:-mt-20">
          <ul className="grid gap-3 border-y border-rule py-5 text-[15px] sm:grid-cols-2 lg:grid-cols-4">
            {proof(collectedNow()).map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-ink" />
                {line}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {audit ? (
        <section aria-labelledby="problem" className="flex max-w-3xl flex-col gap-6">
          <SectionHeading id="problem">
            Your buyers ask AI. Then they ask each other.
          </SectionHeading>
          <p className="text-lg leading-relaxed">
            Buyers can ask an AI assistant which product to pick. If the answer names your rivals
            and not you, you never hear about it.
          </p>
          <p className="text-lg leading-relaxed text-muted">
            People also ask for recommendations in public threads every day, in places you may never
            look.
          </p>
        </section>
      ) : null}

      <section aria-labelledby="how" className="flex scroll-mt-28 flex-col gap-10">
        <SectionHeading id="how">
          {audit ? "How it works" : "Less searching. More useful conversations."}
        </SectionHeading>
        <div className="grid gap-4 md:grid-cols-3">
          {(audit
            ? STEPS_OPEN
            : [
                [
                  "Paste your website",
                  "We draft the searches, the problem you solve and who it is for. You can edit anything.",
                ],
                [
                  "Fix how you show up",
                  "See which brands an AI assistant names for your buyers' questions, and the basics to fix on your site.",
                ],
                [
                  "Find and reply",
                  "Read the original question, see why it matches, then reply as yourself: be helpful and say you built it.",
                ],
              ]
          ).map(([title, body], i) => (
            <article key={title} className="flex flex-col gap-3 rounded-3xl border border-rule p-7">
              {audit ? (
                <span aria-hidden="true" className="font-display text-3xl text-muted">
                  {i + 1}
                </span>
              ) : null}
              <h3 className="text-xl tracking-tight">{title}</h3>
              <p className="leading-relaxed text-muted">{body}</p>
            </article>
          ))}
        </div>
      </section>

      {audit ? (
        <section
          aria-labelledby="find"
          className="grid scroll-mt-28 gap-10 lg:grid-cols-2 lg:items-center"
        >
          <div className="flex flex-col gap-6">
            <SectionHeading id="find">Then find the people asking.</SectionHeading>
            <p className="text-lg leading-relaxed text-muted">
              Each day, public posts where someone asks for a tool like yours, with why each one
              matched and a suggested reply for you to change and post yourself.
            </p>
          </div>
          <ExampleViewed id="example" className="scroll-mt-28">
            <AppPreview />
          </ExampleViewed>
        </section>
      ) : null}

      <section aria-labelledby="features" className="flex scroll-mt-28 flex-col gap-10">
        <SectionHeading id="features">
          {audit ? "Find buyers first. Get found too." : "More than a list of posts."}
        </SectionHeading>
        <div className="grid gap-4 md:grid-cols-2">
          {(audit ? featuresOpen(xOn) : features(xOn, audit)).map(([title, body]) => (
            <article key={title} className="flex flex-col gap-3 rounded-3xl border border-rule p-7">
              <h3 className="text-xl tracking-tight">{title}</h3>
              <p className="leading-relaxed text-muted">{body}</p>
            </article>
          ))}
        </div>
        <p className="max-w-3xl leading-relaxed text-muted">
          Every suggested reply is a draft. You change it, you post it, and you are responsible for
          what you post.
        </p>
      </section>

      <section aria-labelledby="why" className="flex max-w-3xl flex-col gap-6">
        <SectionHeading id="why">Why I built it</SectionHeading>
        <p className="text-lg leading-relaxed">
          Every time I started a business of my own, finding the first customers was the hardest
          part. Not just getting them, but getting their feedback, which matters most at that stage.
        </p>
        <p className="text-lg leading-relaxed text-muted">
          I built FeedYourBusiness to find the people whose problem you are trying to fix, so you
          can talk to them and hear what they really think.
        </p>
        <p className="font-medium">Toby, founder</p>
      </section>

      {audit ? null : (
        <section aria-labelledby="value" className="grid gap-10 lg:grid-cols-2 lg:items-start">
          <div className="flex flex-col gap-6">
            <SectionHeading id="value">
              Know why each conversation matched before you reply.
            </SectionHeading>
            <p className="text-lg leading-relaxed text-muted">
              See the question and the reason it matched, so you can decide whether your product is
              genuinely relevant.
            </p>
            <ul className="flex flex-col gap-3">
              {[
                "Read the original context.",
                "Understand the match.",
                "Choose whether to reply.",
              ].map((line) => (
                <li key={line} className="flex items-center gap-3 font-medium">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ink" />
                  {line}
                </li>
              ))}
            </ul>
          </div>
          <figure
            aria-label="Example match, explained"
            className="flex flex-col gap-3 rounded-3xl border border-rule p-6 sm:p-8"
          >
            <p className="text-xs font-medium tracking-wide text-muted uppercase">
              Example, invented
            </p>
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold">The conversation</p>
              <p className="rounded-2xl bg-panel p-4 leading-relaxed">
                {EXAMPLE_BEFORE}
                {EXAMPLE_MARK}
                {EXAMPLE_AFTER}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold">Why it matched</p>
              <p className="leading-relaxed text-muted">{EXAMPLE_WHY}</p>
            </div>
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold">What you do</p>
              <p className="leading-relaxed text-muted">
                Open the conversation, be helpful, and say you built it.
              </p>
            </div>
          </figure>
        </section>
      )}

      <section aria-labelledby="sources" className="flex flex-col gap-8">
        <SectionHeading id="sources">Where conversations come from</SectionHeading>
        <ul className="grid gap-3 md:grid-cols-2">
          {[
            xOn
              ? "Hacker News, Bluesky and X through their official APIs."
              : "Hacker News and Bluesky through their official APIs.",
            "Reddit through a web data company that collects public Reddit pages for us, named on our sources page.",
            ...(xOn ? [] : ["X is coming later."]),
            "LinkedIn, Facebook and Threads as one-tap searches you open yourself.",
          ].map((line) => (
            <li key={line} className="rounded-2xl border border-rule px-5 py-4 leading-relaxed">
              {line}
            </li>
          ))}
        </ul>
        <p className="max-w-3xl leading-relaxed text-muted">
          We never post, reply or message for you. Suggested replies are yours to change and post
          yourself. Posts are deleted from FeedYourBusiness after 30 days, or 7 days for{" "}
          {xOn ? "Reddit and X" : "Reddit"}.
        </p>
        <p>
          <Link href="/sources" className="font-medium underline underline-offset-4">
            Every source, and how we use it
          </Link>
        </p>
      </section>

      <section aria-labelledby="pricing" className="flex flex-col gap-10">
        <SectionHeading id="pricing">Clear pricing. No surprises.</SectionHeading>
        {onSale.length > 1 ? (
          <div className="flex max-w-4xl flex-col gap-6">
            <div className="grid gap-4 sm:grid-cols-2">
              {onSale.map((tier) => (
                <article
                  key={tier.id}
                  className="flex flex-col gap-3 rounded-3xl border border-rule p-7"
                >
                  <h3 className="text-xl font-semibold">{tier.name}</h3>
                  <p>
                    <span className="text-4xl font-semibold tracking-tight">
                      {dollars(tier.unitAmount)}
                    </span>
                    <span className="text-muted"> a month</span>
                  </p>
                  <p className="leading-relaxed text-muted">{tier.summary}</p>
                </article>
              ))}
            </div>
            <ul className="flex flex-col gap-3 leading-relaxed">
              <li>
                Every plan starts with a free 3-day trial. A card is required to start it, and
                nothing is charged today.
              </li>
              <li>
                When the trial ends, your card is charged your plan&apos;s monthly price, then every
                month until you cancel.
              </li>
              <li>We email you at least 48 hours before the first charge.</li>
              <li>Cancel in Settings in two clicks.</li>
              <li>Prices in US dollars, tax included where it applies.</li>
            </ul>
            <p>
              <Link href="/pricing" className="font-medium underline underline-offset-4">
                Compare every plan
              </Link>
            </p>
            <div>
              <PrimaryCta placement="pricing" audit={false} />
            </div>
          </div>
        ) : (
          <div className="grid max-w-3xl gap-6 rounded-3xl border border-rule p-7 sm:p-10">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-5xl font-semibold tracking-tight">$69</span>
              <span className="text-muted">a month</span>
              <span className="w-fit rounded-full bg-selected px-3 py-1 text-sm font-semibold text-ink">
                Free for 3 days
              </span>
            </div>
            <ul className="flex flex-col gap-3 leading-relaxed">
              <li>
                Start with a free 3-day trial. A card is required to start it, and nothing is
                charged today.
              </li>
              <li>
                When the trial ends, your card is charged $69, then $69 every month until you
                cancel.
              </li>
              <li>We email you at least 48 hours before the first $69 charge.</li>
              <li>Prefer to skip the trial? Start the plan now and pay $69 today.</li>
              <li>Cancel in Settings in two clicks.</li>
              <li>$69 a month, tax included where it applies. Prices in US dollars.</li>
            </ul>
            <div>
              {/* The pricing block sells the trial, never the audit (docs/DESIGN-V2.md 4.3). */}
              <PrimaryCta placement="pricing" audit={false} />
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="faq" className="flex flex-col gap-8">
        <SectionHeading id="faq">Questions</SectionHeading>
        <div className="flex max-w-3xl flex-col divide-y divide-rule border-y border-rule">
          {faq(xOn, collectedNow(), onSale.length > 1).map(([q, a]) => (
            <details key={q} className="group py-1">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                {q}
                <span
                  aria-hidden="true"
                  className="text-xl leading-none text-muted transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <div className="pb-5 leading-relaxed text-muted">
                <p>{a}</p>
              </div>
            </details>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="start"
        className="flex flex-col items-start gap-6 rounded-3xl bg-panel p-8 sm:p-12"
      >
        <SectionHeading id="start">Find your next useful conversation.</SectionHeading>
        <p className="text-lg text-muted">
          See where people are discussing the problem your product solves.
        </p>
        <PrimaryCta placement="final" audit={audit} />
        <AuditLine audit={audit} />
        <Terms audit={audit} from={from} />
      </section>
    </div>
  );
}
