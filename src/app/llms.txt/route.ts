import { SITE_DESCRIPTION, SITE_URL } from "@/lib/seo";

/**
 * /llms.txt: a plain-text map of the public site for AI assistants that read it (a proposed
 * convention; no major engine has promised to use it, so this is cheap, not a ranking lever). It
 * repeats only what the pages already say, and lists public pages only.
 */
export function GET() {
  const body = [
    "# FeedYourBusiness",
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "## Guides",
    `- [How to check if ChatGPT recommends your business](${SITE_URL}/guides/check-if-chatgpt-recommends-you): a step by step check of whether AI assistants name your business.`,
    `- [How to find people asking for what you built](${SITE_URL}/guides/find-people-asking-for-your-product): finding public posts where someone asks for a tool like yours, and replying well.`,
    "",
    "## Product",
    `- [Free AI audit](${SITE_URL}/ai-audit): asks an AI assistant your buyers' questions and shows which brands it names. No account needed.`,
    `- [Pricing](${SITE_URL}/pricing): the plans and their prices.`,
    `- [Where posts come from](${SITE_URL}/sources): every source of posts, and how long they are kept.`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
