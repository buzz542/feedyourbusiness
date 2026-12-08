import type Stripe from "stripe";
import type { ProfileStore } from "@/server/billing/ports";
import { customerIdOf } from "@/server/billing/subscription";
import type { JobHandler, NewJob } from "@/server/pipeline/ports";
import type { RecheckStore } from "./recheck";

/**
 * The first paid run (docs/TASKS.md G5). When a Stripe webhook moves a subscription from trialing
 * to active, this enqueues an `audit_recheck` job and returns: nothing runs inside the webhook.
 * The job asks for the owner's run (once a day, only while the subscription is active), and the
 * next daily cron tick submits it with the day's batch. A renewal, or any other change of status,
 * never asks; neither does an account that is canceled or past_due, and nothing happens while
 * AUDIT_RECHECK_ENABLED is off.
 */

export interface RecheckTriggerDeps {
  store: Pick<ProfileStore, "findUserIdByCustomerId">;
  enqueueJob(job: NewJob): Promise<unknown>;
  enabled(): boolean;
  now(): Date;
}

export async function enqueueFirstPaidRecheck(
  event: Stripe.Event,
  deps: RecheckTriggerDeps,
): Promise<"queued" | "skipped"> {
  if (event.type !== "customer.subscription.updated" || !deps.enabled()) return "skipped";
  const before = (event.data.previous_attributes as { status?: unknown } | undefined)?.status;
  const sub = event.data.object;
  if (before !== "trialing" || sub.status !== "active") return "skipped";
  const ownerId =
    sub.metadata?.user_id || (await deps.store.findUserIdByCustomerId(customerIdOf(sub.customer)));
  if (!ownerId) return "skipped";
  const day = deps.now().toISOString().slice(0, 10);
  await deps.enqueueJob({
    kind: "audit_recheck",
    productId: null,
    source: null,
    dedupeKey: `audit_recheck:first_paid:${ownerId}:${day}`,
    payload: { ownerId, trigger: "first_paid", day },
  });
  return "queued";
}

class RecheckPayloadError extends Error {
  override name = "RecheckPayloadError";
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The job: ask for the owner's run. Never runs the audit itself. */
export function createAuditRecheckHandler(deps: {
  store: Pick<RecheckStore, "enqueue">;
  enabled(): boolean;
}): JobHandler {
  return async (job) => {
    const { ownerId, trigger, day } = job.payload;
    if (
      typeof ownerId !== "string" ||
      ownerId === "" ||
      (trigger !== "first_paid" && trigger !== "weekly") ||
      typeof day !== "string" ||
      !DAY.test(day)
    )
      throw new RecheckPayloadError();
    if (!deps.enabled()) return { status: "done", payload: { result: "disabled" } };
    return { status: "done", payload: { result: await deps.store.enqueue(ownerId, trigger, day) } };
  };
}
