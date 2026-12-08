import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ENGINE_SYSTEM } from "@/server/audit/claude-engine";
import { Classification } from "@/server/classify/schema";
import { CLASSIFY_SYSTEM } from "@/server/classify/prompt";
import { Draft, DRAFT_SYSTEM } from "@/server/onboarding/draft";
import { canDraft } from "@/server/drafts/rules";
import { REPLY_TIPS } from "@/server/reply/tips";

/**
 * D8 as changed by the founder on 6 Dec 2026 (docs/PLAN.md 2.2.2): exactly one module may ask a
 * model for reply text, the suggested-reply drafter, with the task "reply". Its answer is checked
 * by checkDraft before anyone sees it, it never drafts Hacker News, and nothing posts it. Every
 * other model call has no field that could carry a reply and no prompt that asks for one.
 */

const ROOT = path.resolve(import.meta.dirname, "../..");
const ALLOWED_TASKS = new Set(["draft", "classify", "synthesize", "preview", "audit"]);
const REPLY_MODULE = "src/server/drafts/drafter.ts";
const REPLY_FIELD = /repl|respon|messag|comment|answer|draft_text|wording/i;
const ASKS_FOR_REPLY =
  /\b(write|draft|compose|suggest|generate)\b[^.]{0,40}\b(reply|replies|response|comment)\b/i;

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) files(full, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

/** Files that make a model call (an object literal passed to callStructured) and their tasks. */
export function modelCalls(sourceFiles: { file: string; text: string }[]) {
  return sourceFiles
    .filter((f) => /(callStructured|searchAnswer)\(\{/.test(f.text))
    .map((f) => ({
      file: f.file,
      tasks: [...f.text.matchAll(/task:\s*"([a-z_]+)"/g)].map((m) => m[1]!),
    }));
}

const fieldNames = (schema: z.ZodType): string[] => {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object")
      for (const [k, v] of Object.entries(node)) {
        if (k === "properties" && v && typeof v === "object") out.push(...Object.keys(v));
        walk(v);
      }
  };
  walk(z.toJSONSchema(schema));
  return out;
};

/** A sentence that asks for reply text, unless it forbids it. */
const asksForReply = (prompt: string) =>
  prompt
    .split(/(?<=[.!?])\s+/)
    .some((s) => ASKS_FOR_REPLY.test(s) && !/\bnever\b|\bnot\b|\bno\b/i.test(s));

describe("D8: reply text comes only from the checked drafter", () => {
  const source = files(path.join(ROOT, "src")).map((file) => ({
    file: path.relative(ROOT, file),
    text: readFileSync(file, "utf8"),
  }));

  it("calls the model only from known modules; only the drafter has the reply task", () => {
    const calls = modelCalls(source);
    expect(calls.map((c) => c.file).sort()).toEqual([
      // The free audit reads brand names out of an AI engine's answers and writes buyer
      // questions from the visitor's own site. Neither writes text for anyone to post.
      "src/server/audit/claude-engine.ts",
      "src/server/audit/extract.ts",
      "src/server/audit/generate.ts",
      // The weekly Build synthesis (docs/PLAN.md 8.4): themes in its own words, task "synthesize".
      "src/server/build/synthesis.ts",
      "src/server/classify/classifier.ts",
      REPLY_MODULE,
      "src/server/onboarding/draft.ts",
    ]);
    for (const call of calls) {
      const allowed = call.file === REPLY_MODULE ? new Set(["reply"]) : ALLOWED_TASKS;
      for (const task of call.tasks) expect(allowed).toContain(task);
    }
  });

  it("keeps the audit task inside the audit modules", () => {
    const outside = (calls: ReturnType<typeof modelCalls>) =>
      calls
        .filter((c) => c.tasks.includes("audit") && !c.file.startsWith("src/server/audit/"))
        .map((c) => c.file);
    expect(outside(modelCalls(source))).toEqual([]);
    const planted = modelCalls([
      { file: "src/server/classify/classifier.ts", text: 'llm.callStructured({ task: "audit" })' },
    ]);
    expect(outside(planted)).toEqual(["src/server/classify/classifier.ts"]);
  });

  it("lets only the audit's engine use web search, with the audit task", () => {
    const searching = (files: { file: string; text: string }[]) =>
      files.filter((f) => /searchAnswer\(\{/.test(f.text)).map((f) => f.file);
    expect(searching(source).filter((f) => !f.endsWith("llm/llm.ts"))).toEqual([
      "src/server/audit/claude-engine.ts",
    ]);
    const engine = modelCalls(source).find((c) => c.file === "src/server/audit/claude-engine.ts");
    expect(engine?.tasks).toEqual(["audit"]);
    expect(
      searching([{ file: "src/server/classify/classifier.ts", text: "llm.searchAnswer({ x })" }]),
    ).toEqual(["src/server/classify/classifier.ts"]);
  });

  it("checks every drafted reply with checkDraft and never drafts Hacker News", () => {
    const drafter = source.find((f) => f.file === REPLY_MODULE)!.text;
    // Every answer is checked in code before it is stored: rules, then the quote check. A failed
    // answer is asked again (MAX_RULE_TRIES), and nothing is inserted until one passes.
    expect(drafter).toMatch(/checkDraft\(parts, platform/);
    expect(drafter).toMatch(/quotes\(assemble\(parts\), card\.excerpt, 7\)/);
    expect(drafter).toMatch(/MAX_RULE_TRIES/);
    expect(drafter.indexOf("rulesBroken(answer)")).toBeLessThan(
      drafter.indexOf("deps.store.insert("),
    );
    expect(drafter).toMatch(/if \(!canDraft\(card\.source\)\) return \{ kind: "write_yourself" \}/);
    expect(canDraft("hackernews")).toBe(false);
  });

  it("has no code that posts a reply to a platform", () => {
    // Write endpoints: Bluesky createRecord, Reddit's comment API and OAuth host, and any POST
    // to X's tweets endpoint (FYB only reads X with GET).
    const POSTS =
      /repo\.createRecord|\/api\/comment\b|oauth\.reddit\.com|method:\s*["']POST["'][^;]{0,120}\/2\/tweets|\/2\/tweets[^;]{0,120}method:\s*["']POST["']/;
    const hits = source.filter((f) => POSTS.test(f.text)).map((f) => f.file);
    expect(hits).toEqual([]);
    expect(POSTS.test('fetch("https://api.x.com/2/tweets", { method: "POST" })')).toBe(true);
    expect(POSTS.test('xrpc("com.atproto.repo.createRecord")')).toBe(true);
    expect(POSTS.test('fetch("https://api.x.com/2/tweets?ids=1")')).toBe(false);
  });

  it("catches a planted model call with another task", () => {
    const planted = modelCalls([
      { file: "src/server/reply/suggest.ts", text: 'llm.callStructured({ task: "reply" })' },
    ]);
    expect(planted[0]!.tasks.filter((t) => !ALLOWED_TASKS.has(t))).toEqual(["reply"]);
  });

  it("gives no model schema a field that could carry reply text", () => {
    for (const schema of [Draft, Classification])
      expect(fieldNames(schema).filter((f) => REPLY_FIELD.test(f))).toEqual([]);
    expect(
      fieldNames(z.object({ suggested_reply: z.string() })).filter((f) => REPLY_FIELD.test(f)),
    ).toEqual(["suggested_reply"]);
  });

  it("has no prompt that asks for a reply", () => {
    for (const prompt of [DRAFT_SYSTEM, CLASSIFY_SYSTEM, ENGINE_SYSTEM])
      expect(asksForReply(prompt)).toBe(false);
    expect(asksForReply("Then write a short reply the maker can post.")).toBe(true);
    expect(CLASSIFY_SYSTEM).toContain("You never write replies");
  });

  it("keeps reply tips as fixed copy for every category", () => {
    expect(Object.keys(REPLY_TIPS).sort()).toEqual([
      "looking_for_tool",
      "mentions_competitor",
      "mentions_you",
      "pain_point",
      "wish",
    ]);
    for (const tip of Object.values(REPLY_TIPS)) expect(tip.length).toBeGreaterThan(20);
  });
});
