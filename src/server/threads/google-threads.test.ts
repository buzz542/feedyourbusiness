import { describe, expect, it, vi } from "vitest";
import {
  cacheable,
  DAILY_SEARCH_LIMIT,
  findThreads,
  MAX_SEARCHES,
  SearchBudgetSpent,
  threadTerms,
  withBudget,
} from "./google-threads";

const thread = (id: string, position = 1) => ({
  url: `https://www.reddit.com/r/SaaS/comments/${id}/x/`,
  community: "r/SaaS",
  title: `Thread ${id}`,
  position,
});

describe("threadTerms", () => {
  it("keeps the first five distinct terms of three characters or more", () => {
    expect(
      threadTerms(["crm", "CRM", " a ", "invoices", "b", "x1y", "late payments", "six", "seven"]),
    ).toEqual(["crm", "invoices", "x1y", "late payments", "six"]);
    expect(MAX_SEARCHES).toBe(5);
  });
});

describe("findThreads", () => {
  it("searches each term once and shows each thread once, under the first search", async () => {
    const search = vi.fn(async (term: string) =>
      term === "crm" ? [thread("a"), thread("b", 3)] : [thread("b"), thread("c")],
    );
    const view = await findThreads(["crm", "invoices"], search);
    expect(search).toHaveBeenCalledTimes(2);
    expect(view).toEqual({
      kind: "ready",
      groups: [
        { term: "crm", threads: [thread("a"), thread("b", 3)], failed: false },
        { term: "invoices", threads: [thread("c")], failed: false },
      ],
    });
  });

  it("marks one failed search and still shows the rest", async () => {
    const search = vi.fn(async (term: string) => {
      if (term === "bad") throw new Error("vendor");
      return [thread("a")];
    });
    const view = await findThreads(["bad", "good"], search);
    expect(view).toMatchObject({
      kind: "ready",
      groups: [
        { term: "bad", failed: true, threads: [] },
        { term: "good", failed: false },
      ],
    });
  });

  it("is failed, never empty, when every search fails; and asks for terms when there are none", async () => {
    const search = vi.fn(async () => {
      throw new Error("vendor down");
    });
    expect(await findThreads(["crm", "invoices"], search)).toEqual({ kind: "failed" });
    expect(await findThreads(["", "a"], search)).toEqual({ kind: "no_terms" });
  });
});

describe("the daily search budget (code review, 13 Dec 2026)", () => {
  it("reserves before every vendor search and never calls the vendor once the budget is spent", async () => {
    let left = 2;
    const reserve = vi.fn(async () => left-- > 0);
    const search = vi.fn(async () => [thread("a")]);
    const view = await findThreads(["one", "two", "three"], withBudget(reserve, search));
    expect(reserve).toHaveBeenCalledTimes(3);
    expect(search).toHaveBeenCalledTimes(2);
    expect(view).toMatchObject({ kind: "ready", groups: [{}, {}, { failed: true }] });
    await expect(withBudget(async () => false, search)("x")).rejects.toBeInstanceOf(
      SearchBudgetSpent,
    );
    expect(DAILY_SEARCH_LIMIT).toBe(10);
  });

  it("caches a day only a result where at least half the searches worked", () => {
    const g = (failed: boolean) => ({ term: "t", threads: [], failed });
    expect(cacheable({ kind: "ready", groups: [g(false), g(true)] })).toBe(true);
    expect(cacheable({ kind: "ready", groups: [g(false), g(true), g(true)] })).toBe(false);
    expect(cacheable({ kind: "failed" })).toBe(false);
    expect(cacheable({ kind: "no_terms" })).toBe(true);
  });
});
