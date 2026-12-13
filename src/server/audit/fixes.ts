import { getFoundPlan } from "./get-found";
import type { AuditReport } from "./rules";
import type { SiteCheckId, SiteCheckOutcome } from "./site-check-copy";

/**
 * The fix list on the free report (the founder's brief, 10 Dec 2026). Every fix is fixed copy from
 * what the audit already holds: the own-site checks (site-check.ts) and the answered questions that
 * did not name the brand (get-found.ts). No model writes a fix, and no fix promises that doing it
 * changes what an AI assistant says.
 *
 * The visitor without an account sees only the title and impact of each fix (`publicFixes`). The rest's steps never leave the server: the page is given the output of
 * `publicFixes`, never the full list.
 */

export type Impact = "high" | "medium" | "low";

export interface Fix {
  id: string;
  title: string;
  impact: Impact;
  steps: string[];
}

export interface LockedFix {
  id: string;
  title: string;
  impact: Impact;
}

export interface PublicFixes {
  sample: Fix | null;
  locked: LockedFix[];
}

/** The share of answered questions whose answer named the brand, out of 100 (rounded). */
export function visibilityScore(report: AuditReport): number {
  return report.answered > 0 ? Math.round((100 * report.brandNamedIn) / report.answered) : 0;
}

/** A failing check, said as the problem. */
export const SITE_ISSUE_TITLES: Readonly<Record<SiteCheckId, string>> = {
  indexable: "Search engines may be told not to index your home page",
  canonical: "Your home page does not name its canonical address",
  title: "Your page title is too short or too long",
  description: "Your meta description is missing, too short or too long",
  h1: "Your home page does not have exactly one main heading",
  sitemap: "Search engines cannot find your sitemap",
  structured: "Your home page has no structured data",
  plain_text: "Your page text is not in the HTML your server sends",
  pricing: "No pricing or what-it-does page could be reached",
};

/**
 * Our own rule of thumb, not a search engine's: a page search engines may not index, or whose text
 * they cannot read, matters most; finding and describing the site next; the rest after.
 */
const SITE_IMPACT: Readonly<Record<SiteCheckId, Impact>> = {
  indexable: "high",
  plain_text: "high",
  sitemap: "medium",
  canonical: "medium",
  title: "medium",
  description: "medium",
  h1: "low",
  structured: "low",
  pricing: "low",
};

const RANK: Readonly<Record<Impact, number>> = { high: 0, medium: 1, low: 2 };

export function buildFixes(
  report: AuditReport,
  domain: string,
  site: SiteCheckOutcome | null,
): Fix[] {
  const siteFixes: Fix[] =
    site?.kind === "checked"
      ? site.checks
          .filter((c) => !c.ok)
          .map((c) => ({
            id: `site:${c.id}`,
            title: SITE_ISSUE_TITLES[c.id],
            impact: SITE_IMPACT[c.id],
            steps: [...c.steps],
          }))
      : [];

  const plan = getFoundPlan(report, domain);
  const answerFixes: Fix[] = [];
  report.perQuestion.forEach((q, i) => {
    if (!q.answered || q.youNamed) return;
    const gap = plan.gaps.find((g) => g.question === q.question);
    const places = gap?.sites.map((s) => `${s.domain} (${s.label})`) ?? [];
    answerFixes.push({
      id: `answer:${i}`,
      title: `Not named for "${q.question}"`,
      // An answer that named someone else is a buyer being sent to a rival: that comes first.
      impact: q.brands.length > 0 ? "high" : "medium",
      steps: [
        ...(q.brands.length > 0 ? [`Named instead: ${q.brands.join(", ")}.`] : []),
        ...(places.length > 0 ? [`Places this answer cited: ${places.join(", ")}.`] : []),
        ...(gap?.actions ?? []),
      ],
    });
  });

  // Stable: site fixes before answer fixes within the same impact, each in its own order.
  return [...siteFixes, ...answerFixes].sort((a, b) => RANK[a.impact] - RANK[b.impact]);
}

/**
 * Titles and impact only, for every fix (the founder, 13 Dec 2026: the fixes are what the trial is
 * for). No steps leave the server before sign-up, so `sample` is always null.
 */
export function publicFixes(fixes: Fix[]): PublicFixes {
  return {
    sample: null,
    locked: fixes.map(({ id, title, impact }) => ({ id, title, impact })),
  };
}
