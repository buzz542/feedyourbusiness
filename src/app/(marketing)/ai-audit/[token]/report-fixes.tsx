import { CopyPromptButton } from "@/components/app/copy-prompt-button";
import { fixPrompt } from "@/server/audit/fix-prompt";
import type { Impact, PublicFixes } from "@/server/audit/fixes";
import type { Waiting } from "@/server/audit/leads";
import { UnlockLink } from "./unlock-link";

/**
 * The fix list and the conversations teaser of the free report (the founder's brief, 10 Dec 2026).
 * Plain views over data the page computed on the server. The locked fixes arrive as title and
 * impact only (publicFixes), so their steps are never in the HTML: the grey bars under each are
 * shapes drawn here, not hidden text.
 */

const IMPACT_LABEL: Readonly<Record<Impact, string>> = {
  high: "High impact",
  medium: "Medium impact",
  low: "Low impact",
};

/** The one accent (scores and alerts) marks high impact; the rest stay quiet. */
const IMPACT_BADGE = {
  high: { className: "rounded-full bg-negative px-2.5 py-0.5 text-xs font-semibold text-paper" },
  medium: { className: "rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold" },
  low: { className: "rounded-full border border-control px-2.5 py-0.5 text-xs text-muted" },
} as const;

export const UNLOCK = {
  className:
    "inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink hover:opacity-90 sm:w-fit",
} as const;

function ImpactBadge({ impact }: { impact: Impact }) {
  return <span {...IMPACT_BADGE[impact]}>{IMPACT_LABEL[impact]}</span>;
}

/** Placeholder lines where a locked fix's steps would be: shapes only, no text. */
function LockedLines() {
  return (
    <span aria-hidden="true" data-locked-shape="" className="flex flex-col gap-2 pt-1">
      <span className="h-2.5 w-11/12 rounded-full bg-selected" />
      <span className="h-2.5 w-3/4 rounded-full bg-selected" />
      <span className="h-2.5 w-1/2 rounded-full bg-selected" />
    </span>
  );
}

export function FixesView({
  fixes,
  site,
  unlockHref,
  unlockLabel,
  priceLine,
}: {
  fixes: PublicFixes;
  /** Whether the own-site checks ran: "unreachable" adds a line saying site fixes are missing. */
  site: "checked" | "unreachable";
  unlockHref: string;
  unlockLabel: string;
  priceLine: string;
}) {
  const total = (fixes.sample ? 1 : 0) + fixes.locked.length;
  return (
    <section aria-labelledby="audit-fixes" data-audit-fixes="" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 id="audit-fixes" className="text-2xl tracking-tight sm:text-3xl">
          What to fix
        </h2>
        <p className="leading-relaxed text-muted">
          {total === 0
            ? "We found nothing to fix in your site's basics or your answers this time."
            : `${total} ${total === 1 ? "fix" : "fixes"} from your answers and your site's basics, ranked by impact.`}
        </p>
        <p className="text-sm leading-relaxed text-muted">
          Impact is our own rule of thumb. No fix can promise that an AI assistant will name you.
        </p>
        {site === "unreachable" ? (
          <p className="text-sm leading-relaxed text-muted">
            We could not check your site just now, so this list has no site fixes.
          </p>
        ) : null}
      </div>

      {fixes.sample ? (
        <article
          data-sample-fix=""
          className="flex flex-col gap-4 rounded-3xl border-2 border-ink bg-surface p-6"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold tracking-[0.14em] uppercase">
              Sample fix, in full
            </span>
            <ImpactBadge impact={fixes.sample.impact} />
          </div>
          <h3 className="text-xl tracking-tight">{fixes.sample.title}</h3>
          <ol className="flex list-decimal flex-col gap-2 pl-5 leading-relaxed">
            {fixes.sample.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div>
            <CopyPromptButton prompt={fixPrompt(fixes.sample, null)} />
          </div>
        </article>
      ) : null}

      {fixes.locked.length > 0 ? (
        <div className="flex flex-col gap-4">
          <h3 className="text-xl tracking-tight">
            {`${fixes.locked.length} ${fixes.locked.length === 1 ? "fix" : "fixes"} in your trial`}
          </h3>
          <ol
            data-locked-fixes=""
            className="flex flex-col divide-y divide-rule border-y border-rule"
          >
            {fixes.locked.map((fix) => (
              <li key={fix.id} className="flex flex-col gap-2 py-4">
                <span className="flex flex-wrap items-center gap-2">
                  <ImpactBadge impact={fix.impact} />
                  <span className="text-sm text-muted">Steps in your trial</span>
                </span>
                <span className="font-medium">{fix.title}</span>
                <LockedLines />
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-3">
            <UnlockLink href={unlockHref} placement="locked" className={UNLOCK.className}>
              {unlockLabel}
            </UnlockLink>
            <p className="text-sm text-muted">{priceLine}</p>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** While the own-site checks run, the section says so: the report's third step, for real. */
export function FixesPending() {
  return (
    <section aria-labelledby="audit-fixes" className="flex flex-col gap-4" aria-busy="true">
      <h2 id="audit-fixes" className="text-2xl tracking-tight sm:text-3xl">
        What to fix
      </h2>
      <p role="status" className="flex items-center gap-3 leading-relaxed text-muted">
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 rounded-full bg-ink motion-safe:animate-pulse"
        />
        Checking your site&apos;s basics.
      </p>
    </section>
  );
}

/**
 * The count from a quick search, and two shapes where posts would be. No post text, author or link
 * reaches the page: the search asked for a count only (leads.ts).
 */
export function WaitingView({ waiting }: { waiting: Waiting | null }) {
  if (!waiting) return null;
  return (
    <section aria-labelledby="audit-waiting" className="flex flex-col gap-4">
      <h2 id="audit-waiting" className="text-2xl tracking-tight sm:text-3xl">
        Recent mentions on {waiting.platform}
      </h2>
      <p className="leading-relaxed">
        {`A quick search found ${waiting.count} ${waiting.count === 1 ? "mention" : "mentions"} on ${waiting.platform} in the last 30 days of brands the answers named: ${waiting.terms.join(", ")}.`}
      </p>
      <p className="text-sm leading-relaxed text-muted">
        We have not checked them for fit. Your trial starts the full feed, read and rated for your
        product, from more places.
      </p>
      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            data-waiting-shape=""
            className="flex flex-col gap-3 rounded-2xl border border-rule bg-surface p-5"
          >
            <span className="text-sm font-medium">{waiting.platform}</span>
            <span className="h-2.5 w-11/12 rounded-full bg-selected blur-[1px]" />
            <span className="h-2.5 w-4/5 rounded-full bg-selected blur-[1px]" />
            <span className="h-2.5 w-2/5 rounded-full bg-selected blur-[1px]" />
          </div>
        ))}
      </div>
    </section>
  );
}
