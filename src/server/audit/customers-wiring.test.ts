import { describe, expect, it, vi } from "vitest";
import { rateForAudit } from "@/server/classify/classifier";
import { toSearchPosts } from "./customers-wiring";

/** The customers step's glue (the founder, 13 Dec 2026), from invented data. */

describe("toSearchPosts", () => {
  it("keeps the link, community, words and time, and drops the author entirely", () => {
    const posts = toSearchPosts([
      {
        externalId: "abc",
        url: "https://www.reddit.com/r/SaaS/comments/abc/x/",
        excerpt: "Is there a tool for this?",
        postedAt: new Date("2026-12-10T08:00:00Z"),
        authorKey: "invented-author-key",
        community: "r/SaaS",
        termId: "t1",
        nsfw: false,
      },
    ]);
    expect(posts).toEqual([
      {
        id: "abc",
        url: "https://www.reddit.com/r/SaaS/comments/abc/x/",
        community: "r/SaaS",
        excerpt: "Is there a tool for this?",
        postedAt: new Date("2026-12-10T08:00:00Z"),
      },
    ]);
    expect(JSON.stringify(posts)).not.toContain("invented-author-key");
  });
});

describe("rateForAudit", () => {
  const profile = {
    name: "Acme",
    oneLiner: "The product at acme.example",
    description: "Buyers ask: how do I find customers?",
    audience: null,
    aliases: [],
    competitors: [],
  };

  it("asks the cheap model, charges no product, and sends only id, source, community and excerpt", async () => {
    const callStructured = vi.fn<(call: unknown) => Promise<unknown>>(async () => ({
      results: [
        {
          id: "p1",
          relevance: 90,
          category: "looking_for_tool",
          reason: "Asks for a tool like yours.",
          highlight: "",
          tool_mentioned: null,
          competitor_key: null,
          rival: null,
        },
      ],
    }));
    const labels = await rateForAudit({ callStructured } as never, profile, [
      { id: "p1", source: "reddit", community: "r/SaaS", excerpt: "Is there a tool for this?" },
    ]);
    const call = callStructured.mock.calls[0]![0] as unknown as Record<string, unknown>;
    expect(call.productId).toBeNull();
    expect(call.task).toBe("classify");
    expect(call.model).toBe("claude-haiku-5-5");
    expect(JSON.parse(String(call.input))).toEqual([
      { id: "p1", source: "reddit", community: "r/SaaS", excerpt: "Is there a tool for this?" },
    ]);
    expect(labels).toMatchObject([{ id: "p1", relevance: 90, category: "looking_for_tool" }]);
  });

  it("makes no call for no posts, and refuses a batch over 20", async () => {
    const callStructured = vi.fn();
    expect(await rateForAudit({ callStructured } as never, profile, [])).toEqual([]);
    expect(callStructured).not.toHaveBeenCalled();
    const many = Array.from({ length: 21 }, (_, i) => ({
      id: `p${i}`,
      source: "reddit",
      community: null,
      excerpt: "x",
    }));
    await expect(rateForAudit({ callStructured } as never, profile, many)).rejects.toThrow(
      RangeError,
    );
  });
});
