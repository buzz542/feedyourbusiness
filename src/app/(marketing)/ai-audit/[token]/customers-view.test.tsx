import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CustomersStep } from "./customers-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

/** Step two of the free audit (the founder, 13 Dec 2026), from invented posts. */

const TOKEN = "b".repeat(64);
const render = (view: Parameters<typeof CustomersStep>[0]["view"]) =>
  renderToStaticMarkup(
    <CustomersStep
      view={view}
      token={TOKEN}
      domain="ledgerly.example"
      unlockHref="/login?next=x"
      unlockLabel="Start 3-day free trial"
      priceLine="Free for 3 days, then $69 a month."
    />,
  );
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const posts = Array.from({ length: 5 }, (_, i) => ({
  url: `https://www.reddit.com/r/freelance/comments/inv${i}/x/`,
  community: "r/freelance",
  excerpt: `Is there a tool that chases late invoices? number ${i}`,
  postedAt: new Date("2026-12-10T08:00:00Z"),
  reason: `Asks for a tool like yours ${i}.`,
}));

describe("CustomersStep", () => {
  it("shows each post's community, words and reason, with a link to open it, and no author", () => {
    const html = render({ kind: "ready", posts });
    expect(html.match(/data-customer=""/g)).toHaveLength(5);
    expect(text(html)).toContain("r/freelance");
    expect(text(html)).toContain("Is there a tool that chases late invoices? number 0");
    expect(text(html)).toContain("Asks for a tool like yours 4.");
    expect(html).toContain('href="https://www.reddit.com/r/freelance/comments/inv0/x/"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toMatch(/u\/|author|username/i);
    expect(text(html)).toContain("We keep these posts for seven days.");
  });

  it("says it is searching, and updates itself, while the vendor works", () => {
    const html = render({ kind: "searching" });
    expect(text(html)).toContain("Searching Reddit for your buyers.");
    expect(text(html)).toContain("This page updates itself");
    expect(html).toContain('role="status"');
    expect(html).not.toContain("data-customer=");
  });

  it("says plainly when nothing fit and when the search failed", () => {
    expect(text(render({ kind: "none" }))).toContain("We did not find a clear match this time.");
    expect(text(render({ kind: "failed" }))).toContain("We could not search Reddit just now.");
  });

  it("says plainly that today's searches are spent, and offers the trial", () => {
    const html = render({ kind: "busy" });
    expect(text(html)).toContain("are used up");
    expect(html).not.toContain('role="status"');
    expect(html).toContain("Start 3-day free trial");
  });

  it("never calls the trial a free account, and promises nothing daily", () => {
    for (const kind of ["none", "ready", "searching", "failed", "busy"] as const) {
      const t = text(render(kind === "ready" ? { kind, posts } : { kind }));
      expect(t).not.toMatch(/free account|checks it for you/i);
    }
  });

  it("offers the trial with its full price after the posts, and a way back to the report", () => {
    const html = render({ kind: "ready", posts });
    expect(html.indexOf("data-customer=")).toBeLessThan(html.indexOf("Start 3-day free trial"));
    expect(text(html)).toContain("Free for 3 days, then $69 a month.");
    expect(html).toContain(`href="/ai-audit/${TOKEN}"`);
    expect(html).toContain("Back to your report");
  });

  it("never promises customers or a result", () => {
    for (const kind of ["ready", "searching", "none", "failed"] as const) {
      const t = text(render(kind === "ready" ? { kind, posts } : { kind }));
      expect(t).not.toMatch(/guarantee|will get you|customers in/i);
    }
  });
});
