/**
 * The rules every suggested reply follows (the founder, 6 Dec 2026). A draft is shown only when
 * it passes all of them; the model is asked for them and then checked, never trusted.
 *
 *   1. It leads with useful help: the product is not named in the help part.
 *   2. It says who the writer is: the product line names the product and says the writer built it
 *      or works on it.
 *   3. No link, address or bare domain.
 *   4. It never passes the writer off as a customer, a user or a neutral third party.
 *   5. It fits the platform (X 280 characters, Bluesky 300).
 *   6. It is worded differently from the user's recent replies (similarity is checked).
 *
 * Hacker News is never drafted: its guidelines ban AI-written or AI-edited comments.
 */

export const DRAFTABLE_SOURCES = ["reddit", "x", "bluesky"] as const;
export type DraftPlatform = (typeof DRAFTABLE_SOURCES)[number];

export const canDraft = (source: string): source is DraftPlatform =>
  (DRAFTABLE_SOURCES as readonly string[]).includes(source);

/** Character limits for the two parts; the total adds the blank line between them. */
export const DRAFT_LIMITS: Readonly<
  Record<DraftPlatform, { help: number; productLine: number; total: number }>
> = {
  x: { help: 180, productLine: 96, total: 278 },
  bluesky: { help: 200, productLine: 98, total: 300 },
  // Short on purpose (the founder, 10 Dec 2026: replies were far too long): two short
  // sentences of help and one line about the product, no longer than a Bluesky post.
  reddit: { help: 200, productLine: 110, total: 312 },
};

/**
 * The whole reply, help and product line together, is at most this many words (the founder, 13 Dec
 * 2026: "30 words max short and concise way more will actually read it").
 */
export const MAX_DRAFT_WORDS = 30;

export const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

const firstSentence = (s: string): string => s.trim().match(/^.*?[.!?](?=\s|$)/s)?.[0] ?? s.trim();

/**
 * A last resort so every card gets a suggestion (the founder, 13 Dec 2026): when the model keeps
 * writing too much, keep the first sentence of each part, and cut the help to fit the word cap.
 * The product line's first sentence keeps the disclosure. The result still goes through
 * checkDraft, so trimming can never get a draft past any other rule.
 */
export function trimToFit(parts: DraftParts): DraftParts {
  if (wordCount(assemble(parts)) <= MAX_DRAFT_WORDS) return parts;
  const line = firstSentence(parts.product_line);
  let help = firstSentence(parts.help);
  const room = Math.max(MAX_DRAFT_WORDS - wordCount(line), 0);
  if (wordCount(help) > room)
    help = `${help
      .trim()
      .split(/\s+/)
      .slice(0, room)
      .join(" ")
      .replace(/[,;:\s]+$/, "")}.`;
  return { help, product_line: line };
}

export interface DraftParts {
  help: string;
  product_line: string;
}

export const assemble = (parts: DraftParts): string =>
  `${parts.help.trim()}\n\n${parts.product_line.trim()}`;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const namesProduct = (text: string, name: string) =>
  new RegExp(`(^|[^\\p{L}\\p{N}])${escape(name)}($|[^\\p{L}\\p{N}])`, "iu").test(text);

const OWNERSHIP = [
  /\b(?:i|we)(?:'m|’m| am|'re|’re| are)\s+(?:the |a |one of the )?(?:co-?founder|founder|maker|creator|builder|developer|team|people)s?\b/i,
  /\b(?:i|we)(?:'m|’m| am|'re|’re| are)\s+(?:on|part of)\s+the team\b/i,
  /\b(?:i|we)\s+(?:built|made|created|run|started|work on|build|make)\b/i,
  /\bone of the (?:people|team|founders) (?:behind|building)\b/i,
];

/** The product line names the product and says plainly that the writer built it or works on it. */
export function hasDisclosure(line: string, productName: string): boolean {
  return namesProduct(line, productName) && OWNERSHIP.some((re) => re.test(line));
}

const TLDS =
  "com|io|app|co|net|org|dev|ai|so|xyz|me|uk|tech|tools|site|page|link|ly|gg|ca|de|fm|to|sh|cc|us|eu|fr|nl|tv|one|club|studio|online|store|cloud|software|digital|world|space|pro|biz|info|gl|ws";
const LINK = new RegExp(
  `\\bhttps?://|\\bwww\\.|\\b[a-z0-9][a-z0-9-]*(?:\\.|\\s+dot\\s+)(?:${TLDS})\\b`,
  "i",
);

/**
 * Any URL, www address, bare domain or "name dot app". The product's own name is ignored so a
 * draft can say it, except where a domain ending follows it ("Ledgerly.app" is a link); a name
 * that is itself a domain ("Notion.so") is ignored whole.
 */
export function hasLink(text: string, productName?: string): boolean {
  if (!productName) return LINK.test(text);
  const own = productName.includes(".")
    ? escape(productName)
    : `${escape(productName)}(?!\\s*\\.\\s*[a-z]|\\s+dot\\s+[a-z])`;
  return LINK.test(text.replace(new RegExp(own, "gi"), " "));
}

const CUSTOMER = [
  /\bas a (?:happy |long-?time |paying |satisfied )?(?:customer|user|client)\b/i,
  /\b(?:i'm|i’m|i am) (?:just )?a (?:happy |paying |satisfied )?(?:customer|user|client)\b/i,
  /\b(?:i've|i’ve|i have) been using\b/i,
  /\b(?:not|un)\s*affiliated\b/i,
  /\bno affiliation\b/i,
  /\b(?:a|my) (?:friend|colleague|coworker) (?:recommended|told me|suggested)\b/i,
  /\b(?:neutral|independent|unbiased) (?:third party|observer|opinion|review)\b/i,
  /\bthird[- ]party\b/i,
  /\bi switched to\b/i,
];

/** Wording that passes the writer off as a customer, a user or a neutral third party. */
export function posesAsCustomer(text: string): boolean {
  return CUSTOMER.some((re) => re.test(text));
}

export type DraftProblem =
  "no_disclosure" | "product_before_help" | "link" | "poses_as_customer" | "too_long" | "empty";

/** Every rule a draft breaks; an empty list means it may be shown. */
export function checkDraft(
  parts: DraftParts,
  platform: DraftPlatform,
  productName: string,
): DraftProblem[] {
  const problems: DraftProblem[] = [];
  const help = parts.help.trim();
  const line = parts.product_line.trim();
  const text = assemble(parts);
  const limits = DRAFT_LIMITS[platform];
  if (!help || !line) problems.push("empty");
  if (!hasDisclosure(line, productName)) problems.push("no_disclosure");
  if (namesProduct(help, productName)) problems.push("product_before_help");
  if (hasLink(text, productName)) problems.push("link");
  if (posesAsCustomer(text)) problems.push("poses_as_customer");
  if (
    help.length > limits.help ||
    line.length > limits.productLine ||
    text.length > limits.total ||
    wordCount(text) > MAX_DRAFT_WORDS
  )
    problems.push("too_long");
  return problems;
}

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

const shingles = (text: string): Set<string> => {
  const w = words(text);
  if (w.length < 3) return new Set(w);
  const out = new Set<string>();
  for (let i = 0; i + 2 < w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return out;
};

/** Overlap of word triples (Jaccard), 0 to 1. */
export function similarity(a: string, b: string): number {
  const x = shingles(a);
  const y = shingles(b);
  if (x.size === 0 && y.size === 0) return 1;
  let both = 0;
  for (const s of x) if (y.has(s)) both++;
  return both / (x.size + y.size - both);
}

/** Above this a new draft reads as a copy of a recent reply. */
export const TOO_SIMILAR = 0.35;

export const tooSimilar = (text: string, recent: readonly string[]): boolean =>
  recent.some((r) => similarity(text, r) >= TOO_SIMILAR);

/** The first eight words, which the model is shown so it can open differently. */
export const openingOf = (text: string): string => text.trim().split(/\s+/).slice(0, 8).join(" ");

type Env = Readonly<Record<string, string | undefined>>;

export const DEFAULT_DRAFT_CAP = 50;

/** A product's monthly dollar share for suggestions, so they never starve the feed's labeling. */
export const DEFAULT_REPLY_BUDGET_USD = 1.5;

/** REPLY_DRAFTS_MONTHLY_USD: 0.1 to 50 dollars a product a month, default 1.50. */
export function replyBudgetUsd(env: Env = process.env): number {
  const value = Number(env.REPLY_DRAFTS_MONTHLY_USD);
  return Number.isFinite(value) && value >= 0.1 && value <= 50 ? value : DEFAULT_REPLY_BUDGET_USD;
}

/** REPLY_DRAFTS_DAILY_CAP: drafts per product per platform per UTC day, 1 to 100, default 50. */
export function draftCap(env: Env = process.env): number {
  const value = Number(env.REPLY_DRAFTS_DAILY_CAP);
  return Number.isInteger(value) && value >= 1 && value <= 100 ? value : DEFAULT_DRAFT_CAP;
}
