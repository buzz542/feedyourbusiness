/**
 * The paywall note's signature (docs/DESIGN-V2.md 4.3 and 8.8). The founder fills this in with
 * the real name of the person the note speaks for. While it is null the card shows no signature
 * and says nothing about who or how many people built the product (docs/claims.md "paywall-note").
 */
export const PAYWALL_NOTE_SIGNATURE: string | null = null;

/** The one action on the report: sign-up, tagged as coming from the audit report. */
export const SIGNUP_FROM_REPORT = "/signup?utm_source=ai-audit&utm_medium=report";
