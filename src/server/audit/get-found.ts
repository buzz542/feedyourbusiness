import type { AuditReport, PageType } from "./rules";

/**
 * Get found (the founder, 8 Dec 2026): what the latest claimed audit says to fix. For each answered
 * question where the brand was not named, the sites its answer cited (domains only, never the
 * user's own) with their plain page type, and a fixed checklist for the types present. Fixed copy:
 * never written by a model, and never a claim that doing it changes what an AI assistant says.
 */

export const TYPE_LABELS: Readonly<Record<PageType, string>> = {
  community: "community",
  review: "review site",
  roundup: "roundup",
  company: "company site",
  other: "other site",
};

/** One fixed step per kind of page. Company and other sites both point back to your own site. */
export const ACTIONS = {
  community: "Reply in a real thread where people ask this, and say you built it.",
  review: "Ask real customers for honest reviews on review sites. Never reward or filter them.",
  roundup: "Contact the author of a roundup and tell them plainly what your product does.",
  company: "Improve a thin page on your own site so it answers this question in plain words.",
} as const;

const ACTION_OF: Readonly<Record<PageType, keyof typeof ACTIONS>> = {
  community: "community",
  review: "review",
  roundup: "roundup",
  company: "company",
  other: "company",
};
const ORDER: readonly (keyof typeof ACTIONS)[] = ["community", "review", "roundup", "company"];

export interface GetFoundGap {
  question: string;
  sites: { domain: string; type: PageType; label: string }[];
  actions: string[];
}

export interface GetFoundPlan {
  brand: string;
  named: number;
  answered: number;
  runDate: string;
  gaps: GetFoundGap[];
}

export function getFoundPlan(report: AuditReport, ownDomain: string): GetFoundPlan {
  const own = ownDomain.replace(/^www\./, "").toLowerCase();
  const yours = new Set(report.sources.filter((s) => s.isYours).map((s) => s.domain));
  const isOwn = (d: string) => yours.has(d) || d === own || d.endsWith(`.${own}`);
  const gaps = report.perQuestion
    .filter((q) => q.answered && !q.youNamed)
    .map((q): GetFoundGap => {
      const sites = (q.sources ?? [])
        .filter((s) => !isOwn(s.domain))
        .map((s) => ({ domain: s.domain, type: s.type, label: TYPE_LABELS[s.type] }));
      const kinds = new Set(sites.map((s) => ACTION_OF[s.type]));
      if (kinds.size === 0) kinds.add("company");
      return {
        question: q.question,
        sites,
        actions: ORDER.filter((k) => kinds.has(k)).map((k) => ACTIONS[k]),
      };
    });
  return {
    brand: report.brand,
    named: report.brandNamedIn,
    answered: report.answered,
    runDate: report.runDate,
    gaps,
  };
}
