import { describe, expect, it, vi } from "vitest";
import { findThreads, MAX_SEARCHES, threadTerms } from "./google-threads";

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
