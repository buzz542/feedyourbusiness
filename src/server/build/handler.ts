import { LlmCapError, LlmRefusalError, type Llm } from "@/server/llm/llm";
import type { JobHandler } from "@/server/pipeline/ports";
import type { BuildStore } from "./ports";
import { MAX_POSTS, synthesizeBuild } from "./synthesis";
import { buildWeekFor, isMonday, previousWeek, weekBounds } from "./week";

/**
 * The `synthesize` job for the Build tab (docs/PLAN.md 8.4). The weekly cron enqueues one per
 * product on Sunday night, and the daily cron enqueues the same job (same dedupe key) on Monday
 * morning in case Sunday's run did not happen; the jobs runner runs it. Behind
 * BUILD_SYNTHESIS_ENABLED, off by default: while it is off no job is enqueued, and one already queued
 * ends without a model call.
 */

export const buildSynthesisEnabled = (
  env: Readonly<Record<string, string | undefined>> = process.env,
) => env.BUILD_SYNTHESIS_ENABLED === "true";

export interface BuildSynthesisDeps {
  store: BuildStore;
  /** Created on first use, so a missing model key never stops other jobs. */
  llm: () => Llm;
  enabled: () => boolean;
}

export function createBuildSynthesisHandler(deps: BuildSynthesisDeps): JobHandler {
  return async (job, { now }) => {
    if (!deps.enabled()) return { status: "done", payload: { result: "off" } };
    if (!job.productId) return { status: "done", payload: { result: "no_product" } };
    const week = typeof job.payload.week === "string" ? job.payload.week : buildWeekFor(now());
    if (!isMonday(week)) return { status: "done", payload: { result: "bad_week" } };

    const product = await deps.store.product(job.productId);
    if (!product) return { status: "done", payload: { result: "no_product" } };
    const { from, to } = weekBounds(week);
    const [posts, previous] = await Promise.all([
      deps.store.weekPosts(job.productId, from, to, now(), MAX_POSTS),
      deps.store.previous(job.productId, previousWeek(week)),
    ]);

    let result;
    try {
      result = await synthesizeBuild(deps.llm(), {
        productId: job.productId,
        product,
        posts,
        previous,
      });
    } catch (error) {
      // A cap or a refusal will not change on a retry this run: end, and leave the week as it was.
      if (error instanceof LlmCapError)
        return { status: "done", payload: { result: "spend_cap", cap: error.cap } };
      if (error instanceof LlmRefusalError)
        return { status: "done", payload: { result: "refused" } };
      throw error;
    }
    const saved = await deps.store.save(job.productId, week, result.rows);
    return {
      status: "done",
      payload: {
        result: "saved",
        week,
        themes: saved,
        regenerated: result.regenerated,
        dropped: result.dropped,
      },
    };
  };
}
