import "server-only";
import { entitlementsFor } from "@/server/billing/tiers";
import type { AdminClient } from "@/server/supabase/admin";
import type { EnqueueResult, NewRun, RecheckStore, RecheckTrigger } from "./recheck";

/**
 * The re-run queue and history through the service role (supabase/migrations/*_ai_audit_runs.sql).
 * Thin on purpose: the rules (one item per owner and day, active subscriptions only, append-only
 * history) are the database's, tested in tests/db/ai-audit-runs.test.ts. Errors carry the Postgres
 * code only, never a row.
 */

class RecheckStoreError extends Error {
  override name = "RecheckStoreError";
}

function must<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) throw new RecheckStoreError(`Supabase error ${result.error.code ?? "unknown"}`);
  return result.data;
}

const ENQUEUE_RESULTS = new Set<string>(["queued", "exists", "not_active", "no_audit"]);
const asDate = (value: string | null) => (value ? new Date(value) : null);
const asTrigger = (value: string): RecheckTrigger =>
  value === "first_paid" ? "first_paid" : "weekly";

export function createSupabaseRecheckStore(db: AdminClient): RecheckStore {
  return {
    async candidates() {
      const rows = must(await db.rpc("ai_audit_recheck_candidates")) ?? [];
      // Each owner's plan sets how often (GR2): read beside the candidates, no migration needed.
      const ids = [...new Set(rows.map((r) => r.owner_id))];
      const plans = new Map<string, string>();
      // In batches: the ids travel in the request URL, which has a length limit.
      for (let i = 0; i < ids.length; i += 100) {
        const batch = ids.slice(i, i + 100);
        const profiles = must(await db.from("profiles").select("id, plan").in("id", batch)) ?? [];
        for (const p of profiles) plans.set(p.id, p.plan);
      }
      return rows.map((r) => ({
        everyDays: entitlementsFor(plans.get(r.owner_id)).recheckEveryDays,
        auditId: r.audit_id,
        ownerId: r.owner_id,
        lastRunAt: asDate(r.last_run_at),
        lastAttemptAt: asDate(r.last_attempt_at),
        failedStreak: r.failed_streak,
        openItem: r.open_item,
      }));
    },

    async enqueue(ownerId, trigger, day) {
      const answer = must(
        await db.rpc("enqueue_ai_audit_recheck", {
          p_owner: ownerId,
          p_trigger: trigger,
          p_day: day,
        }),
      );
      if (answer === null || !ENQUEUE_RESULTS.has(answer))
        throw new RecheckStoreError("Unknown enqueue answer");
      return answer as EnqueueResult;
    },

    async tidy(now) {
      return Number(must(await db.rpc("ai_audit_queue_tidy", { p_now: now.toISOString() })));
    },

    async ready(now, limit) {
      const rows =
        must(await db.rpc("ai_audit_queue_ready", { p_now: now.toISOString(), p_limit: limit })) ??
        [];
      return rows.map((r) => ({
        queueId: r.queue_id,
        auditId: r.audit_id,
        ownerId: r.owner_id,
        trigger: asTrigger(r.trigger),
        brand: r.brand,
        domain: r.domain,
        questions: Array.isArray(r.questions)
          ? r.questions.filter((q): q is string => typeof q === "string")
          : [],
      }));
    },

    async markSubmitted(items, now) {
      for (const item of items) {
        must(
          await db
            .from("ai_audit_run_queue")
            .update({
              status: "submitted",
              reservation_id: item.reservationId,
              submitted_at: now.toISOString(),
            })
            .eq("id", item.queueId)
            .eq("status", "queued"),
        );
      }
    },

    async setBatch(queueIds, batchId) {
      must(
        await db
          .from("ai_audit_run_queue")
          .update({ batch_id: batchId })
          .in("id", queueIds)
          .eq("status", "submitted"),
      );
    },

    async release(queueIds) {
      must(
        await db
          .from("ai_audit_run_queue")
          .update({ status: "queued", reservation_id: null, submitted_at: null })
          .in("id", queueIds)
          .eq("status", "submitted")
          .is("batch_id", null),
      );
    },

    async submitted() {
      const rows =
        must(
          await db
            .from("ai_audit_run_queue")
            .select(
              "id, audit_id, owner_id, trigger, batch_id, reservation_id, submitted_at, ai_audits(brand, domain)",
            )
            .eq("status", "submitted")
            .not("batch_id", "is", null),
        ) ?? [];
      return rows.flatMap((r) => {
        const audit = Array.isArray(r.ai_audits) ? r.ai_audits[0] : r.ai_audits;
        if (!r.batch_id || !r.submitted_at || !audit?.brand) return [];
        return [
          {
            queueId: r.id,
            auditId: r.audit_id,
            ownerId: r.owner_id,
            trigger: asTrigger(r.trigger),
            brand: audit.brand,
            domain: audit.domain,
            batchId: r.batch_id,
            reservationId: r.reservation_id,
            submittedAt: new Date(r.submitted_at),
          },
        ];
      });
    },

    async settled(queueId) {
      must(await db.from("ai_audit_run_queue").update({ reservation_id: null }).eq("id", queueId));
    },

    async finish(queueId, status, now) {
      must(
        await db
          .from("ai_audit_run_queue")
          .update({ status, finished_at: now.toISOString() })
          .eq("id", queueId)
          .eq("status", "submitted"),
      );
    },

    async insertRun(run: NewRun) {
      const { error } = await db.from("ai_audit_runs").insert({
        audit_id: run.auditId,
        owner_id: run.ownerId,
        queue_id: run.queueId,
        run_at: run.runAt.toISOString(),
        trigger: run.trigger,
        questions_asked: run.questionsAsked,
        questions_where_named: run.questionsWhereNamed,
        brand_counts: run.brands,
        per_question: run.questions,
      });
      // The queue id is unique: a second insert for the same item is the idempotent "already done".
      if (error?.code === "23505") return false;
      if (error) throw new RecheckStoreError(`Supabase error ${error.code ?? "unknown"}`);
      return true;
    },
  };
}
