import { describe, expect, it } from "vitest";
import { createCsvExportHandler } from "./csv-handler";
import type { ExportSource } from "./export";

const USER = { id: "00000000-0000-4000-8000-0000000000a1", email: "a@example.test" };
const source: ExportSource = {
  email: USER.email,
  profile: null,
  product: null,
  terms: [],
  competitors: [],
  feed: [{ url: "https://news.ycombinator.com/item?id=1", source: "hackernews", excerpt: "TEXT" }],
  aiAuditRuns: [],
};

const handler = (plan: string | null, user: typeof USER | null = USER) =>
  createCsvExportHandler({
    getUser: async () => user,
    getPlan: async () => plan,
    load: async () => source,
    now: () => new Date("2026-12-11T10:00:00Z"),
  });

describe("the CSV download (docs/TASKS.md GR1)", () => {
  it("sends Growth the Reply feed as CSV, as an attachment, with no post text", async () => {
    const res = await handler("growth")("feed");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="feedyourbusiness-feed-2026-12-11.csv"',
    );
    const body = await res.text();
    expect(body).toContain("https://news.ycombinator.com/item?id=1");
    expect(body).not.toContain("TEXT");
  });

  it("sends Agency the Get found history", async () => {
    const res = await handler("agency")("get-found");
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/^run_date,/);
  });

  it("refuses Founder, Starter and no plan, and anyone signed out", async () => {
    for (const plan of ["pro", "starter", "none", null])
      expect((await handler(plan)("feed")).status).toBe(403);
    expect((await handler("growth", null)("feed")).status).toBe(401);
  });

  it("refuses an unknown kind", async () => {
    expect((await handler("growth")("everything")).status).toBe(400);
  });
});
