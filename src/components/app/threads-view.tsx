import type { ThreadsView } from "@/server/threads/google-threads";
import { googleSearchText } from "@/sources/reddit-google";

/**
 * Reddit threads Google ranks for the product's searches (the founder, 13 Dec 2026). A plain view
 * of what the page loaded. Each thread links to Reddit and to the community's rules, both opened by
 * the user in their own browser. Nothing here posts or replies.
 */

/** The community's rules page, built from the thread's own link (no host of our own). */
export function threadRulesHref(url: string): string | null {
  const i = url.indexOf("/comments/");
  return i > 0 ? `${url.slice(0, i)}/about/rules` : null;
}

export const THREADS_COPY = {
  title: "Threads Google ranks for your buyers",
  intro:
    "People who search Google for advice often land on these Reddit threads, and AI answers can cite threads like them. A helpful reply that says you built your product keeps being read for a long time. You reply yourself, in your own words.",
  daily: "We check Google once a day for each of your first five search terms.",
  off: "This is not switched on yet.",
  noTerms: "Add search terms to your product first, and we will look for the threads Google ranks.",
  failed: "We could not search Google just now. Try again later.",
  none: "Google ranks no Reddit thread in its top 10 for this search today.",
  groupFailed: "This search did not work today. It is tried again tomorrow.",
} as const;

export function ThreadsPage({ view }: { view: ThreadsView }) {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="font-serif text-3xl tracking-tight">{THREADS_COPY.title}</h1>
        <p className="max-w-2xl leading-relaxed text-muted">{THREADS_COPY.intro}</p>
        <p className="text-sm text-muted">{THREADS_COPY.daily}</p>
      </header>
      {view.kind === "off" ? <p>{THREADS_COPY.off}</p> : null}
      {view.kind === "no_terms" ? <p>{THREADS_COPY.noTerms}</p> : null}
      {view.kind === "failed" ? <p role="status">{THREADS_COPY.failed}</p> : null}
      {view.kind === "ready"
        ? view.groups.map((group) => (
            <section key={group.term} data-thread-group="" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">
                <span className="text-muted">Google: </span>
                {googleSearchText(group.term)}
              </h2>
              {group.failed ? (
                <p className="text-sm text-muted">{THREADS_COPY.groupFailed}</p>
              ) : group.threads.length === 0 ? (
                <p className="text-sm text-muted">{THREADS_COPY.none}</p>
              ) : (
                <ol className="flex flex-col gap-3">
                  {group.threads.map((t) => {
                    const rules = threadRulesHref(t.url);
                    return (
                      <li
                        key={t.url}
                        data-thread=""
                        className="flex flex-col gap-2 rounded-2xl border border-rule bg-surface p-4"
                      >
                        <p className="flex flex-wrap items-baseline gap-x-3 text-sm text-muted">
                          <span className="font-semibold text-ink">#{t.position} on Google</span>
                          <span>{t.community}</span>
                        </p>
                        <p className="font-medium">{t.title}</p>
                        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                          <a
                            href={t.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium underline underline-offset-4"
                          >
                            Open on Reddit
                            <span className="sr-only"> (opens in a new tab)</span>
                          </a>
                          {rules ? (
                            <a
                              href={rules}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-muted underline underline-offset-4"
                            >
                              Check {t.community}&apos;s rules first
                              <span className="sr-only"> (opens in a new tab)</span>
                            </a>
                          ) : null}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          ))
        : null}
    </div>
  );
}
