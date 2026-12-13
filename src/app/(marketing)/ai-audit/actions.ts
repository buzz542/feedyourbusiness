"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { recordPublicEvent } from "@/server/analytics/public-events";
import { createSupabasePublicEventStore } from "@/server/analytics/supabase-events";
import { auditEmailOptional, auditLimits } from "@/server/audit/config";
import { beginCustomerSearch } from "@/server/audit/customers";
import { createCustomerDeps } from "@/server/audit/customers-wiring";
import { deleteOwnedAudit } from "@/server/audit/owned";
import {
  deleteAudit,
  emailReport,
  runFromDraft,
  startAudit,
  startRun,
  type EmailReportResult,
} from "@/server/audit/service";
import { currentUserId } from "@/server/audit/viewer";
import {
  auditIpHash,
  auditMailer,
  auditOpen,
  auditStore,
  createRunDeps,
  siteReader,
} from "@/server/audit/wiring";
import { clientIp } from "@/server/http/client-ip";
import { createLlmFromEnv } from "@/server/llm";
import { createSupabaseServerClient } from "@/server/supabase/server";

/**
 * The free audit's actions (the founder's brief, 6 Dec 2026). Public, so every input is checked in
 * `@/server/audit/service`, limits are per IP hash and email per day, and Next's origin check
 * applies to server actions. While no engine is wired, `auditOpen()` is false and all of them
 * refuse.
 */

export type StartOutcome = { ok: true; token: string } | { ok: false; error: string };
export type RunOutcomeResult = { ok: true } | { ok: false; error: string };

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");

/** First-party and cookieless (PLAN 12.6): the name only, never the site, token or email. */
const record = (name: "audit_started" | "audit_completed") =>
  recordPublicEvent(createSupabasePublicEventStore(), { name }, new Date()).catch(() => false);

export async function startAuditAction(form: {
  url: string;
  email?: string;
}): Promise<StartOutcome> {
  try {
    const result = await startAudit(
      {
        open: auditOpen(),
        store: auditStore(),
        llm: createLlmFromEnv(),
        reader: siteReader(),
        clock: { now: () => new Date() },
        limits: auditLimits(),
        hashIp: auditIpHash,
        emailOptional: auditEmailOptional(),
      },
      {
        url: String(form.url ?? "").slice(0, 2048),
        email: String(form.email ?? "").slice(0, 320),
        ip: clientIp(await headers()),
      },
    );
    if (result.ok) await record("audit_started");
    return result;
  } catch (error) {
    console.error(`[audit] start failed: ${error instanceof Error ? error.name : "Error"}`);
    return { ok: false, error: "unavailable" };
  }
}

/**
 * The free audit's Reddit search starts the moment the run does (the founder, 13 Dec 2026: "this
 * should be done whilst I'm waiting"), so the vendor's minutes overlap the audit's own. A no-op
 * while the customers step is off; never in the run's way.
 */
const startCustomers = (audit: {
  token: string;
  brand: string;
  domain: string;
  questions: string[];
}) => beginCustomerSearch(createCustomerDeps(), audit);

export async function runAuditAction(
  token: string,
  form: { brand: string; questions: string[] },
): Promise<RunOutcomeResult> {
  try {
    const result = await startRun(
      {
        run: createRunDeps(siteUrl()),
        clock: { now: () => new Date() },
        onStarted: startCustomers,
      },
      String(token),
      {
        brand: String(form.brand ?? "").slice(0, 200),
        questions: (Array.isArray(form.questions) ? form.questions : [])
          .slice(0, 40)
          .map((q) => String(q).slice(0, 400)),
      },
    );
    if (/^[0-9a-f]{64}$/.test(token)) revalidatePath(`/ai-audit/${token}`);
    if (!result.ok) return result;
    if (result.outcome === "done") await record("audit_completed");
    return result.outcome === "done" ? { ok: true } : { ok: false, error: "failed" };
  } catch (error) {
    console.error(`[audit] run failed: ${error instanceof Error ? error.name : "Error"}`);
    return { ok: false, error: "unavailable" };
  }
}

/**
 * The one-step flow's second call (10 Dec 2026): asks the questions the site reading drafted. The
 * page shows this step while it runs, so the progress the visitor sees is the server's own.
 */
export async function runDraftAction(token: string): Promise<RunOutcomeResult> {
  const id = String(token);
  if (!/^[0-9a-f]{64}$/.test(id)) return { ok: false, error: "not_found" };
  try {
    const result = await runFromDraft(
      {
        run: createRunDeps(siteUrl()),
        clock: { now: () => new Date() },
        onStarted: startCustomers,
      },
      id,
    );
    revalidatePath(`/ai-audit/${id}`);
    if (!result.ok) return result;
    if (result.outcome === "done") await record("audit_completed");
    return result.outcome === "done" ? { ok: true } : { ok: false, error: "failed" };
  } catch (error) {
    console.error(`[audit] run failed: ${error instanceof Error ? error.name : "Error"}`);
    return { ok: false, error: "unavailable" };
  }
}

/** "Email me this report": optional, once per audit, under the per-email daily limit. */
export async function emailReportAction(token: string, email: string): Promise<EmailReportResult> {
  return emailReport(
    {
      store: auditStore(),
      mailer: auditMailer(),
      appUrl: siteUrl(),
      clock: { now: () => new Date() },
    },
    String(token),
    String(email ?? "").slice(0, 320),
    auditLimits().email,
  );
}

/** A click on a "Start 3-day free trial" button of the report, by which button. */
export async function recordUnlockClick(placement: unknown): Promise<void> {
  await recordPublicEvent(
    createSupabasePublicEventStore(),
    { name: "fix_unlock_clicked", placement },
    new Date(),
  ).catch(() => false);
}

export async function deleteAuditAction(token: string): Promise<{ ok: boolean }> {
  const ok = await deleteAudit(auditStore(), String(token));
  if (/^[0-9a-f]{64}$/.test(String(token))) revalidatePath(`/ai-audit/${token}`);
  return { ok };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The owner deletes a claimed audit (PAID-FIX F1). The user comes from the session, never from the
 * caller, and the delete runs through the user's own client, so row-level security allows only
 * their own rows. The report link alone can never delete a claimed audit (deleteAuditAction).
 */
export async function deleteOwnedAuditAction(id: string): Promise<{ ok: boolean }> {
  const target = String(id);
  if (!UUID.test(target)) return { ok: false };
  const userId = await currentUserId();
  if (!userId) return { ok: false };
  try {
    return { ok: await deleteOwnedAudit(await createSupabaseServerClient(), target, userId) };
  } catch (error) {
    console.error(
      `[audit] owner delete failed: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
    return { ok: false };
  }
}
