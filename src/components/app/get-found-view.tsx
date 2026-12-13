import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { GetFoundPlan } from "@/server/audit/get-found";
import { answersVaryNote } from "@/server/audit/rules";
import type { AuditRun } from "@/server/audit/runs";
import type { Insights } from "@/server/audit/insights";
import { FoundChart } from "./found-chart";
import { FoundInsights } from "./found-insights";
import { RivalTrendView } from "./rival-trend-view";
import type { RivalTrend } from "@/server/audit/insights";
import { topicFeedHref } from "./topic-feed-href";
import { fixCount, type SiteState } from "@/server/audit/site-check-copy";
import { fixPrompt } from "@/server/audit/fix-prompt";
import type { Fix, Impact } from "@/server/audit/fixes";
import { CopyPromptButton } from "./copy-prompt-button";
import { SiteChecksView } from "./site-check-view";

/**
 * The Get found tab (the founder, 8 Dec 2026): what the latest claimed audit says to fix. The
 * headline and date, then each question where the answer did not name you, with the sites it
 * cited (domains only, never a link to a cited page) and the fixed steps for those kinds of page.
 * Fixed copy, never a model's, and never a promise that a step changes what AI assistants say.
 * Each gap has an off-site part (the cited sites and what you do) and an on-site part (the
 * own-site checks at the foot of the page, G4).
 */

export const GET_FOUND_COPY = {
  intro:
    "For each question where the answer did not name you: the sites it cited, and steps you can take yourself.",
  honest:
    "These are steps that help people find you. We cannot promise any change in what AI assistants say.",
  allNamed: "Every answer in this audit named you. There is nothing to fix from it.",
  noSites: "This answer cited no other sites.",
  empty:
    "Get found starts from the free AI audit. Run it on your site, then add it to your account.",
  onSitePassed: "The basic checks of your own site below all passed.",
  onSiteOpen: "Your own site's basic checks are below.",
} as const;

/** The on-site line for one gap: how many of the checks below need a fix. */
export function onSiteLine(site: SiteState): string {
  const n = fixCount(site);
  if (n === null) return GET_FOUND_COPY.onSiteOpen;
  if (n === 0) return GET_FOUND_COPY.onSitePassed;
  return n === 1
    ? "1 basic check of your own site below needs a fix."
    : `${n} basic checks of your own site below need a fix.`;
}

const IMPACT_LABEL: Readonly<Record<Impact, string>> = {
  high: "High impact",
  medium: "Medium impact",
  low: "Low impact",
};

/** High impact gets the one accent; the rest stay quiet (as on the free report). */
const IMPACT_BADGE = {
  high: { className: "rounded-full bg-negative px-2.5 py-0.5 text-xs font-semibold text-paper" },
  medium: { className: "rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold" },
  low: { className: "rounded-full border border-control px-2.5 py-0.5 text-xs text-muted" },
} as const;

/**
 * Every fix in one ranked list, right under the results (the founder, 13 Dec 2026): the questions
 * that did not name you and the failing checks of your own site, worst first, each with a prompt to
 * paste into your own AI assistant. The steps are the same fixed copy as below; nothing is promised.
 */
function FixList({
  fixes,
  site,
  domain,
}: {
  fixes: readonly Fix[];
  site: SiteState;
  domain: string | null;
}) {
  return (
    <section id="fixes" aria-labelledby="fixes-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="fixes-heading" className="font-serif text-2xl tracking-tight">
          What to fix
        </h2>
        <p className="text-sm text-muted">
          Ranked by impact, which is our own rule of thumb. No fix can promise that an AI assistant
          will name you.
        </p>
      </div>
      {site === "pending" ? (
        <p role="status" className="text-sm text-muted">
          Checking your site for more fixes...
        </p>
      ) : site && site.kind === "unreachable" ? (
        <p role="status" className="text-sm text-muted">
          We could not check your site just now, so this list has no site fixes.
        </p>
      ) : null}
      {fixes.length === 0 && site !== "pending" ? (
        <p>We found nothing to fix in your answers or your site&apos;s basics this time.</p>
      ) : (
        <ol className="flex flex-col gap-4">
          {fixes.map((fix) => (
            <li
              key={fix.id}
              data-fix={fix.id}
              className="flex flex-col gap-3 rounded-2xl border border-rule bg-surface p-5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span {...IMPACT_BADGE[fix.impact]}>{IMPACT_LABEL[fix.impact]}</span>
              </div>
              <h3 className="text-lg font-semibold">{fix.title}</h3>
              {fix.steps.length > 0 ? (
                <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
                  {fix.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              ) : null}
              <div>
                <CopyPromptButton prompt={fixPrompt(fix, domain)} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function GetFoundView({
  plan,
  site = null,
  runs = [],
  insights,
  rivals,
  fixes,
  domain = null,
}: {
  plan: GetFoundPlan | null;
  site?: SiteState;
  /** The claimed audit's stored runs, newest first. */
  runs?: readonly AuditRun[];
  /** Trend, sources, position and rival gaps, from stored data. */
  insights?: Insights;
  /** Rivals over time, for Growth and up (GR3); absent on other plans. */
  rivals?: RivalTrend;
  /** The ranked fixes (answers and site checks together), shown right under the results. */
  fixes?: readonly Fix[];
  /** The audited site's domain, named in each Copy prompt. */
  domain?: string | null;
}) {
  if (!plan) {
    return (
      <>
        <h1 className="font-serif text-3xl tracking-tight">Get found</h1>
        <div className="mt-6">
          <EmptyState
            title="No audit yet"
            action={
              <Link href="/ai-audit" className={buttonClass("primary")}>
                Run the free audit
              </Link>
            }
          >
            <p>{GET_FOUND_COPY.empty}</p>
          </EmptyState>
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-3">
        <h1 className="font-serif text-3xl tracking-tight">Get found</h1>
        <p className="text-xl tracking-tight">
          {`${plan.brand} was named in ${plan.named} of ${plan.answered} answers.`}
        </p>
        <div className="flex flex-col gap-1 text-sm text-muted">
          <p>{answersVaryNote(plan.runDate)}</p>
          <p>{GET_FOUND_COPY.intro}</p>
          <p>{GET_FOUND_COPY.honest}</p>
        </div>
      </section>

      <FoundChart runs={runs} brand={plan.brand} />

      {insights && <FoundInsights insights={insights} />}
      {rivals ? <RivalTrendView trend={rivals} /> : null}

      {fixes ? <FixList fixes={fixes} site={site} domain={domain} /> : null}

      {plan.gaps.length === 0 ? (
        <p className="text-muted">{GET_FOUND_COPY.allNamed}</p>
      ) : (
        <ol className="flex flex-col gap-6">
          {plan.gaps.map((gap) => (
            <li
              key={gap.question}
              data-gap=""
              className="flex flex-col gap-4 rounded-2xl border border-rule bg-surface p-5"
            >
              <h2 className="text-lg font-semibold">{gap.question}</h2>
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-medium text-muted">Sites the answer cited</h3>
                {gap.sites.length === 0 ? (
                  <p className="text-sm text-muted">{GET_FOUND_COPY.noSites}</p>
                ) : (
                  <div role="list" className="flex flex-wrap gap-2">
                    {gap.sites.map((s) => (
                      <span
                        role="listitem"
                        key={s.domain}
                        className="inline-flex min-w-0 items-baseline gap-2 rounded-full border border-rule px-3 py-1 text-sm"
                      >
                        <span className="min-w-0 break-all">{s.domain}</span>
                        <span className="text-xs text-muted">{s.label}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-medium text-muted">What you can do</h3>
                <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
                  {gap.actions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-medium text-muted">On your own site</h3>
                <p className="text-sm">
                  {onSiteLine(site)}{" "}
                  <a href="#on-site" className="underline underline-offset-4">
                    See the checks
                  </a>
                </p>
              </div>
              <Link
                href={topicFeedHref(gap.question)}
                className="inline-flex min-h-11 w-fit items-center text-sm underline underline-offset-4"
              >
                Find people asking about this
              </Link>
            </li>
          ))}
        </ol>
      )}
      <SiteChecksView site={site} />
    </div>
  );
}
