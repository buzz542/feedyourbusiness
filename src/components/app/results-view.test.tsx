import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buildResults } from "@/server/proof/results";
import { CustomerMark } from "./customer-mark";
import { ResultsView } from "./results-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const results = buildResults({
  now: new Date("2026-12-06T12:00:00Z"),
  replies: { reddit: { total: 9, recent: 4 }, x: { total: 2, recent: 1 } },
  links: [
    {
      id: "a",
      code: "abcdef0123",
      label: "Pricing page",
      platform: "reddit",
      destination: "https://ledgerly.com/pricing",
      createdAt: new Date("2026-12-01T00:00:00Z"),
      clicks: 30,
      recentClicks: 12,
    },
  ],
  customers: [
    {
      id: "c1",
      productPostId: null,
      linkId: "a",
      revenueMinor: 4900,
      currency: "GBP",
      createdAt: new Date("2026-12-05T00:00:00Z"),
    },
  ],
});
const noop = async () => ({ ok: true as const });
const markNoop = async () => ({ ok: true as const, id: "x" });

describe("the Results tab", () => {
  const html = renderToStaticMarkup(
    <ResultsView
      results={results}
      siteUrl="https://app.example.test"
      createLink={noop}
      deleteLink={noop}
      markCustomer={markNoop}
    />,
  );

  it("shows replies posted, clicks and customers with revenue in its own currency", () => {
    expect(html).toContain("Replies you posted");
    expect(html).toContain("Clicks on your links");
    expect(html).toContain("Customers you marked");
    expect(html).toContain("£49.00");
    expect(html).toContain("Reddit 9, X 2");
  });

  it("shows the short link, its counts and the controls", () => {
    expect(html).toContain("https://app.example.test/go/abcdef0123");
    expect(html).toContain("30 clicks (12 in the last 7 days), 1 customer");
    expect(html).toContain("Copy link");
    expect(html).toContain("This became a customer");
    expect(html).toContain("Make tracked link");
  });

  it("says what it cannot know, and that suggested replies carry no link", () => {
    expect(html).toContain("no cookie, no address, no browser");
    expect(html).toContain("the same person visiting twice counts twice");
    expect(html).toContain("Suggested replies never contain a link");
    expect(html).toContain("We do not convert it");
  });

  it("has no em dash and no handle", () => {
    expect(html).not.toContain("—");
    expect(html).not.toMatch(/author|handle/i);
  });

  it("is plain and useful with nothing yet", () => {
    const empty = renderToStaticMarkup(
      <ResultsView
        results={buildResults({ now: new Date(), replies: {}, links: [], customers: [] })}
        siteUrl="https://app.example.test"
        createLink={noop}
        deleteLink={noop}
        markCustomer={markNoop}
      />,
    );
    expect(empty).toContain("No tracked links yet");
    expect(empty).toContain("Revenue: none entered");
  });
});

describe("the customer button on a card", () => {
  it("offers the button, then shows the mark with revenue and an Undo", () => {
    const fresh = renderToStaticMarkup(<CustomerMark productPostId="p1" mark={markNoop} />);
    expect(fresh).toContain("This became a customer");
    const marked = renderToStaticMarkup(
      <CustomerMark
        productPostId="p1"
        existing={{ id: "m1", revenueMinor: 4900, currency: "GBP" }}
        mark={markNoop}
        unmark={noop}
      />,
    );
    expect(marked).toContain("Marked as a customer: £49.00");
    expect(marked).toContain("Undo");
  });

  it("renders nothing without the action", () => {
    expect(renderToStaticMarkup(<CustomerMark productPostId="p1" />)).toBe("");
  });
});
