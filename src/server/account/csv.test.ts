import { describe, expect, it } from "vitest";
import { feedCsv, runsCsv, toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes commas, quotes and line breaks, and ends lines with CRLF", () => {
    expect(
      toCsv([
        ["a", "b,c"],
        ['say "hi"', "two\nlines"],
      ]),
    ).toBe('a,"b,c"\r\n"say ""hi""","two\nlines"\r\n');
  });

  it("defuses cells a spreadsheet would run as a formula", () => {
    expect(toCsv([["=HYPERLINK(1)", "+1", "-2", "@x", "\tx", "ok"]])).toBe(
      "'=HYPERLINK(1),'+1,'-2,'@x,'\tx,ok\r\n",
    );
  });
});

describe("feedCsv", () => {
  it("has links and our own labels only, never an excerpt or highlight", () => {
    const out = feedCsv([
      {
        url: "https://news.ycombinator.com/item?id=1",
        source: "hackernews",
        community: "Hacker News",
        posted_at: "2026-12-01T10:00:00Z",
        state: "saved",
        relevance: 80,
        category: "looking_for_tool",
        reason: "Asks for an invoicing tool.",
        excerpt: "SECRET POST TEXT",
        highlight: "SECRET",
      },
    ]);
    expect(out.split("\r\n")[0]).toBe(
      "link,platform,community,posted,status,relevance,label,reason",
    );
    expect(out).toContain(
      "https://news.ycombinator.com/item?id=1,Hacker News,Hacker News,2026-12-01,saved,80,looking_for_tool,Asks for an invoicing tool.",
    );
    expect(out).not.toContain("SECRET");
  });
});

describe("runsCsv", () => {
  it("writes one row per brand per run, oldest run first", () => {
    const out = runsCsv([
      {
        run_at: "2026-12-08T09:00:00Z",
        trigger: "weekly",
        questions_asked: 10,
        questions_where_named: 3,
        brand_counts: [
          { name: "Ledgerly", answers: 3, isYou: true },
          { name: "Paydrift", answers: 7, isYou: false },
        ],
      },
      {
        run_at: "2026-12-01T09:00:00Z",
        trigger: "claim",
        questions_asked: 10,
        questions_where_named: 2,
        brand_counts: [{ name: "Ledgerly", answers: 2, isYou: true }],
      },
      { run_at: "bad" },
    ]);
    expect(out.split("\r\n").filter(Boolean)).toEqual([
      "run_date,why,questions_answered,questions_naming_you,brand,is_you,answers_naming_brand",
      "2026-12-01,claim,10,2,Ledgerly,yes,2",
      "2026-12-08,weekly,10,3,Ledgerly,yes,3",
      "2026-12-08,weekly,10,3,Paydrift,no,7",
    ]);
  });
});
