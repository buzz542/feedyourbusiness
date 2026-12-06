import { describe, expect, it } from "vitest";
import {
  CORRECTIONS,
  INTENT_LABELS,
  parseRivalParams,
  rivalHref,
  toRivalCard,
  type RivalRow,
} from "./rivals";

const ID = "00000000-0000-4000-8000-000000000001";
const row: RivalRow = {
  id: "c1",
  competitor_id: ID,
  rival_intent: "switching",
  rival_intent_score: 91,
  rival_issue: "pricing",
  rival_summary: "Finds the rival too expensive.",
  switching: true,
  source: "reddit",
  community: "r/SaaS",
  url: "https://example.test/p/1",
  posted_at: "2026-12-06T09:00:00Z",
};

describe("rival filters", () => {
  it("reads a competitor and an intent, and ignores anything else", () => {
    expect(parseRivalParams({ rival: ID, intent: "switching" })).toEqual({
      rival: ID,
      intent: "switching",
      page: 1,
    });
    expect(parseRivalParams({ rival: "x", intent: "angry", page: "99" })).toEqual({
      rival: undefined,
      intent: undefined,
      page: 1,
    });
    expect(parseRivalParams({ rival: [ID, "y"] }).rival).toBe(ID);
  });

  it("builds addresses with defaults left out and the page reset", () => {
    const filter = parseRivalParams({ intent: "complaint", page: "3" });
    expect(rivalHref(filter, { intent: undefined })).toBe("/app/rivals");
    expect(rivalHref(filter, { rival: ID })).toBe(`/app/rivals?rival=${ID}&intent=complaint`);
    expect(rivalHref(filter, { page: 4 })).toBe("/app/rivals?intent=complaint&page=4");
  });

  it("says each intent in plain words and allows a 'not about this rival' correction", () => {
    expect(Object.values(INTENT_LABELS)).toEqual([
      "Wants to leave",
      "Looking at alternatives",
      "Complaining",
      "Mentions it",
    ]);
    expect(CORRECTIONS).toContain("not_about_rival");
  });
});

describe("toRivalCard", () => {
  it("carries our labels and a link, and no post text or author", () => {
    const card = toRivalCard(row, null);
    expect(card).toMatchObject({ intent: "switching", score: 91, issue: "pricing" });
    expect(Object.keys(card).join(" ")).not.toMatch(/excerpt|author|handle|text/i);
  });

  it("reads an older label with no intent from its switching flag", () => {
    expect(toRivalCard({ ...row, rival_intent: null, rival_intent_score: null }, null).intent).toBe(
      "switching",
    );
    expect(
      toRivalCard({ ...row, rival_intent: null, rival_intent_score: null, switching: false }, null)
        .intent,
    ).toBeNull();
  });

  it("keeps what the user marked", () => {
    expect(toRivalCard(row, "complaint").marked).toBe("complaint");
  });
});
