import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HN_NOTE, OWN_WORDS, ReplyDraft } from "./reply-draft";

/** Suggested replies on a card (the founder, 6 Dec 2026). Every text here is invented. */

const suggest = async () => ({ kind: "cap" as const, cap: 10 });
const markSent = async () => ({ ok: true });
const URL = "https://www.reddit.com/r/SaaS/comments/invented1/";

describe("ReplyDraft", () => {
  it("never offers a suggestion for Hacker News", () => {
    const html = renderToStaticMarkup(
      <ReplyDraft productPostId="pp" source="hackernews" url={URL} suggest={suggest} />,
    );
    expect(html).toContain(HN_NOTE.replace(/'/g, "&#x27;"));
    expect(html).not.toContain("Suggest a reply");
  });

  it("offers a suggestion on Reddit, X and Bluesky", () => {
    for (const source of ["reddit", "x", "bluesky"])
      expect(
        renderToStaticMarkup(
          <ReplyDraft productPostId="pp" source={source} url={URL} suggest={suggest} />,
        ),
      ).toContain("Suggest a reply");
  });

  it("shows a draft to edit, with copy, the thread link and the own-words note, and no post button", () => {
    const html = renderToStaticMarkup(
      <ReplyDraft
        productPostId="pp"
        source="reddit"
        url={URL}
        suggest={suggest}
        markSent={markSent}
        existing={{
          id: "d1",
          text: "Try a deposit first.\n\nFull disclosure, I'm the founder of Ledgerly.",
          finalText: null,
          status: "drafted",
        }}
      />,
    );
    expect(html).toContain("<textarea");
    expect(html).toContain("Copy");
    expect(html).toContain(`href="${URL}"`);
    expect(html).toContain("Open on Reddit");
    expect(html).toContain(OWN_WORDS);
    expect(html).toContain("I posted it");
    expect(html).not.toMatch(/>\s*(Post|Send|Publish|Reply now)\s*</);
  });

  it("has the stored draft in the text box on first paint, with a small Write another and no Suggest button", () => {
    const html = renderToStaticMarkup(
      <ReplyDraft
        productPostId="pp"
        source="bluesky"
        url={URL}
        suggest={suggest}
        markSent={markSent}
        existing={{ id: "d1", text: "Try a deposit first.", finalText: null, status: "drafted" }}
      />,
    );
    expect(html).toMatch(/<textarea[^>]*>Try a deposit first\.<\/textarea>/);
    expect(html).toContain("Write another");
    expect(html).not.toContain("Suggest a reply");
    expect(html).not.toContain("Suggest another");
  });

  it("shows only Suggest a reply when a card has no draft yet", () => {
    const html = renderToStaticMarkup(
      <ReplyDraft productPostId="pp" source="reddit" url={URL} suggest={suggest} />,
    );
    expect(html).toContain("Suggest a reply");
    expect(html).not.toContain("Write another");
    expect(html).not.toContain("<textarea");
  });

  it("shows what the user posted once it is marked sent", () => {
    const html = renderToStaticMarkup(
      <ReplyDraft
        productPostId="pp"
        source="x"
        url={URL}
        suggest={suggest}
        existing={{ id: "d1", text: "a", finalText: "My own words.", status: "sent" }}
      />,
    );
    expect(html).toContain("My own words.");
    expect(html).not.toContain("<textarea");
  });
});

describe("the community rules link (the founder, 13 Dec 2026)", () => {
  const existing = { id: "d1", text: "Try X.", finalText: null, status: "drafted" as const };
  const render = (source: string, url: string) =>
    renderToStaticMarkup(
      <ReplyDraft
        productPostId="pp"
        source={source}
        url={url}
        existing={existing}
        suggest={suggest}
      />,
    );

  it("sends a Reddit reader to the community's rules page, in their own browser", () => {
    const html = render("reddit", URL);
    expect(html).toContain('href="https://www.reddit.com/r/SaaS/about/rules"');
    expect(html).toContain("Check r/SaaS&#x27;s rules before you post");
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("shows nothing for another platform, or when the thread link has no community", () => {
    expect(render("bluesky", "https://bsky.app/profile/x/post/1")).not.toContain("rules");
    expect(render("reddit", "https://example.test/not-a-thread")).not.toContain("rules before");
  });
});
