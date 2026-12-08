import { describe, expect, it } from "vitest";
import {
  answersVaryNote,
  buildReport,
  checkQuestions,
  citedWhereNotNamed,
  cleanCitation,
  cleanCitations,
  fromModel,
  HOSTNAME,
  matchesBrand,
  MAX_HOST_CHARS,
  MAX_QUESTIONS,
  MIN_QUESTIONS,
  pageTypeOf,
  questionHash,
} from "./rules";

const q = (n: number) =>
  Array.from({ length: n }, (_, i) => `What is the best invoicing tool for case ${i}?`);

describe("the question list", () => {
  it("takes 10 to 15 questions", () => {
    expect(checkQuestions(q(MIN_QUESTIONS))).toMatchObject({ ok: true });
    expect(checkQuestions(q(MAX_QUESTIONS))).toMatchObject({ ok: true });
    expect(checkQuestions(q(9))).toEqual({ ok: false, error: "too_few" });
    expect(checkQuestions(q(16))).toEqual({ ok: false, error: "too_many" });
  });

  it("tidies, drops blanks and counts duplicates once", () => {
    const list = [...q(10), "  ", q(1)[0]!.toUpperCase(), "   " + q(2)[1] + "  "];
    const result = checkQuestions(list);
    expect(result.ok && result.questions).toHaveLength(10);
  });

  it("refuses a question with a link, an email or a handle", () => {
    for (const bad of [
      "Is https://example.com any good for invoicing?",
      "Is example.com/pricing any good for invoicing?",
      "Should I email me@example.com about invoicing tools?",
      "What does @someone think of invoicing tools?",
      "x",
      "y".repeat(201),
    ])
      expect(checkQuestions([...q(10), bad])).toEqual({ ok: false, error: "invalid" });
  });

  it("keeps the model's list to the good ones, at most 15", () => {
    const list = fromModel([...q(20), "Is https://example.com good?", ...q(3)]);
    expect(list).toHaveLength(MAX_QUESTIONS);
    expect(list.every((s) => !s.includes("https"))).toBe(true);
  });

  it("hashes a question the same way whatever its case and spacing", () => {
    expect(questionHash("  What is   the BEST tool? ")).toBe(
      questionHash("what is the best tool?"),
    );
    expect(questionHash("a question here")).not.toBe(questionHash("another question"));
  });
});

describe("cited links", () => {
  it("keeps http and https links, drops query, fragment and credentials", () => {
    expect(cleanCitation("https://Example.com/a/b?utm_source=x#frag")).toBe(
      "https://example.com/a/b",
    );
    expect(cleanCitation("http://example.com/")).toBe("http://example.com/");
    expect(cleanCitation("https://user:pw@example.com/a")).toBe("https://example.com/a");
  });

  it.each([
    "javascript:alert(1)",
    "ftp://example.com/x",
    "not a url",
    "https://localhost/x",
    "https://127.0.0.1/x",
    "https://192.168.1.4/x",
    "https://[::1]/x",
    "https://intranet/x",
    `https://example.com/${"a".repeat(400)}`,
    // Hosts the database would refuse (ai_audit_report_ok): never let one reach a report.
    "https://my_site.example.com/x",
    "https://-x.example.com/x",
    "https://x-.example.com/x",
    "https://exam%5Fple.com/x",
    `https://${"a".repeat(70)}.example.com/x`,
    "https://www.com/x",
  ])("drops %s", (raw) => expect(cleanCitation(raw)).toBeNull());

  it("keeps only hosts, and the sites they reduce to, that the database accepts", () => {
    for (const ok of [
      "https://site1.example/a",
      "https://www.g2.com/x",
      "https://sub-domain.zapier.com/blog/",
      `https://${"a".repeat(63)}.example.com/`,
      "https://xn--bcher-kva.example/",
    ]) {
      const url = cleanCitation(ok);
      expect(url, ok).not.toBeNull();
      const host = new URL(url!).hostname;
      expect(HOSTNAME.test(host)).toBe(true);
      expect(HOSTNAME.test(host.replace(/^www\./, ""))).toBe(true);
    }
    expect(MAX_HOST_CHARS).toBe(253);
  });

  it("dedupes and caps the list", () => {
    const urls = Array.from({ length: 40 }, (_, i) => `https://example.com/p${i}`);
    expect(cleanCitations([...urls, urls[0]!, urls[0]! + "?x=1"])).toHaveLength(20);
    expect(cleanCitations(["https://a.test/x", "https://a.test/x?y=1"])).toEqual([
      "https://a.test/x",
    ]);
  });
});

describe("matching the user's brand", () => {
  it.each([
    ["Ledgerly", "Ledgerly", true],
    ["ledgerly", "Ledgerly", true],
    ["Ledgerly Pro", "Ledgerly", true],
    ["Ledger", "Ledgerly", false],
    ["ledgerly.com", "Ledgerly", true],
    ["Xero", "Ledgerly", false],
    ["Led", "Ledgerly", false],
  ])("%s vs %s", (candidate, brand, expected) =>
    expect(matchesBrand(candidate, brand, "ledgerly.com")).toBe(expected),
  );
});

const answered = (
  brands: string[],
  citations: string[],
  askedAt = new Date("2026-12-06T10:00:00Z"),
) => ({
  brands,
  citations,
  askedAt,
});

describe("the report", () => {
  const questions = q(10);
  const items = questions.map((question, i) => ({
    question,
    answer:
      i < 8
        ? answered(
            i % 2 === 0 ? ["Xero", "Ledgerly", "FreshBooks"] : ["Xero", "freshbooks"],
            i % 2 === 0
              ? [
                  "https://www.reddit.com/r/freelance/comments/abc/x",
                  "https://ledgerly.com/pricing",
                ]
              : ["https://example.org/best-invoicing"],
          )
        : null,
  }));
  const report = buildReport({
    engine: "test-engine",
    brand: "Ledgerly",
    domain: "ledgerly.com",
    items,
  });

  it("counts answers and how often the brand is named", () => {
    expect(report.questionCount).toBe(10);
    expect(report.answered).toBe(8);
    expect(report.brandNamedIn).toBe(4);
  });

  it("lists brands by how many answers name them, merging spellings", () => {
    expect(report.brands.slice(0, 2).map((b) => b.answers)).toEqual([8, 8]);
    expect(report.brands.find((b) => b.name === "Xero")).toMatchObject({
      answers: 8,
      isYou: false,
    });
    expect(report.brands.find((b) => b.name.toLowerCase() === "freshbooks")).toMatchObject({
      answers: 8,
    });
    expect(report.brands.find((b) => b.isYou)).toMatchObject({ name: "Ledgerly", answers: 4 });
  });

  it("reports each question, answered or not", () => {
    expect(report.perQuestion).toHaveLength(10);
    expect(report.perQuestion[0]).toMatchObject({ answered: true, youNamed: true });
    expect(report.perQuestion[1]).toMatchObject({ answered: true, youNamed: false });
    expect(report.perQuestion[9]).toMatchObject({ answered: false, brands: [], youNamed: false });
  });

  it("groups cited links by site and marks the user's own", () => {
    const own = report.sources.find((s) => s.domain === "ledgerly.com");
    expect(own).toMatchObject({ isYours: true, answers: 4 });
    expect(report.sources.find((s) => s.domain === "reddit.com")?.urls[0]).toContain(
      "reddit.com/r/freelance",
    );
    expect(report.sources.every((s) => s.urls.length <= 3)).toBe(true);
  });

  it("dates the report from the oldest answer and says answers vary", () => {
    const old = buildReport({
      engine: "e",
      brand: "Ledgerly",
      domain: "ledgerly.com",
      items: [
        { question: questions[0]!, answer: answered([], [], new Date("2026-12-02T08:00:00Z")) },
        { question: questions[1]!, answer: answered([], [], new Date("2026-12-06T08:00:00Z")) },
      ],
    });
    expect(old.runDate).toBe("2026-12-02");
    expect(old.note).toBe(answersVaryNote("2026-12-02"));
    expect(old.note).toMatch(/vary/i);
    expect(old.note).toMatch(/December 2, 2026/);
    expect(old.note).toMatch(/not a ranking/i);
  });

  it("holds no answer text and no author", () => {
    const json = JSON.stringify(report);
    expect(Object.keys(report).sort()).toEqual(
      [
        "answered",
        "brand",
        "brandNamedIn",
        "brands",
        "engine",
        "note",
        "perQuestion",
        "questionCount",
        "runDate",
        "sources",
      ].sort(),
    );
    expect(json).not.toMatch(/author|handle|excerpt/i);
  });
});

describe("profile links and short brand names", () => {
  it("drops a cited link into a person's profile, keeps an ordinary page", () => {
    for (const bad of [
      "https://www.reddit.com/user/someone",
      "https://www.linkedin.com/in/someone",
      "https://x.com/@someone",
      "https://example.org/u/someone/",
    ])
      expect(cleanCitation(bad)).toBeNull();
    expect(cleanCitation("https://example.org/guide")).toBe("https://example.org/guide");
  });

  it("does not match a longer name that merely starts with a short brand", () => {
    expect(matchesBrand("Go Daddy", "Go", "go.example")).toBe(false);
    expect(matchesBrand("Go", "Go", "go.example")).toBe(true);
    expect(matchesBrand("Ledgerly Pro", "Ledgerly", "ledgerly.com")).toBe(true);
  });
});

describe("cited page types (PAID-FIX F1): fixed domain and path rules, never a model or a fetch", () => {
  const ctx = { ownDomain: "ledgerly.com", brandsNamed: ["Xero", "FreshBooks"] };
  it.each([
    ["https://www.reddit.com/r/freelance/comments/abc/which_tool", "community"],
    ["https://news.ycombinator.com/item", "community"],
    ["https://forum.example.org/topic/invoices", "community"],
    ["https://community.example.org/", "community"],
    ["https://help.example.org/t/invoice-tools/123", "community"],
    ["https://superuser.stackexchange.com/questions/1", "community"],
    ["https://www.g2.com/categories/invoicing", "review"],
    ["https://www.capterra.com/invoicing-software/", "review"],
    ["https://uk.trustpilot.com/review/example.com", "review"],
    ["https://zapier.com/blog/best-invoicing-software/", "roundup"],
    ["https://example.com/top-10-invoice-apps", "roundup"],
    ["https://example.com/xero-alternatives", "roundup"],
    ["https://example.com/blog/xero-vs-freshbooks", "roundup"],
    ["https://www.xero.com/blog/how-to-send-an-invoice", "company"],
    ["https://freshbooks.com/pricing", "company"],
    ["https://ledgerly.com/features", "company"],
    ["https://acme.example/", "company"],
    ["https://acme.example/pricing", "company"],
    ["https://acme.example/blog/how-to-chase-a-late-invoice", "other"],
    ["https://en.wikipedia.org/wiki/Invoice", "other"],
  ])("%s is %s", (url, type) => {
    expect(pageTypeOf(url, ctx)).toBe(type);
  });

  it("reads only the host and path, so a query or fragment changes nothing", () => {
    expect(pageTypeOf("https://example.com/guide?best=1#best", ctx)).toBe("other");
  });

  it("stores per question the cited domains and their type, one row per domain", () => {
    const report = buildReport({
      engine: "test-engine",
      brand: "Ledgerly",
      domain: "ledgerly.com",
      items: [
        {
          question: "What is the best invoicing tool for a studio?",
          answer: {
            brands: ["Xero"],
            citations: [
              "https://www.reddit.com/r/freelance/comments/a/x",
              "https://www.reddit.com/r/smallbusiness/comments/b/y",
              "https://zapier.com/blog/best-invoicing-software/",
              "https://www.xero.com/",
            ],
            askedAt: new Date("2026-12-06T10:00:00Z"),
          },
        },
        {
          question: "Which invoicing app sends payment reminders?",
          answer: {
            brands: ["Ledgerly", "Xero"],
            citations: ["https://ledgerly.com/features", "https://zapier.com/blog/x/"],
            askedAt: new Date("2026-12-06T10:00:00Z"),
          },
        },
        { question: "How do freelancers chase invoices?", answer: null },
      ],
    });
    expect(report.perQuestion[0]!.sources).toEqual([
      { domain: "reddit.com", type: "community" },
      { domain: "zapier.com", type: "roundup" },
      { domain: "xero.com", type: "company" },
    ]);
    expect(report.perQuestion[1]!.sources).toEqual([
      { domain: "ledgerly.com", type: "company" },
      { domain: "zapier.com", type: "other" },
    ]);
    expect(report.perQuestion[2]!.sources).toEqual([]);
    // Domains and types only: no path, no query, no answer text.
    expect(JSON.stringify(report.perQuestion)).not.toMatch(/\/r\/|blog|https?:/);

    // Pages cited where you were not named: only the first question counts.
    expect(citedWhereNotNamed(report)).toEqual([
      { domain: "reddit.com", type: "community", questions: 1 },
      { domain: "xero.com", type: "company", questions: 1 },
      { domain: "zapier.com", type: "roundup", questions: 1 },
    ]);
  });

  it("leaves the user's own site out and reads an older report with no per-question sources", () => {
    const report = buildReport({
      engine: "e",
      brand: "Ledgerly",
      domain: "ledgerly.com",
      items: [
        {
          question: "Which invoicing app is simplest to use?",
          answer: {
            brands: ["Xero"],
            citations: ["https://ledgerly.com/blog/a", "https://www.g2.com/x"],
            askedAt: new Date("2026-12-06T10:00:00Z"),
          },
        },
      ],
    });
    expect(citedWhereNotNamed(report)).toEqual([
      { domain: "g2.com", type: "review", questions: 1 },
    ]);
    // Also when the user's site fell outside the report's top sources.
    const trimmed = { ...report, sources: [] };
    expect(citedWhereNotNamed(trimmed, "www.ledgerly.com")).toEqual([
      { domain: "g2.com", type: "review", questions: 1 },
    ]);
    const old = {
      ...report,
      perQuestion: report.perQuestion.map((q) => {
        const rest: Record<string, unknown> = { ...q };
        delete rest.sources;
        return rest;
      }),
    } as unknown as typeof report;
    expect(citedWhereNotNamed(old)).toEqual([]);
  });
});
