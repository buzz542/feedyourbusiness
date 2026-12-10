import "server-only";
import type { AdminClient } from "@/server/supabase/admin";
import type { Json } from "@/types/database";
import type { AuditRow, AuditStatus, AuditStore, CachedAnswer, ClaimResult } from "./ports";
import type { AuditReport } from "./rules";

/**
 * The audit store over Supabase, through the service role (the tables give nobody else anything).
 * Thin: the limits and the retention are the database's. Nothing here logs a URL or an email.
 */

class AuditStoreError extends Error {
  override name = "AuditStoreError";
}
const must = <T>(result: { data: T; error: unknown }): T => {
  if (result.error) throw new AuditStoreError();
  return result.data;
};

const STATUSES: readonly string[] = ["draft", "running", "done", "failed"];
const CLAIM_RESULTS: readonly string[] = [
  "claimed",
  "already_yours",
  "taken",
  "not_found",
  "not_ready",
  "limit",
] satisfies ClaimResult[];

export function createSupabaseAuditStore(db: AdminClient): AuditStore {
  return {
    async create({ url, domain, email, ipHash, now, limits }) {
      const rows = must(
        await db.rpc("create_ai_audit", {
          p_url: url,
          p_domain: domain,
          p_email: email,
          p_ip_hash: ipHash,
          p_now: now.toISOString(),
          p_ip_limit: limits.ip,
          p_email_limit: limits.email,
          p_global_limit: limits.global,
        }),
      );
      const row = (rows as { status: string; token: string | null }[] | null)?.[0];
      if (row?.status === "ok" && row.token) return { status: "ok", token: row.token };
      if (
        row?.status === "ip_limit" ||
        row?.status === "email_limit" ||
        row?.status === "global_limit"
      )
        return { status: row.status };
      throw new AuditStoreError();
    },

    async setEmail(token, email, now, emailLimit) {
      if (!/^[0-9a-f]{64}$/.test(token)) return "not_found";
      const result = must(
        await db.rpc("set_ai_audit_email", {
          p_token: token,
          p_email: email,
          p_now: now.toISOString(),
          p_email_limit: emailLimit,
        }),
      );
      if (
        result === "ok" ||
        result === "invalid" ||
        result === "not_found" ||
        result === "already" ||
        result === "email_limit"
      )
        return result;
      throw new AuditStoreError();
    },

    async load(token) {
      if (!/^[0-9a-f]{64}$/.test(token)) return null;
      const data = must(
        await db
          .from("ai_audits")
          .select(
            "id, token, url, domain, email, brand, status, questions, result, run_at, created_at, claimed_at, owner_id",
          )
          .eq("token", token)
          // A claimed audit has no deletion date: it lives as long as the account (PAID-FIX F1).
          .or(`delete_after.is.null,delete_after.gt.${new Date().toISOString()}`)
          .maybeSingle(),
      );
      if (!data || !STATUSES.includes(data.status)) return null;
      const row: AuditRow = {
        id: data.id,
        token: data.token,
        url: data.url,
        domain: data.domain,
        email: data.email,
        brand: data.brand,
        status: data.status as AuditStatus,
        questions: Array.isArray(data.questions)
          ? data.questions.filter((q): q is string => typeof q === "string")
          : [],
        result: (data.result as AuditReport | null) ?? null,
        runAt: data.run_at ? new Date(data.run_at) : null,
        createdAt: new Date(data.created_at),
        claimedAt: data.claimed_at ? new Date(data.claimed_at) : null,
        ownerId: data.owner_id ?? null,
      };
      return row;
    },

    async saveDraft(token, draft) {
      must(
        await db
          .from("ai_audits")
          .update({ brand: draft.brand, questions: draft.questions })
          .eq("token", token)
          .eq("status", "draft"),
      );
    },

    async claim(token, brand, questions, now) {
      const rows = must(
        await db
          .from("ai_audits")
          .update({ status: "running", brand, questions, run_at: now.toISOString() })
          .eq("token", token)
          .eq("status", "draft")
          .select("id"),
      );
      return (rows?.length ?? 0) === 1;
    },

    async finish(token, report, now) {
      const rows = must(
        await db
          .from("ai_audits")
          .update({
            status: "done",
            result: report as unknown as Json,
            run_at: now.toISOString(),
          })
          .eq("token", token)
          .eq("status", "running")
          .select("id"),
      );
      return (rows?.length ?? 0) === 1;
    },

    async fail(token) {
      const rows = must(
        await db
          .from("ai_audits")
          .update({ status: "failed" })
          .eq("token", token)
          .eq("status", "running")
          .select("id"),
      );
      return (rows?.length ?? 0) === 1;
    },

    async claimForAccount(token, userId, now) {
      const result = must(
        await db.rpc("claim_ai_audit", {
          p_token: token,
          p_user_id: userId,
          p_now: now.toISOString(),
        }),
      );
      if (typeof result === "string" && CLAIM_RESULTS.includes(result))
        return result as ClaimResult;
      throw new AuditStoreError();
    },

    async remove(token) {
      // Only an unclaimed audit: the link holder never deletes one that is in an account.
      const rows = must(
        await db.from("ai_audits").delete().eq("token", token).is("owner_id", null).select("id"),
      );
      return (rows?.length ?? 0) > 0;
    },

    async cacheGet(hashes, engine, since) {
      const out = new Map<string, CachedAnswer>();
      for (let i = 0; i < hashes.length; i += 50) {
        const rows = must(
          await db
            .from("ai_audit_cache")
            .select("question_hash, result, asked_at")
            .eq("engine", engine)
            .in("question_hash", hashes.slice(i, i + 50))
            .gte("asked_at", since.toISOString()),
        );
        for (const row of rows ?? []) {
          const r = row.result as { brands?: unknown; citations?: unknown } | null;
          const strings = (v: unknown) =>
            Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
          out.set(row.question_hash, {
            brands: strings(r?.brands),
            citations: strings(r?.citations),
            askedAt: new Date(row.asked_at),
          });
        }
      }
      return out;
    },

    async cachePut(engine, entries) {
      if (entries.length === 0) return;
      must(
        await db.from("ai_audit_cache").upsert(
          entries.map((e) => ({
            question_hash: e.hash,
            engine,
            result: { brands: e.brands, citations: e.citations } as unknown as Json,
            asked_at: e.askedAt.toISOString(),
          })),
          { onConflict: "question_hash,engine" },
        ),
      );
    },
  };
}
