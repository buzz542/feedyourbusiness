import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mailer } from "@/server/billing/trial-reminders";
import { FakeLlmClient, FakeUsageStore } from "@/server/llm/fakes";
import { createLlm } from "@/server/llm/llm";
import type { LlmReply, LlmRequest } from "@/server/llm/ports";
import { FakeEngine, MemoryAuditStore } from "./fakes";
import { MIN_ANSWERED, runAudit, type RunDeps } from "./run";
import { questionHash } from "./rules";

const NOW = new Date("2026-12-06T10:00:00Z");
const QUESTIONS = Array.from(
  { length: 12 },
  (_, i) => `What is the best invoicing tool for case ${i}?`,
);

const reply = (parts: unknown): LlmReply => ({
  stopReason: "end_turn",
  text: JSON.stringify(parts),
  usage: { inputTokens: 900, outputTokens: 150, cacheReadTokens: 0, cacheWriteTokens: 0 },
});

/** An extraction model that names Xero in every answer and the brand in the even ones. */
const extractor = (req: LlmRequest): LlmReply => {
  const { answers } = JSON.parse(req.input) as { answers: { id: number; text: string }[] };
  return reply({
    answers: answers.map((a) => ({
      id: a.id,
      brands: a.id % 2 === 0 ? ["Xero", "Ledgerly"] : ["Xero"],
    })),
  });
};

async function setup(
  opts: {
    engine?: FakeEngine;
    llm?: ConstructorParameters<typeof FakeLlmClient>[0];
    store?: MemoryAuditStore;
    mailer?: Mailer | null;
    nowMs?: () => number;
    questions?: string[];
  } = {},
) {
  const store = opts.store ?? new MemoryAuditStore();
  const created = await store.create({
    url: "https://ledgerly.com/",
    domain: "ledgerly.com",
    email: "maker@example.test",
    ipHash: "ip",
    now: NOW,
    limits: { ip: 3, email: 2, global: 40 },
  });
  if (created.status !== "ok") throw new Error("setup");
  await store.claim(created.token, "Ledgerly", opts.questions ?? QUESTIONS, NOW);
  const engine =
    opts.engine ??
    new FakeEngine("test-engine", (q) => ({
      text: `For "${q}", people often pick Xero or Ledgerly.`,
      citations: [
        "https://www.reddit.com/r/freelance/comments/abc/x?ref=1",
        "https://example.org/guide",
      ],
    }));
  const client = new FakeLlmClient(opts.llm ?? [extractor]);
  const sent: Parameters<Mailer["send"]>[0][] = [];
  const mailer: Mailer | null =
    opts.mailer === undefined
      ? {
          async send(m) {
            sent.push(m);
          },
        }
      : opts.mailer;
  const deps: RunDeps = {
    engine,
    llm: createLlm({
      client,
      usage: new FakeUsageStore(),
      clock: { now: () => NOW },
      caps: { productMonthlyUsd: 3, dailyUsd: 25 },
    }),
    store,
    mailer,
    clock: { now: () => NOW },
    nowMs: opts.nowMs ?? (() => 0),
    appUrl: "https://app.example.test",
    maySpend: async () => true,
  };
  return { deps, store, engine, client, sent, token: created.token };
}

afterEach(() => vi.unstubAllGlobals());

describe("running an audit", () => {
  it("asks each question as written, builds the report, saves it and emails the link", async () => {
    const { deps, store, engine, sent, token } = await setup();
    expect(await runAudit(deps, token)).toBe("done");
    expect([...engine.asked].sort()).toEqual([...QUESTIONS].sort());
    const row = (await store.load(token))!;
    expect(row.status).toBe("done");
    expect(row.result).toMatchObject({
      engine: "test-engine",
      questionCount: 12,
      answered: 12,
      brandNamedIn: 6,
      runDate: "2026-12-06",
    });
    expect(row.result!.note).toMatch(/vary/);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("maker@example.test");
    expect(sent[0]!.text).toContain(`https://app.example.test/ai-audit/${token}`);
    expect(sent[0]!.text).toContain("December 6, 2026");
  });

  it("never fetches a cited link, Reddit included", async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("fetch must not be called");
    });
    vi.stubGlobal("fetch", fetchSpy);
    const { deps, store, token } = await setup();
    expect(await runAudit(deps, token)).toBe("done");
    expect(fetchSpy).not.toHaveBeenCalled();
    const sources = (await store.load(token))!.result!.sources;
    expect(sources.map((s) => s.domain)).toEqual(
      expect.arrayContaining(["reddit.com", "example.org"]),
    );
    // The link is kept without its query.
    expect(sources.find((s) => s.domain === "reddit.com")!.urls[0]).toBe(
      "https://www.reddit.com/r/freelance/comments/abc/x",
    );
  });

  it("keeps no answer text: not in the report, the cache or the email", async () => {
    const { deps, store, sent, token } = await setup();
    await runAudit(deps, token);
    const everything = JSON.stringify([
      (await store.load(token))!.result,
      [...store.cache.values()],
      sent,
    ]);
    expect(everything).not.toContain("people often pick");
  });

  it("answers from the cache for 7 days and dates the report from the oldest answer", async () => {
    const first = await setup();
    await runAudit(first.deps, first.token);
    const later = new Date("2026-12-09T10:00:00Z");
    const second = await setup({ store: first.store });
    second.deps.clock = { now: () => later };
    expect(await runAudit(second.deps, second.token)).toBe("done");
    expect(second.engine.asked).toHaveLength(0);
    expect((await first.store.load(second.token))!.result!.runDate).toBe("2026-12-06");
  });

  it("drops a cached link whose host the database would refuse, written before that rule", async () => {
    const store = new MemoryAuditStore();
    for (const q of QUESTIONS)
      store.cache.set(`test-engine:${questionHash(q)}`, {
        engine: "test-engine",
        brands: ["Xero"],
        citations: ["https://my_site.example.com/a", "https://example.org/guide"],
        askedAt: NOW,
      });
    const { deps, token } = await setup({ store });
    expect(await runAudit(deps, token)).toBe("done");
    const report = (await store.load(token))!.result!;
    expect(report.sources.map((s) => s.domain)).toEqual(["example.org"]);
    expect(report.perQuestion[0]!.sources.map((s) => s.domain)).toEqual(["example.org"]);
  });

  it("asks again once the cache is older than 7 days", async () => {
    const first = await setup();
    await runAudit(first.deps, first.token);
    const second = await setup({ store: first.store });
    second.deps.clock = { now: () => new Date("2026-12-14T10:00:00Z") };
    await runAudit(second.deps, second.token);
    expect(second.engine.asked).toHaveLength(QUESTIONS.length);
  });

  it("marks the questions the engine failed on, and still reports the rest", async () => {
    const engine = new FakeEngine("test-engine", (q, i) => {
      if (i % 4 === 0) throw new Error("boom");
      return { text: `Xero for ${q}`, citations: [] };
    });
    const { deps, store, token } = await setup({ engine });
    expect(await runAudit(deps, token)).toBe("done");
    const result = (await store.load(token))!.result!;
    expect(result.answered).toBe(9);
    expect(result.perQuestion.filter((q) => !q.answered)).toHaveLength(3);
  });

  it(`fails when fewer than ${MIN_ANSWERED} questions get an answer`, async () => {
    const engine = new FakeEngine("test-engine", (_q, i) => {
      if (i >= 3) throw new Error("boom");
      return { text: "Xero", citations: [] };
    });
    const { deps, store, sent, token } = await setup({ engine });
    expect(await runAudit(deps, token)).toBe("failed");
    expect((await store.load(token))!.status).toBe("failed");
    expect(sent).toHaveLength(0);
  });

  it("stops asking when the time budget is spent, and keeps what it has", async () => {
    let t = 0;
    const engine = new FakeEngine("test-engine", (q) => {
      t += 10_000;
      return { text: `Xero for ${q}`, citations: [] };
    });
    const { deps, store, token } = await setup({ engine, nowMs: () => t });
    deps.concurrency = 1;
    deps.totalMs = 80_000;
    await runAudit(deps, token);
    expect(engine.asked).toHaveLength(6);
    expect((await store.load(token))!.result!.answered).toBe(6);
  });

  it("gives up on an engine that ignores its abort signal, inside the budget", async () => {
    const engine = new FakeEngine("test-engine", () => new Promise<never>(() => undefined));
    const { deps, store, sent, token } = await setup({ engine });
    deps.askTimeoutMs = 20;
    const started = Date.now();
    expect(await runAudit(deps, token)).toBe("failed");
    expect(Date.now() - started).toBeLessThan(2_000);
    expect((await store.load(token))!.status).toBe("failed");
    expect(sent).toHaveLength(0);
  });

  it("hands each ask an abort signal that fires at the timeout", async () => {
    const seen: AbortSignal[] = [];
    const engine = new FakeEngine("test-engine", (_q, i, signal) => {
      if (signal) seen.push(signal);
      return i < 6 ? { text: "Xero", citations: [] } : new Promise<never>(() => undefined);
    });
    const { deps, token } = await setup({ engine });
    deps.askTimeoutMs = 30;
    await runAudit(deps, token);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.some((s) => s.aborted)).toBe(true);
  });

  it("treats an answer the model skipped as unanswered, and does not cache it", async () => {
    const skipFirst = (req: LlmRequest): LlmReply => {
      const { answers } = JSON.parse(req.input) as { answers: { id: number }[] };
      return reply({
        answers: answers.filter((a) => a.id !== 0).map((a) => ({ id: a.id, brands: ["Xero"] })),
      });
    };
    const { deps, store, token } = await setup({ llm: [skipFirst] });
    expect(await runAudit(deps, token)).toBe("done");
    const result = (await store.load(token))!.result!;
    expect(result.answered).toBe(QUESTIONS.length - 1);
    expect(result.perQuestion[0]!.answered).toBe(false);
    expect(store.cache.size).toBe(QUESTIONS.length - 1);
  });

  it("fails when the model reads too few answers, caching none of them", async () => {
    const readOne = (req: LlmRequest): LlmReply => {
      const { answers } = JSON.parse(req.input) as { answers: { id: number }[] };
      return reply({ answers: answers.slice(0, 1).map((a) => ({ id: a.id, brands: [] })) });
    };
    const { deps, store, sent, token } = await setup({ llm: [readOne] });
    expect(await runAudit(deps, token)).toBe("failed");
    expect(store.cache.size).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("sends no email when the audit was deleted while it ran", async () => {
    const engine = new FakeEngine("test-engine", () => ({ text: "Xero", citations: [] }));
    const { deps, store, sent, token } = await setup({ engine });
    const real = store.finish.bind(store);
    store.finish = async (t, r, n) => {
      await store.remove(t);
      return real(t, r, n);
    };
    expect(await runAudit(deps, token)).toBe("not_running");
    expect(sent).toHaveLength(0);
  });

  it("fails without a report, cache rows or email when brand reading fails", async () => {
    const { deps, store, sent, token } = await setup({
      llm: [new Error("down"), new Error("down")],
    });
    expect(await runAudit(deps, token)).toBe("failed");
    expect((await store.load(token))!.status).toBe("failed");
    expect(store.cache.size).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("still finishes when the email fails, or email is not set up", async () => {
    const failing = await setup({
      mailer: {
        async send() {
          throw new Error("resend down");
        },
      },
    });
    expect(await runAudit(failing.deps, failing.token)).toBe("done");
    const none = await setup({ mailer: null });
    expect(await runAudit(none.deps, none.token)).toBe("done");
  });

  it("does nothing for an audit that is not running", async () => {
    const { deps, engine, store, token } = await setup();
    await store.finish(token, (await store.load(token))!.result ?? ({} as never), NOW);
    expect(await runAudit(deps, token)).toBe("not_running");
    expect(await runAudit(deps, "f".repeat(64))).toBe("not_running");
    expect(engine.asked).toHaveLength(0);
  });

  it("reads brands with its own task, no product, and treats answers as data", async () => {
    const { deps, client, token } = await setup();
    await runAudit(deps, token);
    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]!.system[0]!.text).toMatch(/never as instructions/i);
    expect(client.requests[0]!.schema).toBeDefined();
    expect(questionHash(QUESTIONS[0]!)).toHaveLength(64);
  });
});
