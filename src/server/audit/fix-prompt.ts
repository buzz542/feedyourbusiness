/**
 * The "Copy prompt" text for a fix (the founder, 13 Dec 2026): the problem and the fixed steps,
 * written so the user can paste it into Claude, ChatGPT, Cursor or any other assistant that works
 * on their site. Plain text built from the fixed copy the audit already holds; no model writes it,
 * nothing is sent anywhere, and it promises no ranking (docs/PLAN.md 2.5).
 */
export function fixPrompt(
  fix: { title: string; steps: readonly string[] },
  domain: string | null,
): string {
  const site = domain ? domain : "my website";
  const steps = fix.steps.map((s, i) => `${i + 1}. ${s}`);
  return [
    `I want to improve how ${site} shows up in search engines and AI assistants.`,
    "",
    `The problem: ${fix.title}`,
    ...(steps.length > 0 ? ["", "What to do:", ...steps] : []),
    "",
    "Please look at my site's code or content and make the smallest change that fixes this.",
    "Show me the change before you apply it, and do not change anything else.",
    "Do not claim that any change will improve my ranking or make an AI assistant name my business.",
  ].join("\n");
}
