import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ViewCounts } from "@/lib/feed-views";
import { AppFrame } from "./app-frame";
import { AccountNav, currentNavItem, sectionOf, ViewNavList } from "./view-nav";

/**
 * The app frame (docs/PLAN.md 9.5): on wide screens a fixed side panel with Today, All, Saved,
 * Replied, Hidden and Settings; on narrow ones a top bar and a tab bar of the views. Invented data.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/app/reply",
  useSearchParams: () => new URLSearchParams(),
}));

const COUNTS: ViewCounts = { today: 12, all: 40, saved: 3, replied: 5, hidden: 2 };
/** The href of each link marked as the current page. */
const currentHrefs = (markup: string) =>
  [...markup.matchAll(/<a[^>]*aria-current="page"[^>]*>/g)].map(
    (m) => /href="([^"]+)"/.exec(m[0])![1],
  );
const links = (markup: string) =>
  [...markup.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [
    m[1]!.replaceAll("&amp;", "&"),
    m[2]!
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  ]);

const visible = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("currentNavItem", () => {
  it("reads the view from the address, with Today as the default", () => {
    expect(currentNavItem("/app/reply", null)).toBe("today");
    expect(currentNavItem("/app/reply", "saved")).toBe("saved");
    expect(currentNavItem("/app/reply", "hidden")).toBe("hidden");
    expect(currentNavItem("/app/reply", "nope")).toBe("today");
    expect(currentNavItem("/app/settings", null)).toBe("settings");
    expect(currentNavItem("/app/product", null)).toBe("product");
    expect(currentNavItem("/app/rivals", null)).toBe("rivals");
    expect(currentNavItem("/app/threads", null)).toBe("threads");
    expect(currentNavItem("/app/get-found", null)).toBe("get-found");
    expect(currentNavItem("/app/elsewhere", null)).toBeNull();
    expect(currentNavItem(null, null)).toBeNull();
  });

  it("puts the views, Rivals and Results in Find clients, and Get found on its own", () => {
    for (const item of ["today", "all", "saved", "replied", "hidden", "rivals", "results"] as const)
      expect(sectionOf(item)).toBe("find");
    expect(sectionOf("get-found")).toBe("get-found");
    expect(sectionOf("product")).toBeNull();
    expect(sectionOf("settings")).toBeNull();
    expect(sectionOf(null)).toBeNull();
  });
});

describe("ViewNavList", () => {
  const panel = renderToStaticMarkup(
    <ViewNavList variant="panel" current="saved" counts={COUNTS} />,
  );

  it("has two tabs, Get found first (13 Dec 2026), then Find clients with its views inside", () => {
    expect(links(panel)).toEqual([
      ["/app/get-found", "Get found"],
      ["/app/reply", "Find clients"],
      ["/app/reply", "Today 12 conversations"],
      ["/app/reply?view=all", "All conversations 40 conversations"],
      ["/app/reply?view=saved", "Saved 3 conversations"],
      ["/app/reply?view=replied", "Replied 5 conversations"],
      ["/app/reply?view=hidden", "Hidden 2 conversations"],
      ["/app/rivals", "Rivals Included"],
      ["/app/results", "Results"],
    ]);
    // Only two top-level tabs: everything else is inside Find clients.
    const top = /<ul[^>]*data-tabs=""[^>]*>([\s\S]*)<\/ul>/.exec(panel)?.[1] ?? "";
    expect(top.match(/data-tab="/g)).toHaveLength(2);
  });

  it("marks only the current item, with aria-current and a bar, not color alone", () => {
    expect(currentHrefs(panel)).toEqual(["/app/reply?view=saved"]);
    expect(panel).toMatch(/aria-current="page"[^>]*>[\s\S]*?data-current-bar=""/);
  });

  it("says conversation, not conversations, for a count of one", () => {
    const out = renderToStaticMarkup(
      <ViewNavList variant="panel" current={null} counts={{ ...COUNTS, hidden: 1 }} />,
    );
    expect(links(out)).toContainEqual(["/app/reply?view=hidden", "Hidden 1 conversation"]);
  });

  it("marks Get found on its page", () => {
    const out = renderToStaticMarkup(
      <ViewNavList variant="panel" current="get-found" counts={COUNTS} />,
    );
    expect(currentHrefs(out)).toEqual(["/app/get-found"]);
  });

  it("shows the same two tabs in the narrow tab bar, Find clients current on any of its pages", () => {
    const bar = renderToStaticMarkup(
      <ViewNavList variant="bar" current="rivals" counts={COUNTS} />,
    );
    expect(links(bar)).toEqual([
      ["/app/reply", "Find clients"],
      ["/app/get-found", "Get found"],
    ]);
    expect(currentHrefs(bar)).toEqual(["/app/reply"]);
    const found = renderToStaticMarkup(
      <ViewNavList variant="bar" current="get-found" counts={COUNTS} />,
    );
    expect(currentHrefs(found)).toEqual(["/app/get-found"]);
  });

  it("puts the views, Rivals and Results one tap away on narrow screens inside Find clients", () => {
    const sub = renderToStaticMarkup(<ViewNavList variant="sub" current="today" counts={COUNTS} />);
    expect(links(sub).map(([href]) => href)).toEqual([
      "/app/reply",
      "/app/reply?view=all",
      "/app/reply?view=saved",
      "/app/reply?view=replied",
      "/app/reply?view=hidden",
      "/app/rivals",
      "/app/results",
    ]);
    expect(currentHrefs(sub)).toEqual(["/app/reply"]);
  });

  it("shows no numbers before there is a product to count", () => {
    const out = renderToStaticMarkup(<ViewNavList variant="panel" current={null} counts={null} />);
    expect(links(out).map(([, text]) => text)).toEqual([
      "Get found",
      "Find clients",
      "Today",
      "All conversations",
      "Saved",
      "Replied",
      "Hidden",
      "Rivals Included",
      "Results",
    ]);
    expect(out).not.toContain("aria-current");
  });
});

describe("AccountNav", () => {
  it("keeps Product and Settings in a small account area, apart from the two tabs", () => {
    const out = renderToStaticMarkup(<AccountNav current="settings" />);
    expect(out).toMatch(/<nav[^>]*aria-label="Account"/);
    expect(links(out)).toEqual([
      ["/app/product", "Product"],
      ["/app/settings", "Settings"],
    ]);
    expect(currentHrefs(out)).toEqual(["/app/settings"]);
  });
});

describe("AppFrame", () => {
  const html = renderToStaticMarkup(
    <AppFrame productName="Invoicer" email="maker@example.test" counts={COUNTS} threshold={60}>
      <p>Feed</p>
    </AppFrame>,
  );

  it("puts the content in the main landmark the skip link points at", () => {
    expect(html).toMatch(/<main[^>]*id="main"[^>]*>[\s\S]*<p>Feed<\/p>/);
  });

  it("has a side panel for wide screens and a top bar and tab bar for narrow ones", () => {
    expect(html).toMatch(/<aside[^>]*class="[^"]*hidden[^"]*lg:flex/);
    expect(html).toMatch(/<header[^>]*class="[^"]*lg:hidden/);
    // The side panel and the tab bar each carry the two tabs (the drawer draws its own when opened).
    expect(html.match(/<nav[^>]*aria-label="Main"/g)).toHaveLength(2);
    expect(html.match(/<nav[^>]*aria-label="Account"/g)?.length).toBeGreaterThanOrEqual(1);
    expect(html).toContain("Invoicer");
    expect(html).toContain("Settings");
    expect(html).toContain('href="/app/product"');
    expect(html).toContain('href="/app/get-found"');
  });

  it("on a Find clients page, shows its views, Rivals and Results in a row on narrow screens", () => {
    const row = /<nav[^>]*aria-label="Find clients"[^>]*>[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
    expect(row).toContain('href="/app/rivals"');
    expect(row).toContain('href="/app/results"');
    expect(html).toMatch(/<div[^>]*data-section-row=""[^>]*class="[^"]*lg:hidden/);
  });

  it("opens a navigation drawer from the narrow top bar, beside the tab bar of views", () => {
    const header = /<header[^>]*lg:hidden[\s\S]*?<\/header>/.exec(html)?.[0] ?? "";
    expect(header).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*aria-controls="app-menu"/);
    expect(visible(header)).toContain("Menu");
    expect(html).toMatch(/<dialog[^>]*id="app-menu"[^>]*data-side="left"/);
  });

  it("keeps the legal links in reach", () => {
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/remove-my-post"');
  });
});

describe("command palette in the frame (docs/DESIGN-V2.md 5)", () => {
  it("offers a Go to button in the side panel and the top bar, which opens the one palette", () => {
    const markup = renderToStaticMarkup(
      <AppFrame productName="Example" email={null} counts={COUNTS} threshold={60}>
        <p>page</p>
      </AppFrame>,
    );
    expect(markup.match(/aria-keyshortcuts="Control\+K"/g)).toHaveLength(2);
    expect(markup.match(/<dialog/g)?.length).toBeGreaterThanOrEqual(1);
  });
});

describe("Google threads in the nav (13 Dec 2026)", () => {
  it("is listed after Rivals only while the page is on", () => {
    const on = renderToStaticMarkup(
      <ViewNavList variant="panel" current="threads" counts={null} threads />,
    );
    const off = renderToStaticMarkup(<ViewNavList variant="panel" current={null} counts={null} />);
    expect(on).toContain('href="/app/threads"');
    expect(on.indexOf('href="/app/rivals"')).toBeLessThan(on.indexOf('href="/app/threads"'));
    expect(on).toMatch(
      /aria-current="page"[^>]*href="\/app\/threads"|href="\/app\/threads"[^>]*aria-current="page"/,
    );
    expect(off).not.toContain("/app/threads");
  });
});
