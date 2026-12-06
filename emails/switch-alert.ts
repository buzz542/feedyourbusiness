import type { RenderedEmail } from "./trial-reminder";

/**
 * "Someone wants to leave a rival" (the founder's brief, 6 Dec 2026): an opt-in alert with the
 * rival's name, our own label and a link to the card. Never an excerpt or a paraphrase of the
 * post (2.3.14), no images, no tracking. US English, no em dashes.
 */

export interface SwitchAlertPost {
  /** The competitor's name as the maker wrote it, or "A rival". */
  rival: string;
  /** "Reddit · r/SaaS", "Bluesky". */
  where: string;
  age: string;
  /** Our label for the issue, such as "pricing". */
  issue: string;
  score: number;
  cardUrl: string;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderSwitchAlert(input: {
  posts: readonly SwitchAlertPost[];
  appUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const n = input.posts.length;
  const subject = n === 1 ? "Someone wants to leave a rival" : `${n} people want to leave a rival`;
  const intro =
    "These posts look like people leaving a competitor. Open each one, help if you can, and say you built it.";
  const text = [
    intro,
    "",
    ...input.posts.map(
      (p) =>
        `- ${p.rival}, ${p.where}, ${p.age} ago, about ${p.issue}, ${p.score}% sure\n  ${p.cardUrl}`,
    ),
    "",
    "Say you built it.",
    "",
    `All rival posts: ${input.appUrl}`,
    `Stop these alerts: ${input.unsubscribeUrl}`,
  ].join("\n");
  const items = input.posts
    .map(
      (p) =>
        `<li style="margin-bottom:12px"><strong>${escapeHtml(p.rival)}</strong>, ${escapeHtml(p.where)}, ${escapeHtml(p.age)} ago<br>About ${escapeHtml(p.issue)}, ${p.score}% sure<br><a href="${escapeHtml(p.cardUrl)}">Open in FeedYourBusiness</a></li>`,
    )
    .join("");
  const html = `<div style="font-family:system-ui,sans-serif;line-height:1.5;max-width:36rem"><p>${escapeHtml(intro)}</p><ul style="padding-left:18px">${items}</ul><p><strong>Say you built it.</strong></p><p><a href="${escapeHtml(input.appUrl)}">All rival posts</a></p><p style="font-size:12px;color:#555"><a href="${escapeHtml(input.unsubscribeUrl)}">Stop these alerts</a></p></div>`;
  return { subject, text, html };
}
