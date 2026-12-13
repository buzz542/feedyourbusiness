import type { Llm } from "@/server/llm/llm";
import { classifyInput } from "@/server/onboarding/input";
import { isProductLabel, tidy } from "@/server/onboarding/labels";
import type { SiteReaderDeps } from "@/server/onboarding/site-reader";
import { fallbackBrand, generateQuestions } from "./generate";
import type { AuditStore, ClaimResult } from "./ports";
import { runAudit, type RunDeps, type RunOutcome } from "./run";
import { renderAuditReport } from "../../../emails/audit-report";
import type { Mailer } from "@/server/billing/trial-reminders";
import { checkQuestions, formatRunDate } from "./rules";

/**
 * What the audit's two pages do, with their dependencies passed in. Nothing here knows about
 * Next.js, Supabase or a vendor, so the whole flow is tested with fakes.
 */

export interface StartDeps {
  open: boolean;
  store: AuditStore;
  llm: Llm;
  reader: Omit<SiteReaderDeps, "budgetMs">;
  clock: { now: () => Date };
  limits: { ip: number; email: number; global: number };
  hashIp: (ip: string, now: Date) => string;
  /**
   * The email may be left out (the founder's brief, 10 Dec 2026). On only once production has the
   * migration audit_conversion_tiers (AI_AUDIT_EMAIL_OPTIONAL=1): before it the database requires one.
   */
  emailOptional?: boolean;
}

export type StartResult =
  | { ok: true; token: string }
  | {
      ok: false;
      error: "closed" | "invalid_url" | "invalid_email" | "rate_limited" | "unavailable";
    };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** The first form: a site and an email. Makes the audit, then writes a first list of questions. */
export async function startAudit(
  deps: StartDeps,
  input: { url: string; email: string; ip: string },
): Promise<StartResult> {
  if (!deps.open) return { ok: false, error: "closed" };
  const typed = input.email.trim().toLowerCase();
  const email = typed === "" && deps.emailOptional ? null : typed;
  if (email !== null && (email.length > 254 || !EMAIL.test(email)))
    return { ok: false, error: "invalid_email" };
  // A site of the visitor's own: platforms, profiles and other people's pages are refused.
  const checked = classifyInput(input.url.trim());
  if (checked.kind !== "url") return { ok: false, error: "invalid_url" };
  const domain = new URL(checked.url).hostname.replace(/^www\./, "");

  const now = deps.clock.now();
  let token: string;
  try {
    const made = await deps.store.create({
      url: checked.url,
      domain,
      email,
      ipHash: deps.hashIp(input.ip, now),
      now,
      limits: deps.limits,
    });
    if (made.status !== "ok") return { ok: false, error: "rate_limited" };
    token = made.token;
  } catch (error) {
    console.error(`[audit] create failed: ${error instanceof Error ? error.name : "Error"}`);
    return { ok: false, error: "unavailable" };
  }

  // A failed or empty list is not an error: the visitor writes their own on the next page.
  const generated = await generateQuestions(
    { llm: deps.llm, reader: deps.reader },
    checked.url,
    domain,
  ).catch(() => null);
  await deps.store
    .saveDraft(token, {
      brand: generated?.brand ?? fallbackBrand(domain),
      questions: generated?.questions ?? [],
    })
    .catch(() => undefined);
  return { ok: true, token };
}

export type RunStartResult =
  | { ok: true; outcome: RunOutcome }
  | {
      ok: false;
      error:
        "closed" | "not_found" | "already_started" | "brand" | "too_few" | "too_many" | "invalid";
    };

/** The second form: the visitor's brand and questions. Claims the audit once, then runs it. */
/** The audit has just started running: its token, brand, site and questions. */
export type RunStarted = (audit: {
  token: string;
  brand: string;
  domain: string;
  questions: string[];
}) => Promise<unknown>;

export async function startRun(
  deps: {
    run: RunDeps | null;
    clock: { now: () => Date };
    /**
     * Called once the audit is running, before its questions are asked, and not awaited: the free
     * audit's Reddit search starts here so it runs while the visitor waits (13 Dec 2026).
     */
    onStarted?: RunStarted;
  },
  token: string,
  input: { brand: string; questions: string[] },
): Promise<RunStartResult> {
  if (!deps.run) return { ok: false, error: "closed" };
  // The audit's own daily dollars: out of them, it is closed until tomorrow.
  if (!(await deps.run.maySpend().catch(() => false))) return { ok: false, error: "closed" };
  const row = await deps.run.store.load(token).catch(() => null);
  if (!row) return { ok: false, error: "not_found" };
  if (row.status !== "draft") return { ok: false, error: "already_started" };
  const brand = tidy(input.brand);
  if (!isProductLabel(brand, 80)) return { ok: false, error: "brand" };
  const checked = checkQuestions(input.questions);
  if (!checked.ok) return { ok: false, error: checked.error };
  if (!(await deps.run.store.claim(token, brand, checked.questions, deps.clock.now())))
    return { ok: false, error: "already_started" };
  // Started alongside the run, never in its way: a failure here is the hook's own business.
  const started = deps
    .onStarted?.({ token, brand, domain: row.domain, questions: checked.questions })
    .catch(() => undefined);
  const outcome = await runAudit(deps.run, token);
  await started;
  return { ok: true, outcome };
}

/**
 * The one-step flow (10 Dec 2026): run the audit with the brand and questions the site reading
 * drafted, with no form in between. Too few drafted questions (the site could not be read) answers
 * too_few, and the visitor writes their own on the audit's page.
 */
export async function runFromDraft(
  deps: { run: RunDeps | null; clock: { now: () => Date }; onStarted?: RunStarted },
  token: string,
): Promise<RunStartResult> {
  if (!deps.run) return { ok: false, error: "closed" };
  const row = await deps.run.store.load(token).catch(() => null);
  if (!row) return { ok: false, error: "not_found" };
  if (row.status !== "draft") return { ok: false, error: "already_started" };
  return startRun(deps, token, { brand: row.brand ?? "", questions: row.questions });
}

export type EmailReportResult =
  "sent" | "already" | "invalid" | "not_found" | "limited" | "unavailable";

/**
 * "Email me this report" (optional, 10 Dec 2026): saves the visitor's email on a finished,
 * unclaimed audit, once, under the per-email limit, and sends the report link. The email carries
 * the link and our own counts, never an answer's text.
 */
export async function emailReport(
  deps: {
    store: AuditStore;
    mailer: Mailer | null;
    appUrl: string;
    clock: { now: () => Date };
  },
  token: string,
  rawEmail: string,
  emailLimit: number,
): Promise<EmailReportResult> {
  if (!deps.mailer) return "unavailable";
  const email = rawEmail.trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return "invalid";
  if (!TOKEN.test(token)) return "not_found";
  try {
    const row = await deps.store.load(token);
    if (!row || row.status !== "done" || !row.result || row.claimedAt) return "not_found";
    const saved = await deps.store.setEmail(token, email, deps.clock.now(), emailLimit);
    if (saved === "email_limit") return "limited";
    // Once only: a second request, even for the same address, is refused, so a link holder can
    // never send repeated mail to anyone (code review, 10 Dec 2026). A send that fails after the
    // save is not retried; the report itself stays on the page.
    if (saved !== "ok") return saved;
    const message = renderAuditReport({
      brand: row.result.brand,
      reportUrl: `${deps.appUrl.replace(/\/$/, "")}/ai-audit/${token}`,
      runDateText: formatRunDate(row.result.runDate),
      named: row.result.brandNamedIn,
      answered: row.result.answered,
    });
    await deps.mailer.send({
      to: email,
      ...message,
      idempotencyKey: `ai-audit-report:${token.slice(0, 32)}`,
    });
    return "sent";
  } catch (error) {
    console.error(`[audit] report email failed: ${error instanceof Error ? error.name : "Error"}`);
    return "unavailable";
  }
}

/** Deletes the audit for whoever holds the link. */
export async function deleteAudit(store: AuditStore, token: string): Promise<boolean> {
  return store.remove(token).catch(() => false);
}

export type ClaimOutcome = ClaimResult | "unavailable";

const TOKEN = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Carry a finished audit into the signed-in user's account (docs/PAID-FIX.md F1). The caller has
 * checked the session; `userId` is that user. Holding the token is the proof: the audit's email need
 * not be the account's. The database clears the visitor's email and IP hash and drops the 30 days.
 */
export async function claimAudit(
  store: AuditStore,
  token: string,
  userId: string,
  now: Date,
): Promise<ClaimOutcome> {
  if (!TOKEN.test(token) || !UUID.test(userId)) return "not_found";
  return store.claimForAccount(token, userId, now).catch(() => "unavailable" as const);
}

export const STALLED_AFTER_MS = 5 * 60_000;

/** A run that never finished (its function was cut off) reads as failed after a few minutes. */
export async function loadAudit(store: AuditStore, token: string, now: Date) {
  const row = await store.load(token).catch(() => null);
  if (
    row?.status === "running" &&
    row.runAt &&
    now.getTime() - row.runAt.getTime() > STALLED_AFTER_MS
  )
    return { ...row, status: "failed" as const };
  return row;
}
