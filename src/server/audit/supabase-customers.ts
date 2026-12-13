import "server-only";
import type { AdminClient } from "@/server/supabase/admin";
import type { CustomerRow, CustomerState, CustomerStore } from "./customers";

/**
 * The customers step's store over Supabase, through the service role. Thin: the daily limit, the
 * once-only state changes and the 7 day retention are the database's (migration audit_customers).
 * Nothing here logs a link or a post.
 */

class CustomerStoreError extends Error {
  override name = "CustomerStoreError";
}
const must = <T>(result: { data: T; error: unknown }): T => {
  if (result.error) throw new CustomerStoreError();
  return result.data;
};

const STATES: readonly string[] = ["starting", "searching", "rating", "ready", "none", "failed"];
const RESERVED: readonly string[] = ["reserved", "already", "limit", "not_found", "not_ready"];
const TOKEN = /^[0-9a-f]{64}$/;

export function createSupabaseCustomerStore(db: AdminClient): CustomerStore {
  return {
    async load(token) {
      if (!TOKEN.test(token)) return null;
      const audit = must(
        await db
          .from("ai_audits")
          .select(
            "id, customers_state, customers_handle, customers_started_at, customers_checked_at",
          )
          .eq("token", token)
          .maybeSingle(),
      );
      if (!audit) return null;
      const state =
        audit.customers_state && STATES.includes(audit.customers_state)
          ? (audit.customers_state as CustomerState)
          : null;
      let posts: CustomerRow[] = [];
      if (state === "ready") {
        const rows = must(
          await db
            .from("ai_audit_customers")
            .select("url, community, excerpt, posted_at, reason")
            .eq("audit_id", audit.id)
            .order("position", { ascending: true }),
        );
        posts = (rows ?? []).map((r) => ({
          url: r.url,
          community: r.community,
          excerpt: r.excerpt,
          postedAt: new Date(r.posted_at),
          reason: r.reason,
        }));
      }
      return {
        state,
        handle: audit.customers_handle,
        startedAt: audit.customers_started_at ? new Date(audit.customers_started_at) : null,
        checkedAt: audit.customers_checked_at ? new Date(audit.customers_checked_at) : null,
        posts,
      };
    },

    async reserve(token, now, dailyLimit) {
      if (!TOKEN.test(token)) return "not_found";
      const result = must(
        await db.rpc("reserve_ai_audit_customers", {
          p_token: token,
          p_now: now.toISOString(),
          p_daily_limit: dailyLimit,
        }),
      );
      if (typeof result === "string" && RESERVED.includes(result))
        return result as "reserved" | "already" | "limit" | "not_found" | "not_ready";
      throw new CustomerStoreError();
    },

    async setHandle(token, handle) {
      return (
        must(
          await db.rpc("set_ai_audit_customers_handle", { p_token: token, p_handle: handle }),
        ) === true
      );
    },

    async claimPoll(token, now, everySeconds) {
      return (
        must(
          await db.rpc("claim_ai_audit_customers_poll", {
            p_token: token,
            p_now: now.toISOString(),
            p_every_seconds: everySeconds,
          }),
        ) === true
      );
    },

    async claimRating(token, now, leaseSeconds) {
      return (
        must(
          await db.rpc("claim_ai_audit_customers_rating", {
            p_token: token,
            p_now: now.toISOString(),
            p_lease_seconds: leaseSeconds,
          }),
        ) === true
      );
    },

    async finish(token, rows, now) {
      const done = must(
        await db.rpc("finish_ai_audit_customers", {
          p_token: token,
          p_now: now.toISOString(),
          p_rows: rows.map((r) => ({
            url: r.url,
            community: r.community,
            excerpt: r.excerpt,
            posted_at: r.postedAt.toISOString(),
            reason: r.reason,
          })),
        }),
      );
      return done === true;
    },

    async fail(token) {
      return must(await db.rpc("fail_ai_audit_customers", { p_token: token })) === true;
    },
  };
}
