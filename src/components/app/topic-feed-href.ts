import { topicQuery } from "@/server/audit/runs";
import { feedHref, parseFeedParams } from "@/server/store/feed";

/**
 * The Find clients feed for the same topic as a question: its topic word as a search, over every
 * view. A link only: there is no matching model, the feed's own search does the work.
 */
export function topicFeedHref(question: string): string {
  const q = topicQuery(question);
  return feedHref(parseFeedParams({}), { view: "all", ...(q ? { q } : {}) });
}
