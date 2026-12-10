import { createHash } from "node:crypto";
import { hasPersonOrLink, tidy } from "@/server/onboarding/labels";

/**
 * The rules of the free "Who does AI recommend?" audit (the founder's brief, 6 Dec 2026). Pure
 * functions: the question list, the links an AI engine cited, and the report built from them.
 *
 * The report holds brands and cited links, never an engine's answer text and never a name. The links
 * are shown to the reader and never fetched, whatever site they point to (Reddit included).
 */

export const MIN_QUESTIONS = 10;
export const MAX_QUESTIONS = 15;
const MIN_QUESTION_CHARS = 12;
export const MAX_QUESTION_CHARS = 200;
export const MAX_CITATIONS_PER_ANSWER = 20;
export const MAX_BRANDS_LISTED = 15;
const MAX_SOURCES_LISTED = 12;
const URLS_PER_SOURCE = 3;
export const BRANDS_PER_QUESTION = 6;

// ---------------------------------------------------------------------------------- questions

const normalizeQuestion = (text: string) => tidy(text).toLowerCase();

/** The cache key: the same question in any case or spacing is one question. */
export const questionHash = (text: string): string =>
  createHash("sha256").update(normalizeQuestion(text)).digest("hex");

const questionOk = (text: string) =>
  text.length >= MIN_QUESTION_CHARS && text.length <= MAX_QUESTION_CHARS && !hasPersonOrLink(text);

function dedupe(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const text = tidy(raw);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

export type QuestionCheck =
  { ok: true; questions: string[] } | { ok: false; error: "too_few" | "too_many" | "invalid" };

/** What the visitor sent: 10 to 15 questions, none with a link, email or handle in it. */
export function checkQuestions(raw: readonly string[]): QuestionCheck {
  const questions = dedupe(raw);
  if (questions.some((text) => !questionOk(text))) return { ok: false, error: "invalid" };
  if (questions.length < MIN_QUESTIONS) return { ok: false, error: "too_few" };
  if (questions.length > MAX_QUESTIONS) return { ok: false, error: "too_many" };
  return { ok: true, questions };
}

/** What the model wrote: keep the usable ones, at most 15. */
export function fromModel(raw: readonly string[]): string[] {
  return dedupe(raw).filter(questionOk).slice(0, MAX_QUESTIONS);
}

// ----------------------------------------------------------------------------------- citations

const TLD = /\.([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
/**
 * A host name as the database accepts it in a report (`ai_audit_report_ok` in
 * supabase/migrations/20261208090000_ai_audit_claim.sql uses this exact pattern): two or more
 * labels of letters, digits and inner hyphens, each 1 to 63 characters. A test compares the two.
 */
export const HOSTNAME =
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
export const MAX_HOST_CHARS = 253;
const hostOk = (host: string) => host.length <= MAX_HOST_CHARS && HOSTNAME.test(host);
const MAX_URL_CHARS = 300;
const PROFILE_PATH = /^\/(in|u|user|users|profile|people|pub|@[^/]*)(\/|$)/i;

/**
 * A cited link as we keep it: http or https, a real host name (never an address or localhost), no credentials, no query and no fragment. Null for anything else.
 */
export function cleanCitation(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  // The last label must be letters, so an address (v4 or v6) never passes. Nothing here is ever
  // fetched, so a name like "host.internal" is only text; it cannot reach anything.
  if (host === "localhost" || !TLD.test(host)) return null;
  // The host and the site it is shown as (siteOf) must both be names the database accepts, or
  // saving the report would fail after the run was paid for.
  if (!hostOk(host) || !hostOk(host.replace(/^www\./, ""))) return null;
  // A link into a person's profile would keep a handle: show the site, not the person.
  if (PROFILE_PATH.test(url.pathname)) return null;
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  const href = url.href;
  return href.length <= MAX_URL_CHARS ? href : null;
}

export function cleanCitations(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const item of raw) {
    const url = cleanCitation(item);
    if (url) seen.add(url);
    if (seen.size >= MAX_CITATIONS_PER_ANSWER) break;
  }
  return [...seen];
}

export const siteOf = (url: string): string => new URL(url).hostname.replace(/^www\./, "");

// ------------------------------------------------------------------------------- page types

/**
 * What kind of page a cited link is, from fixed rules on its host and path (docs/PAID-FIX.md 3,
 * F1). Never a model and never a fetch: we do not open cited pages. The query and fragment are
 * already gone (cleanCitation), and are ignored here too.
 */
export type PageType = "roundup" | "review" | "community" | "company" | "other";
export const PAGE_TYPES: readonly PageType[] = [
  "community",
  "review",
  "roundup",
  "company",
  "other",
];

/** Forums and Q&A sites, matched on the host or any parent domain. */
const COMMUNITY_SITES = [
  "reddit.com",
  "news.ycombinator.com",
  "quora.com",
  "stackoverflow.com",
  "stackexchange.com",
  "superuser.com",
  "indiehackers.com",
];
const COMMUNITY_SUBDOMAIN = /^(forum|forums|community|communities|discuss|discussion|discourse)\./;
const COMMUNITY_PATH = /^\/(forum|forums|community|discussions?|threads?|t)\//;
/** Software review sites, matched on the host or any parent domain. */
const REVIEW_SITES = [
  "g2.com",
  "capterra.com",
  "getapp.com",
  "softwareadvice.com",
  "trustradius.com",
  "trustpilot.com",
];
/** "Best X", "top 10", "X alternatives", "X vs Y" and comparison pages, on any site. */
const ROUNDUP_PATH =
  /(^|[/_-])(best|alternatives?|vs|versus|comparisons?|compared?)([/_.-]|$)|(^|[/_-])top-?\d+([/_.-]|$)/;
/** A company's own pages: its home page, or a product, pricing or features page. */
const COMPANY_PATH = /^\/((pricing|features|product|products|solutions|integrations)(\/|$))?$/;

const onSite = (host: string, sites: readonly string[]) =>
  sites.some((site) => host === site || host.endsWith(`.${site}`));

export function pageTypeOf(
  url: string,
  ctx: { ownDomain: string; brandsNamed: readonly string[] },
): PageType {
  const u = new URL(url);
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const path = u.pathname.toLowerCase();
  if (onSite(host, COMMUNITY_SITES) || COMMUNITY_SUBDOMAIN.test(host) || COMMUNITY_PATH.test(path))
    return "community";
  if (onSite(host, REVIEW_SITES)) return "review";
  if (ROUNDUP_PATH.test(path)) return "roundup";
  const own = ctx.ownDomain.replace(/^www\./, "").toLowerCase();
  const label = host.split(".").slice(-2, -1)[0] ?? host;
  if (
    host === own ||
    host.endsWith(`.${own}`) ||
    ctx.brandsNamed.some((b) => alnum(b).length > 0 && alnum(b) === alnum(label)) ||
    COMPANY_PATH.test(path)
  )
    return "company";
  return "other";
}

// --------------------------------------------------------------------------------------- brand

const alnum = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const tokens = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** True when a brand an answer named is the user's: the same name, or the name followed by more words. */
export function matchesBrand(candidate: string, brand: string, domain: string): boolean {
  if (alnum(candidate) === alnum(brand) || alnum(candidate) === alnum(domain)) return true;
  const own = tokens(brand);
  const theirs = tokens(candidate);
  // "Go" must not match "Go Daddy": a one short word name matches only itself or its domain.
  if (own.length === 1 && own[0]!.length <= 4) return false;
  return own.length > 0 && theirs.length >= own.length && own.every((t, i) => theirs[i] === t);
}

// ---------------------------------------------------------------------------------------- report

export interface AnsweredQuestion {
  brands: string[];
  citations: string[];
  askedAt: Date;
}

export interface AuditReport {
  engine: string;
  /** UTC date (YYYY-MM-DD) of the oldest answer in this report. */
  runDate: string;
  note: string;
  brand: string;
  questionCount: number;
  answered: number;
  brandNamedIn: number;
  brands: { name: string; answers: number; isYou: boolean }[];
  perQuestion: {
    question: string;
    answered: boolean;
    brands: string[];
    youNamed: boolean;
    citations: number;
    /** The sites this answer cited and their page type, one per site (PAID-FIX F1). */
    sources: { domain: string; type: PageType }[];
  }[];
  sources: { domain: string; answers: number; urls: string[]; isYours: boolean }[];
}

/**
 * The report as a claimed audit keeps it (founder, 8 Dec 2026): cited domains only, no page paths.
 * claim_ai_audit does the same in the database; MemoryAuditStore uses this.
 */
export function domainsOnly(report: AuditReport): AuditReport {
  // An older or partial report without the list is left as it is, as in the SQL.
  if (!Array.isArray(report.sources)) return report;
  return { ...report, sources: report.sources.map((s) => ({ ...s, urls: [] })) };
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-12-02" as "2 December 2026". */
export function formatRunDate(runDate: string): string {
  const [y, m, d] = runDate.split("-").map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}, ${y}`;
}

/** The line every report carries: one run, on this date, and answers change. */
export function answersVaryNote(runDate: string): string {
  return `AI answers vary from run to run and by location. This is one run on ${formatRunDate(runDate)}, not a ranking.`;
}

export function buildReport(input: {
  engine: string;
  brand: string;
  domain: string;
  items: readonly { question: string; answer: AnsweredQuestion | null }[];
  now?: Date;
}): AuditReport {
  const { brand, domain } = input;
  const own = domain.replace(/^www\./, "").toLowerCase();
  const answers = input.items.filter((i) => i.answer !== null);

  const counts = new Map<string, { forms: Map<string, number>; answers: number; isYou: boolean }>();
  const siteCounts = new Map<string, { answers: number; urls: Map<string, number> }>();
  let brandNamedIn = 0;

  const perQuestion = input.items.map(({ question, answer }) => {
    if (!answer)
      return { question, answered: false, brands: [], youNamed: false, citations: 0, sources: [] };
    const names: string[] = [];
    const keys = new Set<string>();
    let youNamed = false;
    for (const name of answer.brands) {
      const isYou = matchesBrand(name, brand, domain);
      const shown = isYou ? brand : name;
      const key = isYou ? "\u0000you" : alnum(name);
      if (!key || keys.has(key)) continue;
      keys.add(key);
      names.push(shown);
      youNamed ||= isYou;
      const entry = counts.get(key) ?? { forms: new Map(), answers: 0, isYou };
      entry.answers += 1;
      entry.forms.set(shown, (entry.forms.get(shown) ?? 0) + 1);
      counts.set(key, entry);
    }
    if (youNamed) brandNamedIn += 1;

    const seenSites = new Set<string>();
    const typed = new Map<string, PageType>();
    for (const url of answer.citations) {
      const type = pageTypeOf(url, { ownDomain: own, brandsNamed: answer.brands });
      const before = typed.get(siteOf(url));
      // One row per site: the most specific type any of its cited pages had.
      if (!before || PAGE_TYPES.indexOf(type) < PAGE_TYPES.indexOf(before))
        typed.set(siteOf(url), type);
      const site = siteOf(url);
      const entry = siteCounts.get(site) ?? { answers: 0, urls: new Map() };
      if (!seenSites.has(site)) {
        seenSites.add(site);
        entry.answers += 1;
      }
      entry.urls.set(url, (entry.urls.get(url) ?? 0) + 1);
      siteCounts.set(site, entry);
    }
    return {
      question,
      answered: true,
      brands: names.slice(0, BRANDS_PER_QUESTION),
      youNamed,
      citations: answer.citations.length,
      sources: [...typed.entries()].map(([d, type]) => ({ domain: d, type })),
    };
  });

  const ranked = [...counts.values()]
    .map((c) => ({
      name: [...c.forms.entries()].sort((a, b) => b[1] - a[1])[0]![0],
      answers: c.answers,
      isYou: c.isYou,
    }))
    .sort((a, b) => b.answers - a.answers || a.name.localeCompare(b.name));
  const brands = ranked.slice(0, MAX_BRANDS_LISTED);
  if (!brands.some((b) => b.isYou)) brands.push({ name: brand, answers: 0, isYou: true });

  const sources = [...siteCounts.entries()]
    .map(([site, c]) => ({
      domain: site,
      answers: c.answers,
      urls: [...c.urls.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, URLS_PER_SOURCE)
        .map(([url]) => url),
      isYours: site === own || site.endsWith(`.${own}`),
    }))
    .sort((a, b) => b.answers - a.answers || a.domain.localeCompare(b.domain))
    .slice(0, MAX_SOURCES_LISTED);

  const oldest = answers.reduce<Date | null>(
    (min, i) => (min === null || i.answer!.askedAt < min ? i.answer!.askedAt : min),
    null,
  );
  const runDate = (oldest ?? input.now ?? new Date()).toISOString().slice(0, 10);

  return {
    engine: input.engine,
    runDate,
    note: answersVaryNote(runDate),
    brand,
    questionCount: input.items.length,
    answered: answers.length,
    brandNamedIn,
    brands,
    perQuestion,
    sources,
  };
}

/**
 * The sites cited in answers that did not name the user, with their page type and in how many such
 * answers they were cited (PAID-FIX F1, for the action list in F3). The user's own site is left out.
 * A report saved before per-question sources existed gives an empty list.
 */
export function citedWhereNotNamed(
  report: AuditReport,
  ownDomain?: string,
): { domain: string; type: PageType; questions: number }[] {
  const own = new Set(report.sources.filter((s) => s.isYours).map((s) => s.domain));
  const site = ownDomain?.replace(/^www\./, "").toLowerCase();
  const isOwn = (d: string) => own.has(d) || (!!site && (d === site || d.endsWith(`.${site}`)));
  const byDomain = new Map<string, { type: PageType; questions: number }>();
  for (const q of report.perQuestion) {
    if (!q.answered || q.youNamed) continue;
    for (const s of q.sources ?? []) {
      if (isOwn(s.domain)) continue;
      const entry = byDomain.get(s.domain);
      if (!entry) byDomain.set(s.domain, { type: s.type, questions: 1 });
      else {
        entry.questions += 1;
        if (PAGE_TYPES.indexOf(s.type) < PAGE_TYPES.indexOf(entry.type)) entry.type = s.type;
      }
    }
  }
  return [...byDomain.entries()]
    .map(([domain, e]) => ({ domain, type: e.type, questions: e.questions }))
    .sort((a, b) => b.questions - a.questions || a.domain.localeCompare(b.domain));
}
