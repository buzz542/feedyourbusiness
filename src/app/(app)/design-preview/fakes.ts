import { buildReport } from "@/server/audit/rules";

/**
 * Invented example data for the design preview (docs/DESIGN-V2.md 7). No real person, post, brand
 * or site: every name here is made up, and the sites are on the reserved .example domain.
 */

const QUESTIONS = [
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
    items: QUESTIONS.map((question, i) => ({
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
