import { describe, expect, it } from "vitest";
import {
  assemble,
  canDraft,
  checkDraft,
  draftCap,
  DRAFT_LIMITS,
  MAX_DRAFT_WORDS,
  trimToFit,
  wordCount,
  hasDisclosure,
  hasLink,
  openingOf,
  posesAsCustomer,
  similarity,
  tooSimilar,
} from "./rules";

const NAME = "Ledgerly";

describe("canDraft", () => {
  it("drafts for Reddit, X and Bluesky, and never for Hacker News", () => {
    expect(canDraft("reddit")).toBe(true);
    expect(canDraft("x")).toBe(true);
    expect(canDraft("bluesky")).toBe(true);
    expect(canDraft("hackernews")).toBe(false);
    expect(canDraft("linkedin")).toBe(false);
  });
});

describe("hasDisclosure", () => {
  it("accepts a line that says the writer built the product, and names it", () => {
    for (const line of [
      "I'm the founder of Ledgerly, so I'm biased.",
      "Full disclosure: I built Ledgerly to fix exactly this.",
      "I work on Ledgerly, which sends the reminders for you.",
      "We made Ledgerly for this, and I'm on the team.",
      "I'm one of the people behind Ledgerly.",
      "I am the co-founder of ledgerly.",
    ])
      expect(hasDisclosure(line, NAME), line).toBe(true);
  });

  it("refuses a line that names the product without saying it is theirs", () => {
    for (const line of [
      "Ledgerly does this well.",
      "You could try Ledgerly.",
      "I built a spreadsheet for this once.",
      "I'm the founder of something else.",
    ])
      expect(hasDisclosure(line, NAME), line).toBe(false);
  });
});

describe("hasLink", () => {
  it("finds links, www addresses and bare domains", () => {
    expect(hasLink("see https://ledgerly.app/pricing")).toBe(true);
    expect(hasLink("go to www.ledgerly.app")).toBe(true);
    expect(hasLink("check ledgerly.app for it")).toBe(true);
    expect(hasLink("it's on ledgerly.co.uk")).toBe(true);
  });

  it("finds the product's own domain, however it is written", () => {
    expect(hasLink("I'm the founder of Ledgerly (ledgerly.app)", "Ledgerly")).toBe(true);
    expect(hasLink("Full disclosure, I built Ledgerly.app", "Ledgerly")).toBe(true);
    expect(hasLink("I built Ledgerly dot app", "Ledgerly")).toBe(true);
    expect(hasLink("try ledgerly.sh or ledgerly.gg or ledgerly.studio")).toBe(true);
    expect(
      checkDraft(
        {
          help: "Send a reminder at day 7.",
          product_line: "I'm the founder of Ledgerly (ledgerly.app).",
        },
        "reddit",
        "Ledgerly",
      ),
    ).toContain("link");
  });

  it("allows the product's name and a full stop after it", () => {
    expect(hasLink("I'm the founder of Ledgerly. It sends reminders.", "Ledgerly")).toBe(false);
    expect(hasLink("I built Ledgerly.", "Ledgerly")).toBe(false);
  });

  it("allows plain text, numbers and the product's own name when it looks like a domain", () => {
    expect(hasLink("It costs 9.99 a month, e.g. for two users.")).toBe(false);
    expect(hasLink("I built Notion.so clone", "Notion.so")).toBe(false);
  });
});

describe("posesAsCustomer", () => {
  it("catches a writer passing as a customer or a neutral third party", () => {
    for (const text of [
      "As a happy customer I can say it works.",
      "I've been using Ledgerly for a year.",
      "Not affiliated, just a fan.",
      "No affiliation, but Ledgerly is great.",
      "A friend recommended Ledgerly to me.",
      "I'm just a user, but it helped.",
      "Speaking as a neutral third party, try it.",
      "I switched to Ledgerly last year.",
    ])
      expect(posesAsCustomer(text), text).toBe(true);
  });

  it("leaves honest founder wording alone", () => {
    expect(posesAsCustomer("I'm the founder of Ledgerly, so take this with salt.")).toBe(false);
    expect(posesAsCustomer("Most freelancers I talk to use a spreadsheet first.")).toBe(false);
  });
});

describe("checkDraft", () => {
  const good = {
    help: "Send a reminder 7 days after the due date, then a firmer one at 14.",
    product_line: "I'm the founder of Ledgerly, which sends those reminders for you.",
  };

  it("passes a draft that leads with help, discloses, has no link and fits the platform", () => {
    expect(checkDraft(good, "reddit", NAME)).toEqual([]);
    expect(checkDraft(good, "x", NAME)).toEqual([]);
  });

  it("names every problem it finds", () => {
    expect(checkDraft({ ...good, product_line: "Ledgerly does this." }, "reddit", NAME)).toContain(
      "no_disclosure",
    );
    expect(
      checkDraft({ ...good, help: "Ledgerly is the answer here, honestly." }, "reddit", NAME),
    ).toContain("product_before_help");
    expect(
      checkDraft({ ...good, help: `${good.help} See https://example.test.` }, "reddit", NAME),
    ).toContain("link");
    expect(
      checkDraft(
        { ...good, product_line: `${good.product_line} Not affiliated though.` },
        "reddit",
        NAME,
      ),
    ).toContain("poses_as_customer");
    expect(checkDraft({ ...good, help: "x".repeat(400) }, "x", NAME)).toContain("too_long");
  });

  it("refuses a reply over 30 words, on every platform (the founder, 13 Dec 2026)", () => {
    const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
    const line = "I built Acme, which tracks this.";
    for (const platform of ["reddit", "x", "bluesky"] as const) {
      expect(
        checkDraft({ help: words(30 - 6), product_line: line }, platform, "Acme"),
      ).not.toContain("too_long");
      expect(checkDraft({ help: words(30 - 5), product_line: line }, platform, "Acme")).toContain(
        "too_long",
      );
    }
    expect(MAX_DRAFT_WORDS).toBe(30);
  });

  it("keeps the assembled reply within each platform's limit", () => {
    for (const [platform, limit] of Object.entries(DRAFT_LIMITS)) {
      const text = assemble({
        help: "h".repeat(limit.help),
        product_line: "l".repeat(limit.productLine),
      });
      expect(text.length, platform).toBeLessThanOrEqual(limit.total);
    }
    expect(DRAFT_LIMITS.x.total).toBeLessThanOrEqual(280);
    expect(DRAFT_LIMITS.bluesky.total).toBeLessThanOrEqual(300);
  });
});

describe("similarity", () => {
  it("scores the same reply 1 and unrelated replies near 0", () => {
    const a = "Set a reminder for 7 days after the due date, then a firmer one at 14.";
    expect(similarity(a, a)).toBe(1);
    expect(similarity(a, "Bluesky has a good feed for designers who want feedback.")).toBeLessThan(
      0.1,
    );
  });

  it("flags a near copy of a recent reply and ignores a fresh one", () => {
    const sent = [
      "Set a reminder for 7 days after the due date, then a firmer one at 14. I'm the founder of Ledgerly.",
    ];
    expect(
      tooSimilar(
        "Set a reminder for 7 days after the due date, then a firmer one at 14 days. I'm the founder of Ledgerly.",
        sent,
      ),
    ).toBe(true);
    expect(
      tooSimilar(
        "Ask for a deposit up front on new clients; it filters out the slow payers early.",
        sent,
      ),
    ).toBe(false);
  });

  it("takes the first words of a reply as its opening", () => {
    expect(openingOf("Set a reminder for 7 days after the due date, then more.")).toBe(
      "Set a reminder for 7 days after the",
    );
  });
});

describe("draftCap", () => {
  it("defaults to 50 per platform per day, enough for a first run's cards, and reads a sane override", () => {
    expect(draftCap({})).toBe(50);
    expect(draftCap({ REPLY_DRAFTS_DAILY_CAP: "25" })).toBe(25);
    expect(draftCap({ REPLY_DRAFTS_DAILY_CAP: "100" })).toBe(100);
    expect(draftCap({ REPLY_DRAFTS_DAILY_CAP: "0" })).toBe(50);
    expect(draftCap({ REPLY_DRAFTS_DAILY_CAP: "abc" })).toBe(50);
    expect(draftCap({ REPLY_DRAFTS_DAILY_CAP: "500" })).toBe(50);
  });
});

describe("trimToFit (a last resort so every card gets a suggestion)", () => {
  const long = {
    help: "Send a reminder 7 days after the due date, then a firmer one at 14 days, and keep each one short and polite so clients do not feel pushed.",
    product_line:
      "I'm the founder of Ledgerly, which sends those reminders for you. It also tracks who paid.",
  };

  it("cuts a long draft down to one sentence each and fits the word cap", () => {
    expect(checkDraft(long, "reddit", "Ledgerly")).toContain("too_long");
    const fixed = trimToFit(long);
    expect(wordCount(`${fixed.help} ${fixed.product_line}`)).toBeLessThanOrEqual(MAX_DRAFT_WORDS);
    expect(checkDraft(fixed, "reddit", "Ledgerly")).toEqual([]);
    expect(fixed.product_line).toBe(
      "I'm the founder of Ledgerly, which sends those reminders for you.",
    );
  });

  it("leaves a draft that already fits as it is", () => {
    const ok = {
      help: "Send a reminder at day 7.",
      product_line: "I built Ledgerly, which does it.",
    };
    expect(trimToFit(ok)).toEqual(ok);
  });
});
