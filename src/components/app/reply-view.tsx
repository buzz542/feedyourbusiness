import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { FeedView } from "@/lib/feed-views";
import type { SourceProgress } from "@/server/pipeline/first-run";
import {
  activeFilterCount,
  clearFiltersHref,
  feedHref,
  type FeedFilter,
  type FeedPage,
  type FeedSource,
} from "@/server/store/feed";
import type { LinkSource } from "@/sources/types";
import { SourceProblems } from "./feed-error";
import type { CardCustomerMark } from "./customer-mark";
import { FeedKeyboard } from "./feed-keyboard";
import { FilterBar } from "./filter-bar";
import { FirstRunProgress } from "./first-run-progress";
import { PostCard } from "./post-card";
import type { MarkOpened, SetPostState } from "./post-actions";
import type { ExistingDraft, MarkReplySent, SuggestReply } from "./reply-draft";
import type { MarkCustomer, UnmarkCustomer } from "./results-controls";
import { SearchLinksPanel } from "./search-links-panel";
import { VIEW_LABELS } from "./view-labels";

/** What each view holds, under its heading. */
const VIEW_INTROS: Record<FeedView, string> = {
  today:
    "Conversations worth a closer look: what we found in the last 24 hours that you have not replied to or hidden.",
  all: "Every conversation we still hold for you, except the ones you hid.",
  saved: "Conversations you saved to come back to.",
  replied: "Conversations you marked as replied.",
  hidden: "Conversations you hid. Press Hide again on one to bring it back.",
};

/** What to do next when a view is empty (docs/PLAN.md 4.9; the founder's brief, 27 Nov 2026). */
const EMPTY: Record<FeedView, { title: string; body: string; review?: true }> = {
  today: {
    title: "Nothing new today.",
    body: "New conversations arrive each morning. Look through All conversations, check that your product description clearly explains the problem you solve, or run the searches below.",
    review: true,
  },
  all: {
    title: "No conversations to show yet.",
    body: "Check that your product description clearly explains the problem you solve. You can also try a lower minimum match, or run the searches below.",
    review: true,
  },
  saved: {
    title: "Your saved conversations will appear here.",
    body: "Press Save on a conversation, or s, to keep it here for later.",
  },
  replied: {
    title: "Conversations you mark as replied will appear here.",
    body: "After you reply, press I replied, or r, and it moves here.",
  },
  hidden: {
    title: "Conversations you hide will appear here.",
    body: "They wait here until they are deleted, in case you want one back.",
  },
};

/**
 * The Reply tab's main column (docs/PLAN.md 4.4): the view's heading, filters across the top with
 * their count, the cards, Load more and the search links. The views themselves are in the frame's
 * side panel or tab bar (app-frame.tsx). The page loads the data; this only renders it.
 */
export function ReplyView({
  filter,
  defaultMin,
  feed,
  now,
  rivals,
  sources,
  terms,
  subreddits,
  links,
  firstRun,
  firstRunStartedAt = null,
  sourceProblems = [],
  setState,
  markOpened,
  drafts = {},
  suggest,
  markSent,
  customers = {},
  markCustomer,
  unmarkCustomer,
}: {
  filter: FeedFilter;
  defaultMin: number;
  feed: FeedPage;
  now: Date;
  rivals: readonly { id: string; name: string }[];
  /** Collect sources switched on now, for the source filter. */
  sources: readonly FeedSource[];
  terms: readonly string[];
  subreddits: readonly string[];
  links: readonly LinkSource[];
  /** The first run's progress while it runs, otherwise null. */
  firstRun: readonly SourceProgress[] | null;
  /** When the first run started (ISO), for its timer. */
  firstRunStartedAt?: string | null;
  /** Enabled sources whose last collect run failed (integration errors), shown above the feed. */
  sourceProblems?: readonly string[];
  setState: SetPostState;
  /** Records the user's first opened conversation (first_conversation_opened). */
  markOpened?: MarkOpened;
  /** The latest suggested reply per card id. */
  drafts?: Readonly<Record<string, ExistingDraft>>;
  suggest?: SuggestReply;
  markSent?: MarkReplySent;
  /** The user's customer mark per card id. */
  customers?: Readonly<Record<string, CardCustomerMark>>;
  markCustomer?: MarkCustomer;
  unmarkCustomer?: UnmarkCustomer;
}) {
  const rivalNames = new Map(rivals.map((c) => [c.id, c.name]));
  const filtered = activeFilterCount(filter, defaultMin) > 0;
  const empty = EMPTY[filter.view];

  // While the first collection runs, every post is held back and shown together when it is done
  // (the founder, 3 Dec 2026), with a meter and a timer in the meantime.
  if (firstRun)
    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="font-serif text-3xl tracking-tight">{VIEW_LABELS[filter.view]}</h1>
          <p className="text-sm text-muted">{VIEW_INTROS[filter.view]}</p>
        </header>
        <FirstRunProgress progress={firstRun} startedAt={firstRunStartedAt} now={now} />
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      <FeedKeyboard />
      <header className="flex flex-col gap-1">
        <h1 className="font-serif text-3xl tracking-tight">{VIEW_LABELS[filter.view]}</h1>
        <p className="text-sm text-muted">{VIEW_INTROS[filter.view]}</p>
      </header>
      <SourceProblems sources={sourceProblems} />
      <FilterBar filter={filter} defaultMin={defaultMin} rivals={rivals} sources={sources} />
      {feed.items.length === 0 ? (
        filtered ? (
          <EmptyState
            title="No conversations match these filters."
            action={
              <Link href={clearFiltersHref(filter)} className={buttonClass("secondary")}>
                Clear filters
              </Link>
            }
          >
            Try fewer filters, or a lower minimum match.
          </EmptyState>
        ) : (
          <EmptyState
            title={empty.title}
            action={
              empty.review ? (
                <Link href="/app/product" className={buttonClass("secondary")}>
                  Review product
                </Link>
              ) : undefined
            }
          >
            {empty.body}
          </EmptyState>
        )
      ) : (
        <>
          <p className="-mb-2 text-sm text-muted">
            <span className="font-medium text-ink tabular-nums">{feed.total}</span>{" "}
            {feed.total === 1 ? "conversation" : "conversations"}
            {filtered ? (feed.total === 1 ? " matches these filters" : " match these filters") : ""}
            , newest first.
          </p>
          <ol className="flex flex-col gap-4">
            {feed.items.map((item) => (
              <li
                key={item.id}
                id={`post-${item.id}`}
                data-feed-card
                tabIndex={-1}
                className="rounded-2xl [contain-intrinsic-size:auto_16rem] [content-visibility:auto] focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-accent"
              >
                <PostCard
                  item={item}
                  now={now}
                  rivalName={item.competitorId ? rivalNames.get(item.competitorId) : null}
                  setState={setState}
                  markOpened={markOpened}
                  draft={drafts[item.id] ?? null}
                  suggest={suggest}
                  markSent={markSent}
                  customer={customers[item.id] ?? null}
                  markCustomer={markCustomer}
                  unmarkCustomer={unmarkCustomer}
                />
              </li>
            ))}
          </ol>
        </>
      )}
      {feed.hasMore ? (
        <div className="flex flex-col items-center gap-2 text-sm text-muted">
          <p>
            Showing <span className="tabular-nums">{feed.items.length}</span> of{" "}
            <span className="tabular-nums">{feed.total}</span>
          </p>
          <Link
            href={feedHref(filter, { page: filter.page + 1 })}
            className={buttonClass("secondary")}
            scroll={false}
          >
            Load more
          </Link>
        </div>
      ) : null}
      <SearchLinksPanel terms={terms} subreddits={subreddits} sources={links} />
      <Link
        href="/app/get-found"
        className="inline-flex min-h-11 w-fit items-center text-sm text-muted underline underline-offset-4"
      >
        How AI answers name your product
      </Link>
    </div>
  );
}
