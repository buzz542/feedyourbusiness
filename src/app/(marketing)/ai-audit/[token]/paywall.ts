/**
 * The paywall note's signature (docs/DESIGN-V2.md 4.3 and 8.8). The founder fills this in with
 * the real name of the person the note speaks for. Set by the founder on 8 Dec 2026. While it is null the
 * card shows no signature and says nothing about who or how many people built the product
 * (docs/claims.md "paywall-note").
 */
export const PAYWALL_NOTE_SIGNATURE: string | null = "Toby Burrows";

/** The one action on the report: sign-up, tagged as coming from the audit report. */
export const SIGNUP_FROM_REPORT = "/signup?utm_source=ai-audit&utm_medium=report";

/**
 * The same sign-up, carrying the report to the claim step (docs/PAID-FIX.md F1). The next path is
 * an app path, so sign-up, the code step, sign-in and the terms step keep it through safeNextPath;
 * no cookie and no analytics. The token already sits in the report link the visitor holds.
 */
export function signupFromReport(token: string | undefined): string {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return SIGNUP_FROM_REPORT;
  return `${SIGNUP_FROM_REPORT}&next=${encodeURIComponent(`/app/claim-audit/${token}`)}`;
}
