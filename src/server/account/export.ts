/**
 * The account export (docs/PLAN.md 4.7, 10.7): everything the user owns, as JSON. Feed items are
 * links with their source, community, age, labels and our own one-line reasons, never post
 * excerpts (2.3.14), so the retention promise holds outside the database too. Every field is
 * copied by name from an allowlist, so a column added later never leaks into an export.
 */

export interface ExportSource {
  email: string | null;
  profile: Record<string, unknown> | null;
  product: Record<string, unknown> | null;
  terms: Array<Record<string, unknown>>;
  competitors: Array<Record<string, unknown>>;
  feed: Array<Record<string, unknown>>;
  /** The user's own analytics events (12.6): names, our typed props and times. */
  events?: Array<Record<string, unknown>>;
  /** Suggested replies and what the user posted (the founder, 6 Dec 2026). */
  replyDrafts?: Array<Record<string, unknown>>;
  /** Tracked links with their click totals, and the customers the user marked (6 Dec 2026). */
  trackedLinks?: Array<Record<string, unknown>>;
  customerMarks?: Array<Record<string, unknown>>;
  /** Free AI audits the user claimed into the account (docs/PAID-FIX.md F1). */
  aiAudits?: Array<Record<string, unknown>>;
  /** The weekly check history of those audits (G5): counts and brand names only. */
  aiAuditRuns?: Array<Record<string, unknown>>;
}

export const EVENT_FIELDS = ["name", "props", "at"] as const;

/** The user's suggested replies and the text they say they posted. */
export const REPLY_DRAFT_FIELDS = [
  "platform",
  "draft_text",
  "final_text",
  "status",
  "created_at",
  "sent_at",
] as const;

/** A tracked link and its totals: no visitor data exists to export. */
export const TRACKED_LINK_FIELDS = [
  "code",
  "destination",
  "platform",
  "label",
  "created_at",
  "clicks",
] as const;

/** A customer mark: when, the revenue if given, and nothing about the customer. */
export const CUSTOMER_MARK_FIELDS = ["created_at", "revenue_minor", "currency"] as const;

/** A claimed audit: the site, the questions and the report. No token and no internal ids. */
export const AI_AUDIT_FIELDS = [
  "domain",
  "url",
  "brand",
  "questions",
  "result",
  "run_at",
  "claimed_at",
] as const;

/** One run of a claimed audit: when, why, and the counts. No ids and no queue bookkeeping. */
export const AI_AUDIT_RUN_FIELDS = [
  "run_at",
  "trigger",
  "questions_asked",
  "questions_where_named",
  "brand_counts",
  "per_question",
] as const;

export const PROFILE_FIELDS = [
  "created_at",
  "terms_accepted_at",
  "email_daily",
  "email_weekly",
  "marketing_opt_in",
  "plan",
  "subscription_status",
  "trial_end",
  "current_period_end",
  "cancel_at_period_end",
  "service_consent_at",
] as const;

export const PRODUCT_FIELDS = [
  "name",
  "url",
  "one_liner",
  "description",
  "audience",
  "status",
  "relevance_threshold",
  "subreddits",
  "confirmed_at",
  "created_at",
] as const;

export const TERM_FIELDS = ["term", "intent", "active", "created_at"] as const;
export const COMPETITOR_FIELDS = ["name", "domain", "aliases", "origin", "created_at"] as const;

/** Links and labels only: no excerpt and no highlight, which would point into one. */
export const FEED_FIELDS = [
  "url",
  "source",
  "community",
  "posted_at",
  "created_at",
  "state",
  "relevance",
  "category",
  "reason",
  "tool_mentioned",
  "switching",
  "rival_issue",
  "rival_sentiment",
] as const;

function pick(row: Record<string, unknown> | null, fields: readonly string[]) {
  if (!row) return null;
  return Object.fromEntries(fields.map((f) => [f, row[f] ?? null]));
}

export interface AccountExport {
  exported_at: string;
  about: string;
  account: Record<string, unknown>;
  product: Record<string, unknown> | null;
  search_terms: Array<Record<string, unknown>>;
  competitors: Array<Record<string, unknown>>;
  feed: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
  reply_drafts: Array<Record<string, unknown>>;
  tracked_links: Array<Record<string, unknown>>;
  customer_marks: Array<Record<string, unknown>>;
  ai_audits: Array<Record<string, unknown>>;
  ai_audit_runs: Array<Record<string, unknown>>;
}

export function buildAccountExport(source: ExportSource, now: Date): AccountExport {
  return {
    exported_at: now.toISOString(),
    about:
      "Your FeedYourBusiness data. Feed items are links to public posts with our labels; post text is " +
      "not included. Reply drafts are the suggestions we wrote for you and what you told us you posted.",
    account: { email: source.email, ...pick(source.profile, PROFILE_FIELDS) },
    product: pick(source.product, PRODUCT_FIELDS),
    search_terms: source.terms.map((r) => pick(r, TERM_FIELDS)!),
    competitors: source.competitors.map((r) => pick(r, COMPETITOR_FIELDS)!),
    feed: source.feed.map((r) => pick(r, FEED_FIELDS)!),
    events: (source.events ?? []).map((r) => pick(r, EVENT_FIELDS)!),
    reply_drafts: (source.replyDrafts ?? []).map((r) => pick(r, REPLY_DRAFT_FIELDS)!),
    tracked_links: (source.trackedLinks ?? []).map((r) => pick(r, TRACKED_LINK_FIELDS)!),
    customer_marks: (source.customerMarks ?? []).map((r) => pick(r, CUSTOMER_MARK_FIELDS)!),
    ai_audits: (source.aiAudits ?? []).map((r) => pick(r, AI_AUDIT_FIELDS)!),
    ai_audit_runs: (source.aiAuditRuns ?? []).map((r) => pick(r, AI_AUDIT_RUN_FIELDS)!),
  };
}
