import { SITE_CHECK_STEPS, type SiteCheckOutcome } from "@/server/audit/site-check-copy";
import { buildReport } from "@/server/audit/rules";

/**
 * Invented example data for the design preview (docs/DESIGN-V2.md 7). No real person, post, brand
 * or site: every name here is made up, and the sites are on the reserved .example domain.
 */

export const EXAMPLE_QUESTIONS = [
  "What is the best tool to chase late invoices for a small agency?",
  "Which invoicing app sends automatic payment reminders?",
  "How can a freelancer get clients to pay invoices on time?",
  "What software reminds clients about overdue invoices?",
  "Is there a simple tool for late payment follow-ups?",
  "What do consultants use to automate invoice reminders?",
  "Which apps help small businesses get paid faster?",
  "What is a good alternative to writing payment reminder emails by hand?",
  "Best invoice reminder tool for a two person studio?",
  "How do I stop chasing clients for payment every month?",
];

/** An invented audit for an invented product. Every brand and site here is made up. */
export function exampleReport() {
  return buildReport({
    engine: "Claude with web search",
    brand: "Ledgerly",
    domain: "ledgerly.example",
    now: new Date("2026-12-07T10:00:00Z"),
    items: EXAMPLE_QUESTIONS.map((question, i) => ({
      question,
      answer:
        i === 9
          ? null
          : {
              brands: i % 4 === 0 ? ["Paydrift", "Ledgerly"] : ["Paydrift", "Billnest"],
              citations: [
                "https://paydrift.example/features/reminders",
                i % 3 === 0 ? "https://ledgerly.example/pricing" : "https://billnest.example/blog",
              ],
              askedAt: new Date("2026-12-07T09:00:00Z"),
            },
    })),
  });
}

/**
 * Invented Reply cards for the preview: made-up text, no handles, links on the reserved .example
 * domain. One Hacker News card, which never gets a suggested reply.
 */
export function exampleFeed() {
  const base = {
    state: "new" as const,
    highlightStart: null,
    highlightEnd: null,
    competitorId: null,
    toolMentioned: null,
    switching: false,
  };
  const items = [
    {
      ...base,
      id: "00000000-0000-4000-8000-0000000000a1",
      relevance: 91,
      category: "looking_for_tool" as const,
      reason: "Asks for a tool that sends payment reminders for a small agency.",
      createdAt: "2026-12-07T08:10:00Z",
      highlightStart: 42,
      highlightEnd: 63,
      source: "reddit" as const,
      url: "https://forum.example/r/freelance/invented-1",
      excerpt:
        "Running a three person studio and we keep chasing late invoices by hand. Is there something that sends polite reminders on its own?",
      postedAt: "2026-12-07T06:40:00Z",
      community: "r/freelance",
    },
    {
      ...base,
      id: "00000000-0000-4000-8000-0000000000a2",
      relevance: 78,
      category: "pain_point" as const,
      reason: "Describes losing hours each month to overdue invoices.",
      createdAt: "2026-12-07T07:20:00Z",
      source: "bluesky" as const,
      url: "https://social.example/post/invented-2",
      excerpt:
        "Spent my whole Friday writing the same overdue invoice email to four clients. There has to be a better way.",
      postedAt: "2026-12-07T05:05:00Z",
      community: null,
    },
    {
      ...base,
      id: "00000000-0000-4000-8000-0000000000a3",
      relevance: 72,
      category: "wish" as const,
      reason: "Wishes invoicing tools handled follow-ups automatically.",
      createdAt: "2026-12-07T06:00:00Z",
      source: "hackernews" as const,
      url: "https://news.example/item?id=invented-3",
      excerpt:
        "I wish my invoicing tool would just follow up for me after 7 days instead of me setting calendar reminders.",
      postedAt: "2026-12-07T03:30:00Z",
      community: null,
    },
  ];
  const drafts = {
    [items[0]!.id]: {
      id: "00000000-0000-4000-8000-0000000000d1",
      text: "We had the same problem, so I built Ledgerly: it sends a friendly reminder a few days after the due date and stops once the client pays. Happy to share what wording worked for us either way.",
      finalText: null,
      status: "drafted" as const,
    },
  };
  return { items, drafts };
}

/** The own-site check for the example report: two basics to fix, invented. */
export const exampleSiteCheck = (): SiteCheckOutcome => ({
  kind: "checked",
  site: "https://ledgerly.example/",
  checks: [
    { id: "indexable", label: "", ok: true, steps: [] },
    { id: "sitemap", label: "", ok: false, steps: [SITE_CHECK_STEPS.sitemap] },
    { id: "description", label: "", ok: false, steps: [SITE_CHECK_STEPS.description] },
  ],
});
