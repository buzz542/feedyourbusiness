import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ExternalIcon } from "@/components/ui/icons";
import { SOURCE_LABELS } from "@/server/reply/tips";
import {
  INTENT_LABELS,
  ISSUE_LABELS,
  RIVAL_INTENTS,
  rivalHref,
  type RivalCard,
  type RivalFilter,
  type RivalIntentName,
} from "@/server/rivals/rivals";
import { age } from "./post-card-parts";
import {
  SwitchAlertsToggle,
  WrongLabel,
  type MarkRivalWrong,
  type SetSwitchAlerts,
} from "./rival-controls";

/**
 * The Rivals tab (the founder's brief, 6 Dec 2026): who is leaving, comparing or complaining about
 * the user's competitors. Each card shows our labels, our one-line paraphrase and a link to the
 * conversation. It never shows the post's words or an author (docs/PLAN.md 2.3), and "Say you built
 * it." stays on every reply surface.
 */

const Pill = ({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) => (
  <Link
    href={href}
    aria-current={on ? "true" : undefined}
    className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium ${
      on ? "border-ink bg-selected text-ink" : "border-control text-muted hover:text-ink"
    }`}
  >
    {children}
  </Link>
);

export function RivalsView({
  filter,
  cards,
  hasMore,
  counts,
  rivals,
  switchAlerts,
  now,
  mark,
  setAlerts,
}: {
  filter: RivalFilter;
  cards: readonly RivalCard[];
  hasMore: boolean;
  counts: Record<RivalIntentName, number>;
  rivals: readonly { id: string; name: string }[];
  switchAlerts: boolean;
  now: Date;
  mark: MarkRivalWrong;
  setAlerts: SetSwitchAlerts;
}) {
  const names = new Map(rivals.map((r) => [r.id, r.name]));
  const total = RIVAL_INTENTS.reduce((n, i) => n + counts[i], 0);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-ink">
          Rivals{" "}
          <span className="align-middle rounded-full border border-rule px-2 py-0.5 text-xs font-normal text-muted">
            Included
          </span>
        </h1>
        <p className="max-w-prose text-muted">
          Posts about your competitors, sorted by what the writer seems to want. The labels are our
          best reading, so tell us when one is wrong.
        </p>
      </header>

      <SwitchAlertsToggle initial={switchAlerts} set={setAlerts} />

      {rivals.length > 0 ? (
        <nav aria-label="Competitor" className="flex flex-wrap gap-2">
          <Pill href={rivalHref(filter, { rival: undefined })} on={!filter.rival}>
            All competitors
          </Pill>
          {rivals.map((r) => (
            <Pill key={r.id} href={rivalHref(filter, { rival: r.id })} on={filter.rival === r.id}>
              {r.name}
            </Pill>
          ))}
        </nav>
      ) : null}

      <nav aria-label="What they want" className="flex flex-wrap gap-2">
        <Pill href={rivalHref(filter, { intent: undefined })} on={!filter.intent}>
          Everything <span className="tabular-nums text-muted">{total}</span>
        </Pill>
        {RIVAL_INTENTS.map((intent) => (
          <Pill key={intent} href={rivalHref(filter, { intent })} on={filter.intent === intent}>
            {INTENT_LABELS[intent]}{" "}
            <span className="tabular-nums text-muted">{counts[intent]}</span>
          </Pill>
        ))}
      </nav>

      {cards.length === 0 ? (
        <EmptyState title="Nothing here yet">
          {rivals.length === 0
            ? "Add the competitors you care about on your Product page, and posts that mention them show up here."
            : "When a post mentions one of your competitors, it shows up here with what the writer seems to want."}
        </EmptyState>
      ) : (
        <ol className="flex flex-col gap-4">
          {cards.map((card) => {
            const rival = (card.competitorId && names.get(card.competitorId)) || "A rival";
            const source = SOURCE_LABELS[card.source] ?? card.source;
            return (
              <li
                key={card.id}
                id={`post-${card.id}`}
                className="flex flex-col gap-3 rounded-2xl border border-rule bg-surface p-5 sm:p-6"
              >
                <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted">
                  <p className="min-w-0 truncate">
                    <span className="font-medium text-ink">{source}</span>
                    {card.community && card.community !== source ? ` · ${card.community}` : null}
                    {" · "}
                    <time dateTime={card.postedAt}>{age(card.postedAt, now)} ago</time>
                  </p>
                </header>
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium text-ink">{rival}</span>
                  {card.intent ? (
                    <Chip tone={card.intent === "switching" ? "accent" : "default"}>
                      {INTENT_LABELS[card.intent]}
                      {card.score !== null ? (
                        <span className="tabular-nums">, {card.score}% sure</span>
                      ) : null}
                    </Chip>
                  ) : null}
                  {card.issue ? <Chip>{ISSUE_LABELS[card.issue] ?? card.issue}</Chip> : null}
                </p>
                {card.summary ? <p className="max-w-prose text-ink">{card.summary}</p> : null}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <a
                    href={card.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonClass("primary", "px-3 sm:px-4")}
                  >
                    View conversation
                    <ExternalIcon size={14} />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  <span className="font-medium text-ink">Say you built it.</span>
                </div>
                <WrongLabel id={card.id} current={card.intent} marked={card.marked} mark={mark} />
              </li>
            );
          })}
        </ol>
      )}

      {hasMore ? (
        <p className="text-center">
          <Link
            href={rivalHref(filter, { page: filter.page + 1 })}
            className={buttonClass("secondary")}
          >
            Load more
          </Link>
        </p>
      ) : null}
    </div>
  );
}
