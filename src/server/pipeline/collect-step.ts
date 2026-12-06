import { charLength } from "@/lib/highlight-range";
import { LlmCapError, LlmRefusalError, type SpendCap } from "@/server/llm/llm";
import { hasPersonOrLink, withoutPeopleOrLinks } from "@/server/onboarding/labels";
import type { AuthorHasher } from "@/server/privacy/author-hash";
import { normalizeAuthorKey } from "@/server/privacy/author-hash";
import type { CollectedPost, CollectSource, CollectTerm } from "@/sources/types";
import type { Job } from "./ports";

/**
 * The collect step, docs/PLAN.md 7.3 steps 5 to 9, for one batch of posts from one source for one
 * product: drop what must never reach the model, hash authors at once, drop suppressed authors,
 * skip posts this product already has, classify the rest 20 at a time, store and link the relevant
 * ones, and add the per-term counts. Every part is safe to repeat: a job that runs again skips
 * what it already linked, and its term counts are added once.
 */

/** The rival issues (docs/PLAN.md 8.2); the classification schema (M4) uses the same list. */
export type Issue =
  | "pricing"
  | "reliability"
  | "missing_feature"
  | "support"
  | "usability"
  | "performance"
  | "integration"
  | "other";

export type Category =
  "looking_for_tool" | "pain_point" | "mentions_you" | "mentions_competitor" | "wish";

/** What the model sees for one post: an opaque id, never the author or the link (8.2). */
export interface ClassifyItem {
  id: string;
  source: string;
  community: string | null;
  excerpt: string;
}

/** What a post says about a tool or competitor (docs/PLAN.md 8.2): our paraphrase, never a quote. */
export type RivalIntent = "switching" | "alternative" | "complaint" | "neutral";

export interface RivalLabel {
  issue: Issue;
  sentiment: "negative" | "mixed" | "positive";
  /** True exactly when the intent is "switching" (the database keeps the two in step). */
  switching: boolean;
  /** What the post means for the maker, and how strongly it shows it (0 to 100). */
  intent: RivalIntent;
  intentScore: number;
  summary: string;
}

/** Code-point offsets into the excerpt, from an exact match only. */
export interface Highlight {
  start: number;
  end: number;
}

export interface Label {
  id: string;
  relevance: number;
  category: Category | "not_relevant";
  reason: string;
  highlight: Highlight | null;
  toolMentioned: string | null;
  competitorId: string | null;
  rival: RivalLabel | null;
}

/** The classification port; M4's Haiku classifier implements it (docs/PLAN.md 8.2). */
export interface Classifier {
  /** At most BATCH_SIZE items a call. */
  classify(
    productId: string,
    items: readonly ClassifyItem[],
    options?: { deadlineMs?: number },
  ): Promise<Label[]>;
}

export interface StoredPost {
  source: string;
  externalId: string;
  url: string;
  excerpt: string;
  postedAt: Date;
  authorHash: string;
  community: string | null;
}

export interface PostLabel {
  relevance: number;
  category: Category;
  reason: string;
  highlight: Highlight | null;
  toolMentioned: string | null;
  competitorId: string | null;
  rival: RivalLabel | null;
  /** The search term that found the post, for the per-term view. */
  termId: string | null;
}

export interface TermStat {
  termId: string;
  fetched: number;
  relevant: number;
}

export interface CollectStore {
  /** The hashes on the suppression list for this source (the cheap pre-check before the model). */
  suppressed(source: string, hashes: readonly string[]): Promise<Set<string>>;
  /** External ids from this source already linked to the product. */
  linked(productId: string, source: string, externalIds: readonly string[]): Promise<Set<string>>;
  /** ingest_post: the stored id (new or existing), or null when the author is suppressed. */
  ingest(post: StoredPost, now: Date): Promise<string | null>;
  /** product_posts, on conflict do nothing. */
  link(productId: string, postId: string, label: PostLabel): Promise<void>;
  /** record_term_stats: added once per job. */
  recordTermStats(jobId: string, day: string, source: string, stats: TermStat[]): Promise<void>;
}

/**
 * What one run kept and dropped, counts only (the founder, 26 Nov 2026): each post the source
 * returned is counted once, at the step that dropped it, so we can see why a run stored nothing.
 * No text, author, link or post id ever goes in.
 */
export interface CollectCounts {
  received: number;
  dropped: {
    duplicate: number;
    nsfw: number;
    outsideWindow: number;
    excerpt: number;
    linkHost: number;
    placeholderAuthor: number;
    suppressed: number;
    alreadyLinked: number;
  };
  /** Sent to the model in a batch that came back with labels. */
  classified: number;
  /** Sent, but the model returned no label for it. */
  unlabeled: number;
  notRelevant: number;
  /** Rated below MIN_RELEVANCE, by band. */
  below: { "0-9": number; "10-19": number; "20-29": number; "30-39": number };
  /** A rating that is not a whole number from 0 to 100. */
  outOfRange: number;
  /** Posts (not batches) in batches the model refused, or answered outside the schema. */
  refusedPosts: number;
  invalidPosts: number;
  /** Left for a later run: a spend cap, the model unavailable, or out of time. */
  notClassified: number;
  /** Suppressed after the pre-check: ingest_post refused it. */
  refusedAtIngest: number;
  stored: number;
  /** The run threw before it finished: the counts stop where it did. */
  failed?: true;
}

const band = (relevance: number): keyof CollectCounts["below"] =>
  relevance < 10 ? "0-9" : relevance < 20 ? "10-19" : relevance < 30 ? "20-29" : "30-39";

export const BATCH_SIZE = 20;
/** Posts rated below this are discarded (docs/PLAN.md 2.3.2). */
export const MIN_RELEVANCE = 40;
const MAX_EXCERPT = 280;
const MAX_REASON = 200;
const MAX_TOOL = 60;
const MAX_SUMMARY = 200;
/** Author keys that name nobody: hashing them would give every such post one shared author. */
const PLACEHOLDER_AUTHORS = new Set(["", "[deleted]", "[removed]", "deleted", "removed"]);

type Hashed = Omit<CollectedPost, "authorKey"> & { authorHash: string };

/** Cut to `n` code points, as the database counts (char_length), never inside a surrogate pair. */
const cut = (text: string, n: number) => Array.from(text).slice(0, n).join("");
/** Our own fallback when a reason named a person or a link and nothing else was left (D5). */
const FALLBACK_REASON = "Matches one of your search terms.";
/** One full classifier call with its retry: a batch starts only when this much time is left. */
export const MIN_BATCH_MS = 75_000;
/** Left over after a classifier call's deadline, to store its batch and finish the job. */
export const CLASSIFY_MARGIN_MS = 15_000;

/** The classifier checks its labels; this keeps what reaches the database inside its constraints. */
function toPostLabel(label: Label, category: Category, post: Hashed): PostLabel {
  const h = label.highlight;
  const highlight =
    h &&
    Number.isInteger(h.start) &&
    Number.isInteger(h.end) &&
    h.start >= 0 &&
    h.end > h.start &&
    h.end <= charLength(post.excerpt)
      ? { start: h.start, end: h.end }
      : null;
  // A product or company, never a person (8.2, D5): a handle, an email or a link is dropped here
  // too, whatever the classifier let through, and so is a blank value.
  const tool = cut(label.toolMentioned?.trim() ?? "", MAX_TOOL);
  const toolMentioned = tool && !hasPersonOrLink(tool) ? tool : null;
  const rival =
    label.rival && (toolMentioned || label.competitorId) && !hasPersonOrLink(label.rival.summary)
      ? { ...label.rival, summary: cut(label.rival.summary, MAX_SUMMARY) }
      : null;
  return {
    relevance: label.relevance,
    category,
    reason: cut(withoutPeopleOrLinks(label.reason, MAX_REASON * 2) || FALLBACK_REASON, MAX_REASON),
    highlight,
    toolMentioned,
    competitorId: label.competitorId,
    rival,
    termId: post.termId,
  };
}

function onLinkHost(raw: string, hosts: readonly string[]): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && hosts.includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function createCollectStep(deps: {
  store: CollectStore;
  classifier: Classifier;
  hash: AuthorHasher;
  /** Where the counts line goes, with the counts themselves; the server log by default. */
  log?: (line: string, counts: CollectCounts) => void;
}) {
  const { store, classifier } = deps;
  const log = deps.log ?? ((line: string) => console.info(line));

  return async function process(input: {
    job: Job;
    source: CollectSource;
    posts: readonly CollectedPost[];
    now: Date;
    since: Date;
    /** The terms the run asked about: each is counted, found posts or not, so rotation moves on. */
    terms?: readonly CollectTerm[];
    /** Milliseconds left in the runner's budget; no batch starts without MIN_BATCH_MS of it. */
    timeLeft?: () => number;
  }): Promise<{
    stored: number;
    refused: number;
    capped?: SpendCap;
    /** Batches whose answer never matched the schema: skipped and counted, like refusals. */
    invalid?: number;
    /** The model did not answer: classification stopped; the next run picks the rest up. */
    unavailable?: boolean;
    /** The time budget ran out between batches: the rest is left for a later run. */
    deferred?: boolean;
  }> {
    const { job, source, now, since } = input;
    const productId = job.productId;
    if (!productId) throw new Error("A collect job needs a product");
    const day =
      typeof job.payload.day === "string" ? job.payload.day : now.toISOString().slice(0, 10);

    // Step 5: everything that must never reach the model or the database, then hash at once.
    const counts: CollectCounts = {
      received: input.posts.length,
      dropped: {
        duplicate: 0,
        nsfw: 0,
        outsideWindow: 0,
        excerpt: 0,
        linkHost: 0,
        placeholderAuthor: 0,
        suppressed: 0,
        alreadyLinked: 0,
      },
      classified: 0,
      unlabeled: 0,
      notRelevant: 0,
      below: { "0-9": 0, "10-19": 0, "20-29": 0, "30-39": 0 },
      outOfRange: 0,
      refusedPosts: 0,
      invalidPosts: 0,
      notClassified: 0,
      refusedAtIngest: 0,
      stored: 0,
    };
    const drop = counts.dropped;
    const seen = new Set<string>();
    const hashed: Hashed[] = [];
    for (const { authorKey, ...post } of input.posts) {
      if (seen.has(post.externalId)) {
        drop.duplicate++;
        continue;
      }
      seen.add(post.externalId);
      if (post.nsfw) {
        drop.nsfw++;
        continue;
      }
      // An invalid date never passes the window (NaN compares false both ways).
      if (!(post.postedAt.getTime() > since.getTime())) {
        drop.outsideWindow++;
        continue;
      }
      if (!post.excerpt || post.excerpt.length > MAX_EXCERPT) {
        drop.excerpt++;
        continue;
      }
      if (!onLinkHost(post.url, source.linkHosts)) {
        drop.linkHost++;
        continue;
      }
      if (PLACEHOLDER_AUTHORS.has(normalizeAuthorKey(authorKey))) {
        drop.placeholderAuthor++;
        continue;
      }
      hashed.push({ ...post, authorHash: deps.hash(source.id, authorKey) });
    }
    const suppressed = await store.suppressed(source.id, [
      ...new Set(hashed.map((p) => p.authorHash)),
    ]);
    const allowed = hashed.filter((p) => !suppressed.has(p.authorHash));
    drop.suppressed = hashed.length - allowed.length;

    // Step 6: posts this product already has are skipped; posts stored for another product are not.
    const linked = await store.linked(
      productId,
      source.id,
      allowed.map((p) => p.externalId),
    );
    const todo = allowed.filter((p) => !linked.has(p.externalId));
    drop.alreadyLinked = allowed.length - todo.length;
    let attempted = 0;

    // Steps 7 and 8: classify 20 at a time, keep relevant labels for ids we sent, store and link.
    const kept = new Map<string, number>();
    let stored = 0;
    let refused = 0;
    let capped: SpendCap | undefined;
    let invalid = 0;
    let unavailable = false;
    let deferred = false;
    let finished = false;
    try {
      for (let start = 0; start < todo.length; start += BATCH_SIZE) {
        if (input.timeLeft && input.timeLeft() < MIN_BATCH_MS) {
          deferred = true;
          break;
        }
        const batch = todo.slice(start, start + BATCH_SIZE);
        attempted += batch.length;
        const items: ClassifyItem[] = batch.map((p, i) => ({
          id: String(i),
          source: source.id,
          community: p.community,
          excerpt: p.excerpt,
        }));
        let labels: Label[];
        try {
          // The call ends before the runner's budget does, the SDK's retries included (8.1).
          labels = input.timeLeft
            ? await classifier.classify(productId, items, {
                deadlineMs: input.timeLeft() - CLASSIFY_MARGIN_MS,
              })
            : await classifier.classify(productId, items);
        } catch (error) {
          // A spend cap stops classification: what is stored stays, the rest waits for a later run.
          if (error instanceof LlmCapError) {
            capped = error.cap;
            attempted -= batch.length;
            break;
          }
          // A refusal skips this batch: nothing is linked, so the next run sends it again.
          const name = error instanceof Error ? error.name : "";
          // An answer that never fits the schema skips this batch, like a refusal.
          if (name === "LlmSchemaError") {
            invalid++;
            counts.invalidPosts += batch.length;
            continue;
          }
          // The model did not answer: stop, keep what is stored; tomorrow's window covers the rest.
          if (name === "LlmUnavailableError") {
            unavailable = true;
            attempted -= batch.length;
            break;
          }
          if (!(error instanceof LlmRefusalError)) throw error;
          refused++;
          counts.refusedPosts += batch.length;
          continue;
        }
        const byId = new Map<number, Label>();
        for (const label of labels) {
          const index = /^\d{1,2}$/.test(label.id) ? Number(label.id) : -1;
          if (index >= 0 && index < batch.length && !byId.has(index)) byId.set(index, label);
        }
        counts.classified += batch.length;
        counts.unlabeled += batch.length - byId.size;
        for (const [index, label] of byId) {
          if (label.category === "not_relevant") {
            counts.notRelevant++;
            continue;
          }
          if (!Number.isInteger(label.relevance) || label.relevance < 0 || label.relevance > 100) {
            counts.outOfRange++;
            continue;
          }
          if (label.relevance < MIN_RELEVANCE) {
            counts.below[band(label.relevance)]++;
            continue;
          }
          const post = batch[index]!;
          const postId = await store.ingest(
            {
              source: source.id,
              externalId: post.externalId,
              url: post.url,
              excerpt: post.excerpt,
              postedAt: post.postedAt,
              authorHash: post.authorHash,
              community: post.community,
            },
            now,
          );
          if (!postId) {
            counts.refusedAtIngest++; // suppressed after the pre-check: ingest_post refused it
            continue;
          }
          await store.link(productId, postId, toPostLabel(label, label.category, post));
          stored++;
          if (post.termId) kept.set(post.termId, (kept.get(post.termId) ?? 0) + 1);
        }
      }

      // Step 9 (the budget is settled by the handler): posts fetched and kept, per term, once per job.
      // A post found twice for the same term counts once.
      const fetched = new Map<string, Set<string>>();
      for (const term of input.terms ?? []) fetched.set(term.id, new Set());
      for (const post of input.posts)
        if (post.termId)
          fetched.set(post.termId, (fetched.get(post.termId) ?? new Set()).add(post.externalId));
      const stats = [...fetched].map(([termId, ids]) => ({
        termId,
        fetched: ids.size,
        relevant: kept.get(termId) ?? 0,
      }));
      if (stats.length > 0) await store.recordTermStats(job.id, day, source.id, stats);
      finished = true;
    } finally {
      // Logged even when the run throws: those are the runs whose counts matter most.
      counts.stored = stored;
      counts.notClassified = Math.max(0, todo.length - attempted);
      if (!finished) counts.failed = true;
      // Counts only, with the source and our own job id: never text, an author, a link or a post id.
      log(`[collect] counts ${source.id} ${job.id} ${JSON.stringify(counts)}`, counts);
    }
    return {
      stored,
      refused,
      ...(capped ? { capped } : {}),
      ...(invalid ? { invalid } : {}),
      ...(unavailable ? { unavailable } : {}),
      ...(deferred ? { deferred } : {}),
    };
  };
}
