import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { THREADS_COPY, ThreadsPage, threadRulesHref } from "./threads-view";

/** Google threads (the founder, 13 Dec 2026), from invented threads. */

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const thread = (id: string, position: number) => ({
  url: `https://www.reddit.com/r/TravelHacks/comments/${id}/x/`,
  community: "r/TravelHacks",
  title: `Best airport transfer? ${id}`,
  position,
});

describe("ThreadsPage", () => {
  it("lists each search with its threads, place on Google, community, link and the rules", () => {
    const html = renderToStaticMarkup(
      <ThreadsPage
        view={{
          kind: "ready",
          groups: [
            {
              term: "airport transfer",
              threads: [thread("a1", 2), thread("b2", 7)],
              failed: false,
            },
            { term: "ski transfer", threads: [], failed: false },
            { term: "shuttle", threads: [], failed: true },
          ],
        }}
      />,
    );
    const t = text(html);
    expect(t).toContain("best airport transfer reddit");
    expect(t).toContain("#2 on Google");
    expect(t).toContain("r/TravelHacks");
    expect(html.match(/data-thread=""/g)).toHaveLength(2);
    expect(html).toContain('href="https://www.reddit.com/r/TravelHacks/comments/a1/x/"');
    expect(html).toContain('href="https://www.reddit.com/r/TravelHacks/about/rules"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(t).toContain(THREADS_COPY.none);
    expect(t).toContain(THREADS_COPY.groupFailed);
    expect(t).toContain("You reply yourself, in your own words.");
  });

  it("says plainly when it is off, has no terms, or failed", () => {
    expect(text(renderToStaticMarkup(<ThreadsPage view={{ kind: "off" }} />))).toContain(
      THREADS_COPY.off,
    );
    expect(text(renderToStaticMarkup(<ThreadsPage view={{ kind: "no_terms" }} />))).toContain(
      THREADS_COPY.noTerms,
    );
    expect(text(renderToStaticMarkup(<ThreadsPage view={{ kind: "failed" }} />))).toContain(
      THREADS_COPY.failed,
    );
  });

  it("builds the rules link from the thread's own link", () => {
    expect(threadRulesHref("https://www.reddit.com/r/SaaS/comments/abc/x/")).toBe(
      "https://www.reddit.com/r/SaaS/about/rules",
    );
    expect(threadRulesHref("https://example.test/nothing")).toBeNull();
  });
});
