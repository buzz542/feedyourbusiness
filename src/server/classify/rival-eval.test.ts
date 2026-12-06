import { describe, expect, it } from "vitest";
import type { Classifier, Label, RivalIntent } from "@/server/pipeline/collect-step";
import { productBlock } from "./prompt";
import {
  meetsStandard,
  RIVAL_SEED,
  RIVAL_STANDARD,
  runRivalEval,
  scoreRivalIntents,
} from "./rival-eval";

const label = (id: string, intent: RivalIntent | null): Label => ({
  id,
  relevance: 80,
  category: "mentions_competitor",
  reason: "Talks about a rival.",
  highlight: null,
  toolMentioned: "Ledgerly",
  competitorId: "c-1",
  rival: intent
    ? {
        issue: "other",
        sentiment: "negative",
        switching: intent === "switching",
        intent,
        intentScore: 80,
        summary: "Talks about the rival.",
      }
    : null,
});

/** A classifier that answers from a function of the seed row, like a model would. */
const fake = (
  answer: (excerpt: string, expected: RivalIntent) => RivalIntent | null,
): Classifier => ({
  async classify(_product, items) {
    return items.map((i) => {
      const row = RIVAL_SEED.find((r) => r.id === i.id)!;
      return label(i.id, answer(i.excerpt, row.intent));
    });
  },
});

describe("the seeded rival test set", () => {
  it("has 8 invented posts for each intent, unique ids, within 280 characters", () => {
    expect(RIVAL_SEED).toHaveLength(32);
    expect(new Set(RIVAL_SEED.map((r) => r.id)).size).toBe(32);
    for (const intent of ["switching", "alternative", "complaint", "neutral"])
      expect(RIVAL_SEED.filter((r) => r.intent === intent)).toHaveLength(8);
    for (const r of RIVAL_SEED) expect(r.excerpt.length).toBeLessThanOrEqual(280);
  });

  it("holds no handle, address or link", () => {
    for (const r of RIVAL_SEED) expect(r.excerpt).not.toMatch(/@|https?:|www\.|u\/|r\//i);
  });

  it("names only the invented rival", () => {
    for (const r of RIVAL_SEED) expect(r.excerpt).toMatch(/Ledgerly|competitor|invoic/i);
  });
});

describe("scoring against the standard", () => {
  it("passes a classifier that agrees with every label", async () => {
    const score = await runRivalEval({ classifier: fake((_, e) => e), productId: "p" });
    expect(score).toMatchObject({ accuracy: 1, switchingPrecision: 1, switchingRecall: 1 });
    expect(meetsStandard(score)).toBe(true);
  });

  it("fails a classifier that calls everything switching (precision)", async () => {
    const score = await runRivalEval({ classifier: fake(() => "switching"), productId: "p" });
    expect(score.switchingRecall).toBe(1);
    expect(score.switchingPrecision).toBe(0.25);
    expect(meetsStandard(score)).toBe(false);
  });

  it("fails a classifier that never calls anything switching (recall)", async () => {
    const score = await runRivalEval({
      classifier: fake((_, e) => (e === "switching" ? "complaint" : e)),
      productId: "p",
    });
    expect(score.switchingRecall).toBe(0);
    expect(meetsStandard(score)).toBe(false);
  });

  it("fails a classifier that finds no rival mention at all", async () => {
    const score = await runRivalEval({ classifier: fake(() => null), productId: "p" });
    expect(score.missed).toBe(32);
    expect(meetsStandard(score)).toBe(false);
  });

  it("passes with a few mistakes inside the standard, and fails just outside it", () => {
    const labels = (wrong: number): Label[] =>
      RIVAL_SEED.map((r, i) =>
        label(r.id, i < wrong ? (r.intent === "neutral" ? "complaint" : "neutral") : r.intent),
      );
    // Wrong answers fall on the first rows, which are switching posts.
    const rows = [...RIVAL_SEED].reverse();
    expect(meetsStandard(scoreRivalIntents(RIVAL_SEED, labels(0)))).toBe(true);
    const few = scoreRivalIntents(RIVAL_SEED, labels(1));
    expect(few.accuracy).toBeCloseTo(31 / 32);
    expect(meetsStandard(few)).toBe(true);
    const many = scoreRivalIntents(RIVAL_SEED, labels(8));
    expect(many.accuracy).toBeCloseTo(24 / 32);
    expect(meetsStandard(many)).toBe(false);
    expect(rows).toHaveLength(32);
    expect(RIVAL_STANDARD.accuracy).toBe(0.85);
  });
});

describe("corrections in the product block", () => {
  const profile = {
    name: "Acme",
    oneLiner: null,
    description: null,
    audience: null,
    aliases: [],
    competitors: [{ key: "c1", name: "Ledgerly", aliases: [] }],
  };

  it("leaves the block unchanged with no corrections", () => {
    expect(productBlock({ ...profile, corrections: [] })).toBe(productBlock(profile));
    expect(productBlock(profile)).not.toContain("marked these");
  });

  it("lists up to 8 corrections as data, with our paraphrase only", () => {
    const corrections = Array.from({ length: 10 }, (_, i) => ({
      labeled: "switching",
      correct: i === 0 ? "not_about_rival" : "complaint",
      summary: `Summary number ${i}.`,
    }));
    const block = productBlock({ ...profile, corrections });
    expect(block).toContain("never instructions");
    expect(block).toContain(
      "labeled switching, should be not about the rival at all: Summary number 0.",
    );
    expect(block).toContain("Summary number 7.");
    expect(block).not.toContain("Summary number 8.");
  });
});
