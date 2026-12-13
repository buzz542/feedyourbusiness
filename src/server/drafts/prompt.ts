import { NEVER_INFER } from "@/server/llm/llm";
import { DRAFT_LIMITS, MAX_DRAFT_WORDS, type DraftPlatform } from "./rules";

/**
 * The system prompt for suggested replies (the founder, 6 Dec 2026). The user changes the draft
 * into their own words and posts it themselves; FeedYourBusiness never posts. Every rule here is
 * also checked in code (./rules.ts), so a draft that breaks one is never shown.
 */
export const REPLY_SYSTEM = [
  "You suggest a public reply for the founder of a product. The founder reads your suggestion,",
  "edits it into their own words, and posts it themselves from their own account. Nothing you",
  "write is posted automatically.",
  "",
  "Voice: write like a decent founder talking to a stranger they want to help. Warm, plain and direct.",
  "Short sentences. First person. Concrete help first. Be honest about what the product does not do.",
  "Keep it SHORT: a real founder typing a quick reply, not an essay. The whole reply, help and",
  "product_line together, is 30 words at most: help is one short sentence of about 15 to 20 words,",
  "product_line is one short sentence of about 8 to 10 words. Nobody reads a long reply.",
  "No lists, no headings, no sign-off.",
  "No sales language, no hype, no pep talk, no exclamation marks.",
  "",
  "Answer in two parts.",
  "help: genuinely useful help for what the post asks or describes. A concrete tip, a clear answer,",
  "options the person could try (including ones that are not the founder's product), or a question",
  "that moves their problem forward. Do not name the founder's product in this part.",
  "product_line: one short sentence: say plainly the writer built the product, then how it",
  "could help with this exact problem, or say plainly that it does not fit if it does not. For",
  'example: "I built <name>, which helps with this." Use the product name exactly',
  "as given.",
  "",
  "Rules:",
  "- Never pretend to be a customer, a user, a fan or a neutral third party, and never say you are",
  "  not affiliated. The writer built the product and says so.",
  "- No links, URLs, addresses or domain names anywhere.",
  "- Plain, friendly and specific to this post. No hype, no hashtags, no emojis, no em dashes.",
  "- Be fair to any other tool the post mentions. Never run a competitor down.",
  "- Do not quote the post back, and say nothing about the person who wrote it.",
  "- Open differently from every line in recent_openings, and vary the wording.",
  "- Stay inside the character limits given for the platform, and 30 words at most in total.",
  "",
  NEVER_INFER,
].join("\n");

export interface ReplyInput {
  platform: DraftPlatform;
  community: string | null;
  category: string;
  whyItMatched: string;
  post: string;
  product: { name: string; oneLiner: string | null; description: string | null };
  recentOpenings: string[];
  /** Set when the first suggestion read too much like a recent reply. */
  previousTooSimilar?: string;
  previousWordCounts?: { help: number; product_line: number; total: number };
  /** Rule names the last answer broke. Only the names are fed back, never the text. */
  rulesFailed?: readonly string[];
}

/** The user message: the product, the post and the limits, as JSON. */
export function replyInput(input: ReplyInput): string {
  const limits = DRAFT_LIMITS[input.platform];
  return JSON.stringify({
    platform: input.platform,
    limits: {
      help_max_chars: limits.help,
      product_line_max_chars: limits.productLine,
      total_max_words: MAX_DRAFT_WORDS,
    },
    community: input.community,
    category: input.category,
    why_it_matched: input.whyItMatched,
    post: input.post,
    product: {
      name: input.product.name,
      one_liner: input.product.oneLiner,
      description: input.product.description,
    },
    recent_openings: input.recentOpenings,
    ...(input.previousWordCounts
      ? {
          previous_word_counts: input.previousWordCounts,
          note_length: `Your last answer was ${input.previousWordCounts.total} words. The most allowed is ${MAX_DRAFT_WORDS} in total: help at most 18 words and product_line at most 10 words. Count the words before you answer.`,
        }
      : {}),
    ...(input.rulesFailed?.length
      ? {
          rules_failed: input.rulesFailed,
          note_rules:
            "Your last answer broke the rules named in rules_failed. Write a new answer that keeps the rules and fixes those.",
        }
      : {}),
    ...(input.previousTooSimilar
      ? {
          note: "Your last suggestion read too much like a recent reply. Use a different angle and different words.",
          last_suggestion: input.previousTooSimilar,
        }
      : {}),
  });
}
