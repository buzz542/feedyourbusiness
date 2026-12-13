import { describe, expect, it } from "vitest";
import { FakeLlmClient, FakeUsageStore } from "@/server/llm/fakes";
import { createLlm } from "@/server/llm/llm";
import type { LlmReply, LlmRequest } from "@/server/llm/ports";
import { OwnSiteError, type OwnSitePage } from "@/server/net/own-site";
import { FakeEngine, MemoryAuditStore } from "./fakes";
import {
  claimAudit,
  deleteAudit,
  emailReport,
  loadAudit,
  runFromDraft,
  startAudit,
  startRun,
  type StartDeps,
} from "./service";
import type { RunDeps } from "./run";
import { buildReport } from "./rules";

const NOW = new Date("2026-12-06T10:00:00Z");
const reply = (parts: unknown): LlmReply => ({
  stopReason: "end_turn",
  text: JSON.stringify(parts),
  usage: { inputTokens: 900, outputTokens: 150, cacheReadTokens: 0, cacheWriteTokens: 0 },
});
const QUESTIONS = Array.from(
  { length: 12 },
  (_, i) => `What is the best invoicing tool for case ${i}?`,
);

function make(
  over: Partial<StartDeps> = {},
  replies: ConstructorParameters<typeof FakeLlmClient>[0] = [],
) {
  const store = new MemoryAuditStore();
  const client = new FakeLlmClient(replies);
  const llm = createLlm({
    client,
    usage: new FakeUsageStore(),
    clock: { now: () => NOW },
    caps: { productMonthlyUsd: 3, dailyUsd: 25 },
  });
  const fetched: string[] = [];
  const deps: StartDeps = {
    open: true,
    store,
    llm,
    reader: {
      fetchPage: async (url: string): Promise<OwnSitePage> => {
        fetched.push(url);
        if (url.endsWith("/robots.txt")) throw new OwnSiteError("network", "x", "none");
        return {
          url,
          contentType: "text/html",
          body: "<html><body><p>Invoices that chase themselves.</p></body></html>",
        };
      },
      now: () => 0,
    },
    clock: { now: () => NOW },
    limits: { ip: 3, email: 2, global: 40 },
    hashIp: (ip) => `hash(${ip})`,
    ...over,
  };
  return { deps, store, client, fetched };
}

describe("starting an audit", () => {
  it("makes the audit and a first list of questions, hashing the address", async () => {
    const { deps, store } = make({}, [reply({ brand: "Ledgerly", questions: QUESTIONS })]);
    const result = await startAudit(deps, {
      url: "ledgerly.com",
      email: " Maker@Example.test ",
      ip: "203.0.113.9",
    });
    expect(result.ok).toBe(true);
    const row = [...store.rows.values()][0]!;
    expect(row).toMatchObject({
      email: "maker@example.test",
      domain: "ledgerly.com",
      brand: "Ledgerly",
    });
    expect(row.questions).toHaveLength(12);
    expect(JSON.stringify(row)).not.toContain("203.0.113.9");
  });

  it("still makes the audit when the questions cannot be written", async () => {
    const { deps, store } = make({}, [new Error("down"), new Error("down")]);
    const result = await startAudit(deps, {
      url: "https://ledgerly.com",
      email: "a@b.test",
      ip: "1",
    });
    expect(result.ok).toBe(true);
    expect([...store.rows.values()][0]).toMatchObject({ brand: "Ledgerly", questions: [] });
  });

  it("refuses when closed, before touching the network", async () => {
    const { deps, fetched, store } = make({ open: false });
    expect(await startAudit(deps, { url: "ledgerly.com", email: "a@b.test", ip: "1" })).toEqual({
      ok: false,
      error: "closed",
    });
    expect(fetched).toEqual([]);
    expect(store.rows.size).toBe(0);
  });

  it.each([
    ["a platform link", "https://x.com/someone", "a@b.test", "invalid_url"],
    ["a profile", "https://github.com/someone", "a@b.test", "invalid_url"],
    ["no site", "not a site", "a@b.test", "invalid_url"],
    ["an email as the site", "me@ledgerly.com", "a@b.test", "invalid_url"],
    ["a bad email", "ledgerly.com", "nope", "invalid_email"],
  ])("refuses %s", async (_n, url, email, error) => {
    const { deps, fetched, store } = make();
    expect(await startAudit(deps, { url, email, ip: "1" })).toEqual({ ok: false, error });
    expect(fetched).toEqual([]);
    expect(store.rows.size).toBe(0);
  });

  it("says rate_limited when the store refuses, and unavailable when it throws", async () => {
    const limited = make();
    limited.store.create = async () => ({ status: "ip_limit" });
    expect(
      await startAudit(limited.deps, { url: "ledgerly.com", email: "a@b.test", ip: "1" }),
    ).toEqual({
      ok: false,
      error: "rate_limited",
    });
    const broken = make();
    broken.store.create = async () => {
      throw new Error("db");
    };
    expect(
      await startAudit(broken.deps, { url: "ledgerly.com", email: "a@b.test", ip: "1" }),
    ).toEqual({
      ok: false,
      error: "unavailable",
    });
  });
});

describe("running from the draft", () => {
  async function drafted() {
    const base = make({}, [reply({ brand: "Ledgerly", questions: QUESTIONS })]);
    const started = await startAudit(base.deps, {
      url: "ledgerly.com",
      email: "a@b.test",
      ip: "1",
    });
    if (!started.ok) throw new Error("setup");
    const extractor = (req: LlmRequest): LlmReply => {
      const { answers } = JSON.parse(req.input) as { answers: { id: number }[] };
      return reply({ answers: answers.map((a) => ({ id: a.id, brands: ["Xero"] })) });
    };
    const engine = new FakeEngine("test-engine", () => ({ text: "Xero", citations: [] }));
    const run: RunDeps = {
      engine,
      llm: createLlm({
        client: new FakeLlmClient([extractor]),
        usage: new FakeUsageStore(),
        clock: { now: () => NOW },
        caps: { productMonthlyUsd: 3, dailyUsd: 25 },
      }),
      store: base.store,
      mailer: null,
      clock: { now: () => NOW },
      nowMs: () => 0,
      appUrl: "https://app.example.test",
      maySpend: async () => true,
    };
    return { run, token: started.token, engine, store: base.store };
  }

  it("claims the audit once and runs it with the visitor's own questions", async () => {
    const { run, token, engine, store } = await drafted();
    const mine = [...QUESTIONS.slice(0, 10), "Which tool should a two person studio use?"];
    const result = await startRun({ run, clock: { now: () => NOW } }, token, {
      brand: "Ledgerly",
      questions: mine,
    });
    expect(result).toEqual({ ok: true, outcome: "done" });
    expect(engine.asked.sort()).toEqual([...mine].sort());
    expect((await store.load(token))!.status).toBe("done");
    expect(
      await startRun({ run, clock: { now: () => NOW } }, token, {
        brand: "Ledgerly",
        questions: mine,
      }),
    ).toEqual({
      ok: false,
      error: "already_started",
    });
    expect(engine.asked).toHaveLength(11);
  });

  it("tells the caller the run has started, before the questions are asked, once (13 Dec 2026)", async () => {
    const { run, token, store } = await drafted();
    const seen: Array<{ status: string | undefined; brand: string; questions: number }> = [];
    const onStarted = async (a: {
      token: string;
      brand: string;
      domain: string;
      questions: string[];
    }) => {
      seen.push({
        status: (await store.load(a.token))?.status,
        brand: a.brand,
        questions: a.questions.length,
      });
    };
    const mine = QUESTIONS.slice(0, 10);
    await startRun({ run, clock: { now: () => NOW }, onStarted }, token, {
      brand: "Ledgerly",
      questions: mine,
    });
    expect(seen).toEqual([{ status: "running", brand: "Ledgerly", questions: 10 }]);
    await startRun({ run, clock: { now: () => NOW }, onStarted }, token, {
      brand: "Ledgerly",
      questions: mine,
    });
    expect(seen).toHaveLength(1);
  });

  it("runs the audit even when the started hook throws", async () => {
    const { run, token } = await drafted();
    const result = await startRun(
      {
        run,
        clock: { now: () => NOW },
        onStarted: async () => {
          throw new Error("vendor down");
        },
      },
      token,
      { brand: "Ledgerly", questions: QUESTIONS.slice(0, 10) },
    );
    expect(result).toEqual({ ok: true, outcome: "done" });
  });

  it.each([
    ["too few", QUESTIONS.slice(0, 9), "Ledgerly", "too_few"],
    [
      "too many",
      [...QUESTIONS, "a", "b", "c", "d"].map((q, i) => (i > 11 ? `${q} extra question ${i}?` : q)),
      "Ledgerly",
      "too_many",
    ],
    [
      "a link in a question",
      [...QUESTIONS.slice(0, 10), "Is https://rival.example good for me?"],
      "Ledgerly",
      "invalid",
    ],
    ["a bad brand", QUESTIONS, "see https://x.example", "brand"],
  ])("refuses %s and leaves the audit a draft", async (_n, questions, brand, error) => {
    const { run, token, engine, store } = await drafted();
    expect(await startRun({ run, clock: { now: () => NOW } }, token, { brand, questions })).toEqual(
      {
        ok: false,
        error,
      },
    );
    expect((await store.load(token))!.status).toBe("draft");
    expect(engine.asked).toHaveLength(0);
  });

  it("stays closed, leaving the audit a draft, once the audit's own daily dollars are spent", async () => {
    const { run, token, engine, store } = await drafted();
    for (const maySpend of [async () => false, async () => Promise.reject(new Error("down"))]) {
      expect(
        await startRun({ run: { ...run, maySpend }, clock: { now: () => NOW } }, token, {
          brand: "Ledgerly",
          questions: QUESTIONS,
        }),
      ).toEqual({ ok: false, error: "closed" });
      expect((await store.load(token))!.status).toBe("draft");
      expect(engine.asked).toHaveLength(0);
    }
    expect(
      (
        await startRun(
          { run: { ...run, maySpend: async () => true }, clock: { now: () => NOW } },
          token,
          {
            brand: "Ledgerly",
            questions: QUESTIONS,
          },
        )
      ).ok,
    ).toBe(true);
  });

  it("is closed without a run setup, and unknown tokens are not found", async () => {
    const { run } = await drafted();
    expect(
      await startRun({ run: null, clock: { now: () => NOW } }, "x", {
        brand: "B",
        questions: QUESTIONS,
      }),
    ).toEqual({
      ok: false,
      error: "closed",
    });
    expect(
      await startRun({ run, clock: { now: () => NOW } }, "f".repeat(64), {
        brand: "B",
        questions: QUESTIONS,
      }),
    ).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("deletes an audit for the link holder", async () => {
    const { token, store } = await drafted();
    expect(await deleteAudit(store, token)).toBe(true);
    expect(await store.load(token)).toBeNull();
    expect(await deleteAudit(store, token)).toBe(false);
  });
});

describe("a run that never finished", () => {
  it("reads as running for a few minutes, then as failed", async () => {
    const store = new MemoryAuditStore();
    const made = await store.create({
      url: "https://a.test/",
      domain: "a.test",
      email: "a@b.test",
      ipHash: "x",
      now: NOW,
      limits: { ip: 3, email: 2, global: 40 },
    });
    if (made.status !== "ok") throw new Error("setup");
    await store.claim(made.token, "A", QUESTIONS, NOW);
    expect((await loadAudit(store, made.token, new Date(NOW.getTime() + 60_000)))!.status).toBe(
      "running",
    );
    expect((await loadAudit(store, made.token, new Date(NOW.getTime() + 6 * 60_000)))!.status).toBe(
      "failed",
    );
    expect(await loadAudit(store, "f".repeat(64), NOW)).toBeNull();
  });
});

describe("claiming an audit into an account (PAID-FIX F1)", () => {
  const USER = "00000000-0000-4000-8000-0000000000a1";
  const OTHER = "00000000-0000-4000-8000-0000000000b2";
  async function finished() {
    const store = new MemoryAuditStore();
    const made = await store.create({
      url: "https://a.test/",
      domain: "a.test",
      email: "visitor@b.test",
      ipHash: "x",
      now: NOW,
      limits: { ip: 3, email: 2, global: 40 },
    });
    if (made.status !== "ok") throw new Error("setup");
    await store.claim(made.token, "A", QUESTIONS, NOW);
    return { store, token: made.token };
  }

  it("claims a finished audit once, for one user, and forgets the visitor's email", async () => {
    const { store, token } = await finished();
    expect(await claimAudit(store, token, USER, NOW)).toBe("not_ready");
    await store.finish(token, { brand: "A" } as never, NOW);
    expect(await claimAudit(store, token, USER, NOW)).toBe("claimed");
    expect(await claimAudit(store, token, USER, NOW)).toBe("already_yours");
    expect(await claimAudit(store, token, OTHER, NOW)).toBe("taken");
    const row = await store.load(token);
    expect(row?.email).toBeNull();
    expect(row?.claimedAt).toEqual(NOW);
    expect(row?.ownerId).toBe(USER);
  });

  it("keeps only the cited domains once claimed: no page paths (founder, 8 Dec 2026)", async () => {
    const { store, token } = await finished();
    const built = buildReport({
      engine: "e",
      brand: "A",
      domain: "a.test",
      items: [
        {
          question: QUESTIONS[0]!,
          answer: {
            brands: ["Xero"],
            citations: ["https://g2.com/reviews/x", "https://zapier.com/blog/best/"],
            askedAt: NOW,
          },
        },
      ],
    });
    await store.finish(token, built, NOW);
    expect(JSON.stringify((await store.load(token))?.result)).toContain("https://g2.com/reviews/x");
    expect(await claimAudit(store, token, USER, NOW)).toBe("claimed");
    const kept = (await store.load(token))!.result!;
    expect(JSON.stringify(kept)).not.toMatch(/https?:|\/reviews|\/blog/);
    expect(kept.sources.map((s) => [s.domain, s.urls])).toEqual([
      ["g2.com", []],
      ["zapier.com", []],
    ]);
    expect(kept.perQuestion).toEqual(built.perQuestion);
  });

  it("answers not_ready for a report whose sources list is malformed, as claim_ai_audit does", async () => {
    const { store, token } = await finished();
    await store.finish(token, { brand: "A", sources: "g2.com" } as never, NOW);
    expect(await claimAudit(store, token, USER, NOW)).toBe("not_ready");
    expect((await store.load(token))?.ownerId).toBeNull();
  });

  it("never deletes a claimed audit through the report link, and deletes an unclaimed one", async () => {
    const { store, token } = await finished();
    await store.finish(token, { brand: "A" } as never, NOW);
    await claimAudit(store, token, USER, NOW);
    expect(await deleteAudit(store, token)).toBe(false);
    expect(await store.load(token)).not.toBeNull();
    const other = await finished();
    expect(await deleteAudit(other.store, other.token)).toBe(true);
    expect(await other.store.load(other.token)).toBeNull();
  });

  it("refuses an audit past its 30 days, and stops at 20 claimed audits per account", async () => {
    const { store, token } = await finished();
    await store.finish(token, { brand: "A" } as never, NOW);
    const late = new Date(NOW.getTime() + 31 * 24 * 3600_000);
    expect(await claimAudit(store, token, USER, late)).toBe("not_found");

    const many = new MemoryAuditStore();
    const make = async () => {
      const made = await many.create({
        url: "https://a.test/",
        domain: "a.test",
        email: "v@b.test",
        ipHash: "x",
        now: NOW,
        limits: { ip: 3, email: 2, global: 40 },
      });
      if (made.status !== "ok") throw new Error("setup");
      await many.claim(made.token, "A", QUESTIONS, NOW);
      await many.finish(made.token, { brand: "A" } as never, NOW);
      return made.token;
    };
    for (let i = 0; i < 20; i++)
      expect(await claimAudit(many, await make(), USER, NOW)).toBe("claimed");
    expect(await claimAudit(many, await make(), USER, NOW)).toBe("limit");
  });

  it("refuses a malformed token or user id without asking the store", async () => {
    const { store, token } = await finished();
    let asked = 0;
    const counting = Object.assign(store, {
      claimForAccount: async () => (asked++, "claimed" as const),
    });
    expect(await claimAudit(counting, "not-a-token", USER, NOW)).toBe("not_found");
    expect(await claimAudit(counting, token, "not-a-uuid", NOW)).toBe("not_found");
    expect(asked).toBe(0);
  });

  it("reads a store failure as unavailable, never as claimed", async () => {
    const { store, token } = await finished();
    const broken = Object.assign(store, {
      claimForAccount: async () => {
        throw new Error("down");
      },
    });
    expect(await claimAudit(broken, token, USER, NOW)).toBe("unavailable");
  });
});

describe("the email is optional (the founder's brief, 10 Dec 2026)", () => {
  it("starts an audit with no email once the optional switch is on", async () => {
    const { deps, store } = make({ emailOptional: true }, [
      reply({ brand: "Ledgerly", questions: QUESTIONS }),
    ]);
    const result = await startAudit(deps, { url: "ledgerly.com", email: "", ip: "1" });
    expect(result.ok).toBe(true);
    if (result.ok) expect((await store.load(result.token))!.email).toBeNull();
  });

  it("still checks an email that is given", async () => {
    const { deps } = make({ emailOptional: true });
    expect(await startAudit(deps, { url: "ledgerly.com", email: "nope", ip: "1" })).toEqual({
      ok: false,
      error: "invalid_email",
    });
  });

  it("still requires one while the switch is off (production before the migration)", async () => {
    const { deps } = make();
    expect(await startAudit(deps, { url: "ledgerly.com", email: "", ip: "1" })).toEqual({
      ok: false,
      error: "invalid_email",
    });
  });
});

describe("running straight from the drafted questions", () => {
  async function drafted(questions = QUESTIONS) {
    const base = make({ emailOptional: true }, [reply({ brand: "Ledgerly", questions })]);
    const started = await startAudit(base.deps, { url: "ledgerly.com", email: "", ip: "1" });
    if (!started.ok) throw new Error("setup");
    const extractor = (req: LlmRequest): LlmReply => {
      const { answers } = JSON.parse(req.input) as { answers: { id: number }[] };
      return reply({ answers: answers.map((a) => ({ id: a.id, brands: ["Xero"] })) });
    };
    const engine = new FakeEngine("test-engine", () => ({ text: "Xero", citations: [] }));
    const run: RunDeps = {
      engine,
      llm: createLlm({
        client: new FakeLlmClient([extractor]),
        usage: new FakeUsageStore(),
        clock: { now: () => NOW },
        caps: { productMonthlyUsd: 3, dailyUsd: 25 },
      }),
      store: base.store,
      mailer: null,
      clock: { now: () => NOW },
      nowMs: () => 0,
      appUrl: "https://app.example.test",
      maySpend: async () => true,
    };
    return { run, token: started.token, engine, store: base.store };
  }

  it("asks the questions the site reading wrote, with no form in between", async () => {
    const { run, token, engine, store } = await drafted();
    expect(await runFromDraft({ run, clock: { now: () => NOW } }, token)).toEqual({
      ok: true,
      outcome: "done",
    });
    expect(engine.asked.sort()).toEqual([...QUESTIONS].sort());
    expect((await store.load(token))!.status).toBe("done");
  });

  it("says too_few when the site gave too few questions, so the visitor writes their own", async () => {
    const { run, token, engine } = await drafted(QUESTIONS.slice(0, 3));
    expect(await runFromDraft({ run, clock: { now: () => NOW } }, token)).toEqual({
      ok: false,
      error: "too_few",
    });
    expect(engine.asked).toEqual([]);
  });

  it("refuses an unknown token", async () => {
    const { run } = await drafted();
    expect(await runFromDraft({ run, clock: { now: () => NOW } }, "f".repeat(64))).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("emailing a finished report", () => {
  const done = async () => {
    const store = new MemoryAuditStore();
    const made = await store.create({
      url: "https://ledgerly.com/",
      domain: "ledgerly.com",
      email: null,
      ipHash: "h",
      now: NOW,
      limits: { ip: 3, email: 2, global: 40 },
    });
    if (made.status !== "ok") throw new Error("setup");
    await store.claim(made.token, "Ledgerly", QUESTIONS, NOW);
    const report = buildReport({
      engine: "test-engine",
      brand: "Ledgerly",
      domain: "ledgerly.com",
      items: QUESTIONS.map((question) => ({
        question,
        answer: { brands: ["Xero"], citations: [], askedAt: NOW },
      })),
      now: NOW,
    });
    await store.finish(made.token, report, NOW);
    return { store, token: made.token };
  };

  it("saves the email once and sends the report link, with no answer text", async () => {
    const { store, token } = await done();
    const sent: { to: string; text: string }[] = [];
    const mailer = { send: async (m: { to: string; text: string }) => void sent.push(m) };
    const deps = { store, mailer, appUrl: "https://app.example.test", clock: { now: () => NOW } };
    expect(await emailReport(deps, token, "Me@Example.test", 2)).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("me@example.test");
    expect(sent[0]!.text).toContain(`https://app.example.test/ai-audit/${token}`);
    expect(await emailReport(deps, token, "other@example.test", 2)).toBe("already");
    expect(sent).toHaveLength(1);
    // Never a second email, even to the same address: no repeated mail from one link.
    expect(await emailReport(deps, token, "me@example.test", 2)).toBe("already");
    expect(sent).toHaveLength(1);
  });

  it("refuses a bad email and an unfinished audit, and says when email is not set up", async () => {
    const { store, token } = await done();
    const deps = {
      store,
      mailer: null,
      appUrl: "https://app.example.test",
      clock: { now: () => NOW },
    };
    expect(await emailReport(deps, token, "x@example.test", 2)).toBe("unavailable");
    const withMail = { ...deps, mailer: { send: async () => undefined } };
    expect(await emailReport(withMail, token, "not an email", 2)).toBe("invalid");
    expect(await emailReport(withMail, "f".repeat(64), "x@example.test", 2)).toBe("not_found");
  });
});
