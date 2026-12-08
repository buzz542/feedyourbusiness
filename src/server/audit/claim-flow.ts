import type { AuditStatus } from "./ports";
import type { ClaimOutcome } from "./service";

/**
 * The claim step after sign-up (docs/PAID-FIX.md F1). The report's "Create an account" link
 * carries `/app/claim-audit/<token>` as the next path; after sign-up, the code and the terms, the
 * user lands there and adds the audit to their account with one button (a POST, so another site
 * cannot claim an audit into someone's account by sending them a link).
 */

export const CLAIM_ROOT = "/app/claim-audit";

/** The most claimed audits one account keeps; claim_ai_audit holds the same number. */
export const CLAIMED_AUDITS_PER_ACCOUNT = 20;

export function claimPathFor(token: string): string | null {
  return /^[0-9a-f]{64}$/.test(token) ? `${CLAIM_ROOT}/${token}` : null;
}

export type ClaimView = "ready" | "not_ready" | "failed" | "missing" | "yours" | "taken";

/** What the claim page offers for the audit behind the token, seen by `userId`. */
export function claimView(
  row: { status: AuditStatus; ownerId: string | null } | null,
  userId: string,
): ClaimView {
  if (!row) return "missing";
  if (row.ownerId) return row.ownerId === userId ? "yours" : "taken";
  if (row.status === "failed") return "failed";
  return row.status === "done" ? "ready" : "not_ready";
}

export const CLAIM_MESSAGES: Record<Exclude<ClaimOutcome, "claimed" | "already_yours">, string> = {
  taken: "This audit is already in another account.",
  not_found:
    "We could not find this audit. It may have been deleted, or its 30 days may have passed.",
  not_ready: "This audit has not finished yet. Open its report link and try again once it has.",
  limit: `Your account already holds ${CLAIMED_AUDITS_PER_ACCOUNT} audits, the most it can keep.`,
  unavailable: "Something went wrong. Please try again in a minute.",
};

/** The claim page's words for every view but "ready". */
export const VIEW_MESSAGES: Record<Exclude<ClaimView, "ready">, string> = {
  missing: CLAIM_MESSAGES.not_found,
  not_ready: CLAIM_MESSAGES.not_ready,
  failed: "This audit did not finish, so there is no report to add. You can start a new audit.",
  yours: "This audit is already in your account.",
  taken: CLAIM_MESSAGES.taken,
};
