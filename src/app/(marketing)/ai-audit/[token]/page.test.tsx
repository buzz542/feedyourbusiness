import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildReport } from "@/server/audit/rules";
import type { AuditRow } from "@/server/audit/ports";

/**
 * /ai-audit/[token]: each status of a stored audit draws its own screen (docs/DESIGN-V2.md 7, P5).
 * The store, the switch and the server actions are faked; the views are the real ones.
 */

const state = vi.hoisted(() => ({
  row: null as unknown,
  open: true,
  viewer: null as string | null,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/server/audit/service", () => ({
  STALLED_AFTER_MS: 5 * 60_000,
  loadAudit: vi.fn(async () => state.row),
}));
vi.mock("@/server/audit/wiring", () => ({
  auditOpen: () => state.open,
  auditStore: () => ({}),
  auditMailer: () => null,
  countWaiting: async () => null,
  reportSiteCheck: async () => ({ kind: "unreachable", message: "x" }),
}));
vi.mock("@/server/audit/viewer", () => ({ currentUserId: async () => state.viewer }));
vi.mock("../actions", () => ({
  deleteAuditAction: vi.fn(),
  deleteOwnedAuditAction: vi.fn(),
  runAuditAction: vi.fn(),
  emailReportAction: vi.fn(),
  recordUnlockClick: vi.fn(),
}));

const { default: Page } = await import("./page");

const TOKEN = "b".repeat(64);
const questions = Array.from({ length: 10 }, (_, i) => `Which invoicing tool fits case ${i}?`);
const report = buildReport({
  engine: "test-engine",
  brand: "Ledgerly",
  domain: "ledgerly.com",
  items: questions.map((question) => ({
    question,
    answer: { brands: ["Ledgerly"], citations: [], askedAt: new Date("2026-12-06T10:00:00Z") },
  })),
});

function row(over: Partial<AuditRow>): AuditRow {
  return {
    id: "row-1",
    token: TOKEN,
    url: "https://ledgerly.com",
    domain: "ledgerly.com",
    email: "owner@example.com",
    brand: "Ledgerly",
    status: "draft",
    questions,
    result: null,
    runAt: null,
    createdAt: new Date("2026-12-06T09:00:00Z"),
    claimedAt: null,
    ownerId: null,
    ...over,
  };
}

async function render(r: AuditRow | null, open = true) {
  state.row = r;
  state.open = open;
  return renderToStaticMarkup(await Page({ params: Promise.resolve({ token: TOKEN }) }));
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

beforeEach(() => {
  state.row = null;
  state.open = true;
  state.viewer = null;
});

describe("/ai-audit/[token]", () => {
  it("an unknown or deleted link says so", async () => {
    expect(text(await render(null))).toContain("We could not find this audit");
  });

  it("a draft shows the editable questions while the audit is open", async () => {
    const html = await render(row({ status: "draft" }));
    expect(html).toContain("<form");
    expect(html).toContain('id="audit-questions"');
    expect(html).toContain("Delete this audit");
  });

  it("a draft shows no form while the audit is closed", async () => {
    const html = await render(row({ status: "draft" }), false);
    expect(text(html)).toContain("The audit is not open yet. Check back soon.");
    expect(html).not.toContain("<form");
  });

  it("a running audit shows the real count and when a stopped run will say so", async () => {
    const t = text(await render(row({ status: "running" })));
    expect(t).toContain("Claude is answering your 10 questions.");
    expect(t).toContain("If the run stops before it finishes, this page says so after 5 minutes.");
  });

  it("a failed audit says it did not finish", async () => {
    expect(text(await render(row({ status: "failed" })))).toContain("This audit did not finish");
  });

  it("a done audit shows the score, the questions, the trial button and Delete", async () => {
    const html = await render(row({ status: "done", result: report, runAt: new Date() }));
    expect(text(html)).toContain("100 out of 100");
    expect(text(html)).toContain("Ledgerly was named in 10 of 10 answers.");
    expect(html).toContain("data-question-list");
    expect(html).toContain("data-audit-fix");
    expect(html).toMatch(/>Start 3-day free trial<\/a>/);
    expect(html).not.toContain("Pages the engine cited");
    expect(html).toContain("AI answers vary from run to run and by location.");
    expect(html).toContain("Delete this audit");
  });

  it("a done audit carries its token through sign-up to the claim step", async () => {
    const html = await render(row({ status: "done", result: report, runAt: new Date() }));
    expect(html).toContain(`next=%2Fapp%2Fclaim-audit%2F${TOKEN}`);
    expect(text(html)).toContain("Audits are deleted after 30 days.");
  });

  const OWNER = "00000000-0000-4000-8000-0000000000a1";
  const claimedRow = () =>
    row({
      status: "done",
      result: report,
      runAt: new Date(),
      email: null,
      claimedAt: new Date(),
      ownerId: OWNER,
    });
  const CLAIMED_NOTE =
    "This audit is in an account. Anyone with this link can still open the report. Only the account owner can delete it.";

  it("a claimed audit offers no sign-up, and says the link still opens it and who can delete it", async () => {
    const html = await render(claimedRow());
    expect(html).not.toContain("free trial");
    expect(html).not.toContain("/app/get-found");
    expect(html).not.toContain("claim-audit");
    const t = text(html);
    expect(t).toContain(CLAIMED_NOTE);
    expect(t).not.toContain("Audits are deleted after 30 days.");
  });

  it("shows the signed-in owner of a claimed audit the way to Get found, not Fix this", async () => {
    state.viewer = OWNER;
    const html = await render(claimedRow());
    expect(html).toContain('href="/app/get-found"');
    expect(html).not.toContain("Fix this");
    expect(html).not.toContain("/signup");
  });

  it("shows Delete on a claimed audit only to its signed-in owner", async () => {
    expect(await render(claimedRow())).not.toContain("Delete this audit");
    state.viewer = "00000000-0000-4000-8000-0000000000b2";
    expect(await render(claimedRow())).not.toContain("Delete this audit");
    state.viewer = OWNER;
    expect(await render(claimedRow())).toContain("Delete this audit");
  });

  it("shows Delete on an unclaimed audit to whoever holds the link", async () => {
    expect(await render(row({ status: "done", result: report, runAt: new Date() }))).toContain(
      "Delete this audit",
    );
  });

  it("a done audit without a report says it is not available, without blaming the answers", async () => {
    const t = text(await render(row({ status: "done", result: null })));
    expect(t).toContain("This report is not available");
    expect(t).not.toContain("enough answers");
  });

  it("an unexpected status falls back to the missing screen", async () => {
    const odd = row({ status: "archived" as unknown as AuditRow["status"] });
    expect(text(await render(odd))).toContain("We could not find this audit");
  });
});
