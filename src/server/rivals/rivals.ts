import { z } from "zod";

/**
 * The Rivals tab's data rules (the founder's brief, 6 Dec 2026). Pure: the filters in the URL, our
 * labels for each intent, and the card as the tab shows it. A card carries our own labels and
 * paraphrase and a link; never the post's words, and never an author (D5).
 */

export const RIVAL_INTENTS = ["switching", "alternative", "complaint", "neutral"] as const;
export type RivalIntentName = (typeof RIVAL_INTENTS)[number];

export const INTENT_LABELS: Record<RivalIntentName, string> = {
  switching: "Wants to leave",
  alternative: "Looking at alternatives",
  complaint: "Complaining",
  neutral: "Mentions it",
};

/** What the person marking a label wrong can say it should be. */
export const CORRECTIONS = [...RIVAL_INTENTS, "not_about_rival"] as const;
export type Correction = (typeof CORRECTIONS)[number];
export const CORRECTION_LABELS: Record<Correction, string> = {
  ...INTENT_LABELS,
  not_about_rival: "Not about this rival",
};

export const ISSUE_LABELS: Record<string, string> = {
  pricing: "Pricing",
  reliability: "Reliability",
  missing_feature: "Missing feature",
  support: "Support",
  usability: "Usability",
  performance: "Performance",
  integration: "Integrations",
  other: "Other",
};

const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);

const Params = z.object({
  rival: z.uuid().optional().catch(undefined),
  intent: z.enum(RIVAL_INTENTS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10).catch(1),
});
export type RivalFilter = z.infer<typeof Params>;

export const RIVAL_PAGE_SIZE = 30;

export function parseRivalParams(
  search: Readonly<Record<string, string | string[] | undefined>>,
): RivalFilter {
  return Params.parse({
    rival: one(search.rival),
    intent: one(search.intent),
    page: one(search.page) ?? 1,
  });
}

/** The tab's address for the filter with some fields changed; defaults are left out. */
export function rivalHref(filter: RivalFilter, change: Partial<RivalFilter> = {}): string {
  const next = { ...filter, page: 1, ...change };
  const q = new URLSearchParams();
  if (next.rival) q.set("rival", next.rival);
  if (next.intent) q.set("intent", next.intent);
  if (next.page > 1) q.set("page", String(next.page));
  const text = q.toString();
  return text ? `/app/rivals?${text}` : "/app/rivals";
}

export interface RivalCard {
  id: string;
  competitorId: string | null;
  /** Null on cards labeled before intents existed. */
  intent: RivalIntentName | null;
  score: number | null;
  issue: string | null;
  summary: string | null;
  source: string;
  community: string | null;
  url: string;
  postedAt: string;
  /** What the user said it should be, when they marked the label wrong. */
  marked: Correction | null;
}

export type RivalRow = {
  id: string;
  competitor_id: string | null;
  rival_intent: string | null;
  rival_intent_score: number | null;
  rival_issue: string | null;
  rival_summary: string | null;
  switching: boolean;
  source: string;
  community: string | null;
  url: string;
  posted_at: string;
};

export const RIVAL_COLUMNS =
  "id, competitor_id, rival_intent, rival_intent_score, rival_issue, rival_summary, switching, source, community, url, posted_at";

const isIntent = (v: string | null): v is RivalIntentName =>
  (RIVAL_INTENTS as readonly string[]).includes(v ?? "");

export function toRivalCard(r: RivalRow, marked: Correction | null): RivalCard {
  // A label made before intents existed still says whether the author was switching.
  const intent = isIntent(r.rival_intent) ? r.rival_intent : r.switching ? "switching" : null;
  return {
    id: r.id,
    competitorId: r.competitor_id,
    intent,
    score: r.rival_intent_score,
    issue: r.rival_issue,
    summary: r.rival_summary,
    source: r.source,
    community: r.community,
    url: r.url,
    postedAt: r.posted_at,
    marked,
  };
}
