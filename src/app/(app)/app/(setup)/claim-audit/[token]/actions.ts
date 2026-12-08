"use server";

import { redirect } from "next/navigation";
import { CLAIM_MESSAGES, claimPathFor } from "@/server/audit/claim-flow";
import { claimAudit } from "@/server/audit/service";
import { auditStore } from "@/server/audit/wiring";
import { requireAppUser } from "@/server/auth/session";

export type ClaimState = { kind: "idle" } | { kind: "refused"; message: string };

/**
 * Adds the audit to the signed-in user's account (docs/PAID-FIX.md F1). The user id comes from
 * the session, never from the form; the token is bound by the page. A POST, so a link from another
 * site cannot do it. Then on to the next setup step.
 */
export async function claimAuditAction(token: string): Promise<ClaimState> {
  const user = await requireAppUser(claimPathFor(token) ?? "/app");
  const outcome = await claimAudit(auditStore(), token, user.id, new Date());
  if (outcome === "claimed" || outcome === "already_yours") redirect("/app");
  return { kind: "refused", message: CLAIM_MESSAGES[outcome] };
}
