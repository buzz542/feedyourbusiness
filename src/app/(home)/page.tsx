import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/ui/brand";
import { CONTACT_EMAIL } from "@/lib/contact";
import { isLaunchOpen } from "@/lib/launch";
import { isEnabled, isLaunchSource, sources, xCollecting } from "@/sources/registry";
import { listInWords } from "@/app/(marketing)/_components/source-list";
import { faqSchema, SITE_NAME_SCHEMA, softwareApplication } from "@/lib/seo";
import { auditLinkOpen } from "@/server/audit/wiring";
import { ADVERTISED_PRICE, TRIAL_DAYS } from "@/server/billing/constants";
import { PRICE } from "@/app/(marketing)/_components/price";
import { CtaLink, ExampleViewed } from "@/app/(marketing)/_components/tracked";
import { dollars, isSellable, priceIdsFromEnv, TIERS } from "@/server/billing/tiers";

const DESCRIPTION =
  "FeedYourBusiness finds public conversations about the problem your product solves. See why each one matches, then reply in your own words.";

const META_DESCRIPTION =
  "FeedYourBusiness shows which brands AI assistants name when your buyers ask, helps you fix the basics that make your site easier for search engines to read, and finds public conversations about the problem your product solves.";

/**
 * Kept at a minute, as on /ai-audit, in case an audit action is ever started from this page.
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
/** The one line under the headline once the audit is open (12 Dec 2026). */
const HERO_SUB_OPEN =
  "See which brands AI assistants name when your buyers ask, fix what leaves you out, and find the people already asking for what you built.";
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
    `For ${xOn ? "Reddit, X and Bluesky" : "Reddit and Bluesky"} posts, we draft a reply that helps first and says you built the product. Change it into your own words and post it yourself. Hacker News replies are always yours to write. On the Founder and Growth plans.`,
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
 * The product under the hero (12 Dec 2026): the Get found tab as it looks with a few checks in,
 * invented and labeled "Example, invented". A drawing in the app's own shapes, never a screenshot
 * of a real account. The numbers agree with each other: 3 of 9 answers is 33 percent.
 */
function Dashboard() {
  const points = [11, 22, 22, 33];
  const x = (i: number) => 60 + i * 270;
  const y = (v: number) => 165 - (v / 40) * 145;
  return (
    <figure aria-label="Example: the Get found tab" className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-2xl border border-rule bg-panel shadow-[0_30px_80px_-30px_rgba(0,0,0,0.25)]">
        <div className="grid grid-cols-1 sm:grid-cols-[3.5rem_minmax(0,1fr)]">
          <div
            aria-hidden="true"
            className="hidden flex-col items-center gap-5 border-r border-rule py-5 sm:flex"
          >
            <BrandMark className="size-5" />
            <span className="size-5 rounded-md bg-selected ring-1 ring-control/40" />
            <span className="size-5 rounded-md border border-control/50" />
            <span className="size-5 rounded-md border border-control/50" />
          </div>
          <div className="flex flex-col bg-surface">
            <div className="flex flex-wrap items-center gap-2 border-b border-rule px-5 py-3.5 text-sm">
              <span className="mr-2 font-medium">Get found</span>
              {["Ledgerly", "Last 4 checks", "All questions"].map((chip) => (
                <span key={chip} className="rounded-md border border-rule px-2.5 py-1 text-muted">
                  {chip}
                </span>
              ))}
              <span className="ml-auto text-xs tracking-wide text-muted uppercase">
                Example, invented
              </span>
            </div>
            <div className="flex flex-col gap-6 p-5 sm:p-8">
              <div className="flex items-center gap-3">
                <span className="inline-flex size-10 items-center justify-center rounded-lg bg-ink font-semibold text-paper">
                  L
                </span>
                <div className="flex flex-col">
                  <span className="flex items-center gap-2 font-semibold">
                    Ledgerly
                    <span className="rounded-md bg-highlight px-1.5 py-0.5 text-xs font-medium">
                      You
                    </span>
                  </span>
                  <span className="text-sm text-muted">ledgerly.example</span>
                </div>
              </div>
              <div className="grid gap-px overflow-hidden rounded-xl border border-rule bg-rule sm:grid-cols-3">
                {[
                  ["Named in answers", "33%", "up from 11%"],
                  ["Average place when named", "#2", "of the brands listed"],
                  ["Rivals named instead", "2", "Paydrift and Billnest"],
                ].map(([label, value, note]) => (
                  <div key={label} className="flex flex-col gap-1 bg-surface p-4">
                    <span className="text-sm text-muted">{label}</span>
                    <span className="text-2xl font-semibold tracking-tight">{value}</span>
                    <span className="text-sm text-muted">{note}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-2 rounded-xl border border-rule p-4">
                <span className="text-sm font-medium">Named in answers, by check</span>
                <svg
                  viewBox="0 0 900 180"
                  role="img"
                  aria-label="Named in 11%, 22%, 22% then 33% of answers over four checks"
                  className="h-auto w-full"
                >
                  {[0, 20, 40].map((v) => (
                    <g key={v}>
                      <line x1={60} x2={880} y1={y(v)} y2={y(v)} className="stroke-rule" />
                      <text x={0} y={y(v) + 4} className="fill-muted text-[11px]">{`${v}%`}</text>
                    </g>
                  ))}
                  <polyline
                    points={points.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
                    fill="none"
                    className="stroke-ink"
                    strokeWidth={2.5}
                  />
                  {points.map((v, i) => (
                    <circle
                      key={i}
                      cx={x(i)}
                      cy={y(v)}
                      r={4}
                      className={i === 3 ? "fill-negative" : "fill-ink"}
                    />
                  ))}
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    </figure>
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
      ? "Only the Founder plan has a free 3-day trial. Starter and Growth start today, with no trial. A card is required to start the trial, and nothing is charged today. When the trial ends, your card is charged your plan's monthly price, then every month until you cancel."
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
            ? `The audit is free. Plans cost from ${from} a ${every}, tax included where it applies. Only the Founder plan ($69 a month) has a free ${TRIAL_DAYS}-day trial.`
            : `Plans from ${from} a ${every}, tax included where it applies. Only the Founder plan ($69 a month) has a free ${TRIAL_DAYS}-day trial.`}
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
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            softwareApplication(
              (onSale.length > 0 ? onSale : TIERS.filter((t) => t.id === "founder")).map((t) => ({
                name: t.name,
                price: t.unitAmount / 100,
              })),
            ),
          ),
        }}
      />
      {/* The FAQ below as FAQPage data: the questions whose answers are plain text, word for word. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            faqSchema(
              faq(xOn, collectedNow(), onSale.length > 1).filter(
                (item): item is [string, string] => typeof item[1] === "string",
              ),
            ),
          ),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_NAME_SCHEMA) }}
      />
      {audit ? (
        <>
          {/* The hero once the audit is open (the founder, 12 Dec 2026: "copy peecs ... with the talk
              to sales and start free trial and then the examples below"): a large left-aligned
              headline, one line, two buttons with the price under them, then the product. */}
          <section aria-labelledby="hero" className="flex flex-col gap-8 pt-8 lg:pt-20">
            <h1
              id="hero"
              className="max-w-4xl font-sans text-[3.25rem] leading-[0.95] font-semibold tracking-[-0.045em] text-balance sm:text-[5.5rem]"
            >
              {HERO_TITLE_WITH_AUDIT}
            </h1>
            <p className="max-w-[36rem] text-lg leading-relaxed text-muted sm:text-xl">
              {HERO_SUB_OPEN}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:flex">
              <a
                href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("FeedYourBusiness")}`}
                className="inline-flex min-h-13 items-center justify-center rounded-lg border border-control bg-surface px-4 sm:px-6 text-base font-medium shadow-sm transition-colors duration-150 hover:border-ink"
              >
                Talk to sales
              </a>
              {/* The founder, 12 Dec 2026: Start free trial goes straight to the audit, and nothing
                  sits under the buttons. */}
              <CtaLink
                placement="hero"
                href="/ai-audit"
                className="inline-flex min-h-13 items-center justify-center rounded-lg bg-accent-fill px-4 text-base sm:px-6 font-medium text-accent-ink transition-opacity duration-150 hover:opacity-90"
              >
                Start free trial
              </CtaLink>
            </div>
          </section>
          <section
            aria-labelledby="sample"
            className="-mt-6 flex scroll-mt-28 flex-col gap-4 sm:-mt-10"
          >
            <h2 id="sample" className="sr-only">
              Example
            </h2>
            <Dashboard />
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
                Only the Founder plan has a free 3-day trial. Starter and Growth start today, with
                no trial.
              </li>
              <li>A card is required to start the trial, and nothing is charged today.</li>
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
