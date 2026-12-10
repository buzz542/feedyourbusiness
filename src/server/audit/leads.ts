import type { AuditReport } from "./rules";

/**
 * "Conversations waiting" on the free report (the founder's brief, 10 Dec 2026): a count of recent
 * public posts that mention the brands the AI named for the visitor's buyer questions, from a quick
 * search. Only free sources a visitor without an account may trigger: Hacker News through its
 * official search API (Bluesky search needs our signed-in account, whose session limits the paid
 * feed depends on; Reddit and X cost money per call). The search asks for no posts at all, only a
 * count (`countRecentMentions`), so nothing about a post or its author reaches us or the browser,
 * and nothing is stored.
 */

export const WAITING_DAYS = 30;
export const WAITING_PLATFORM = "Hacker News";

export interface Waiting {
  count: number;
  platform: typeof WAITING_PLATFORM;
  /** The brands searched, our own labels from the report. */
  terms: string[];
}

/** Up to 3 brands the answers named other than the visitor's, most named first. */
export function waitingTerms(report: AuditReport): string[] {
  return report.brands
    .filter((b) => !b.isYou && b.answers > 0 && b.name.trim().length >= 3)
    .sort((a, b) => b.answers - a.answers)
    .slice(0, 3)
    .map((b) => b.name.trim());
}

export async function conversationsWaiting(
  report: AuditReport,
  count: (terms: string[], since: Date) => Promise<{ count: number; terms: string[] } | null>,
  now: Date,
): Promise<Waiting | null> {
  const terms = waitingTerms(report);
  if (terms.length === 0) return null;
  const since = new Date(now.getTime() - WAITING_DAYS * 86_400_000);
  const found = await count(terms, since).catch(() => null);
  return found ? { count: found.count, platform: WAITING_PLATFORM, terms: found.terms } : null;
}
