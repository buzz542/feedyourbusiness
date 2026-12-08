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

export type ClaimView = "ready" | "not_ready" | "missing";

/** What the claim page offers for the audit behind the token. */
export function claimView(row: { status: AuditStatus } | null): ClaimView {
  if (!row || row.status === "failed") return "missing";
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
