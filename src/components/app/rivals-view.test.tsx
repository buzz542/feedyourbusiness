import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RivalCard, RivalFilter } from "@/server/rivals/rivals";
import { RivalsView } from "./rivals-view";

/** The Rivals tab (the founder's brief, 6 Dec 2026). Every name and text here is invented. */

const NOW = new Date("2026-12-06T12:00:00Z");
const RIVAL = "00000000-0000-4000-8000-0000000000c1";
const filter: RivalFilter = { page: 1 };
const counts = { switching: 2, alternative: 1, complaint: 3, neutral: 0 };
const card: RivalCard = {
  id: "00000000-0000-4000-8000-000000000001",
  competitorId: RIVAL,
  intent: "switching",
  score: 92,
  issue: "pricing",
  summary: "Finds the rival too expensive and wants to move.",
  source: "reddit",
  community: "r/SaaS",
  url: "https://www.reddit.com/r/SaaS/comments/invented1/",
  postedAt: "2026-12-06T09:00:00Z",
  marked: null,
};
const noop = async () => ({ ok: true });

const render = (over: Partial<Parameters<typeof RivalsView>[0]> = {}) =>
  renderToStaticMarkup(
    <RivalsView
      filter={filter}
      cards={[card]}
      hasMore={false}
      counts={counts}
      rivals={[{ id: RIVAL, name: "Ledgerly" }]}
      switchAlerts={false}
      now={NOW}
      mark={noop}
      setAlerts={noop}
      {...over}
    />,
  );

describe("RivalsView", () => {
  it("shows the rival, our label with its score, the issue, our paraphrase and a link", () => {
    const html = render();
    expect(html).toContain("Ledgerly");
    expect(html).toContain("Wants to leave");
    expect(html).toContain("92% sure");
    expect(html).toContain("Pricing");
    expect(html).toContain("Finds the rival too expensive and wants to move.");
    expect(html).toContain(`href="${card.url}"`);
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("Say you built it.");
  });

  it("filters by competitor and by intent, with a count for each intent", () => {
    const html = render();
    expect(html).toContain(`href="/app/rivals?rival=${RIVAL}"`);
    expect(html).toContain('href="/app/rivals?intent=switching"');
    expect(html).toContain("Everything");
    expect(html).toMatch(/Wants to leave[\s\S]*?>2</);
    const on = render({ filter: { page: 1, intent: "complaint" } });
    expect(on).toMatch(/aria-current="true"[^>]*>\s*Complaining/);
  });

  it("offers the wrong-label control, and shows what was marked", () => {
    expect(render()).toContain("Wrong label?");
    expect(render({ cards: [{ ...card, marked: "complaint" }] })).toContain(
      "Marked as: Complaining",
    );
  });

  it("has the switch alert off by default and explains it", () => {
    const html = render();
    expect(html).toContain("Email me when someone wants to leave a rival");
    expect(html).not.toMatch(/type="checkbox"[^>]*checked/);
    expect(render({ switchAlerts: true })).toMatch(/type="checkbox"[^>]*checked/);
  });

  it("never shows a post's words or an author", () => {
    const html = render();
    expect(html).not.toMatch(/excerpt|author|handle|u\//i);
  });

  it("says what to do when there is nothing yet", () => {
    expect(render({ cards: [] })).toContain("Nothing here yet");
    expect(render({ cards: [], rivals: [] })).toContain("Add the competitors you care about");
  });

  it("links Load more when there is another page", () => {
    expect(render({ hasMore: true })).toContain('href="/app/rivals?page=2"');
  });
});
