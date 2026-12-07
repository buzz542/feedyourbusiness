/**
 * The few audit pieces the client forms share with the server views (docs/DESIGN-V2.md 7, P5).
 * No server imports and no state, so the two client bundles (the start form and the questions
 * form) carry only this file, not the audit's server views.
 */

/**
 * The primary action's look on every audit screen: 48 px, full width on a phone. Busy buttons stay
 * mounted with aria-disabled (so focus is not lost), styled here. Kept under a className key so
 * the copy gate reads it as plumbing, not words.
 */
export const AUDIT_ACTION = {
  className:
    "inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink transition-opacity duration-150 hover:opacity-90 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 sm:w-fit",
} as const;

export const SECONDARY_ACTION = {
  className:
    "inline-flex min-h-12 w-full items-center justify-center rounded-full border border-control bg-surface px-6 text-base font-medium transition-colors duration-150 hover:border-ink sm:w-fit",
} as const;

/**
 * The wait, in words, with the real number of questions being asked. No role of its own: it is
 * placed inside a status region that is always mounted, so screen readers announce it.
 */
export function RunningNote({
  questions,
  stalledAfterMinutes,
}: {
  questions: number;
  /** Only on the running page: how long until a run that stopped reads as failed. */
  stalledAfterMinutes?: number;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-3xl border border-rule bg-panel p-6 sm:p-7">
      <p data-live-count="" className="flex items-start gap-3 text-lg font-semibold">
        <span
          aria-hidden="true"
          className="mt-2.5 size-2.5 shrink-0 rounded-full bg-ink motion-safe:animate-pulse"
        />
        {`Claude is answering your ${questions} questions.`}
      </p>
      <p className="leading-relaxed text-muted">
        This takes up to a minute. You can leave this page open, and we also email you the report.
      </p>
      {stalledAfterMinutes ? (
        <p data-live-count="" className="leading-relaxed text-muted">
          {`If the run stops before it finishes, this page says so after ${stalledAfterMinutes} minutes.`}
        </p>
      ) : null}
    </div>
  );
}
