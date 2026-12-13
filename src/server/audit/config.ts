/**
 * The audit's switches and limits from the environment. It is off until the founder switches it on
 * (it costs money per question): `AI_AUDIT_ENABLED` must be "1" and ANTHROPIC_API_KEY must be set. Limits default to the founder's brief: 3 audits per IP and 2 per email per
 * UTC day, and a site-wide daily cap.
 */

type Env = Readonly<Record<string, string | undefined>>;

const whole = (raw: string | undefined, fallback: number, max: number) => {
  const n = Number(raw);
  return raw && Number.isInteger(n) && n >= 1 && n <= max ? n : fallback;
};

export const auditEnabled = (env: Env = process.env): boolean => env.AI_AUDIT_ENABLED === "1";

/**
 * The email is optional to run the audit (the founder's brief, 10 Dec 2026). "1" only once
 * production has the migration audit_conversion_tiers: before it the database requires an email.
 */
export const auditEmailOptional = (env: Env = process.env): boolean =>
  env.AI_AUDIT_EMAIL_OPTIONAL === "1";

/**
 * The audit's own daily dollar limit (AI_AUDIT_DAILY_USD). Unset means none, the founder's call on
 * 7 Dec 2026: only the site-wide audit count and the shared LLM_DAILY_USD_CAP still apply.
 */
export function auditDailyUsd(env: Env = process.env): number | null {
  const n = Number(env.AI_AUDIT_DAILY_USD);
  return env.AI_AUDIT_DAILY_USD && Number.isFinite(n) && n > 0 && n <= 1_000 ? n : null;
}

/**
 * The free audit also shows up to five Reddit posts (the founder, 13 Dec 2026). Each audit starts
 * one paid vendor search, so it is off until AI_AUDIT_CUSTOMERS_ENABLED is "1" (and Reddit itself
 * is on and cleared, src/sources/registry.ts), and a daily limit is counted before any spend.
 */
export const customersEnabled = (env: Env = process.env): boolean =>
  env.AI_AUDIT_CUSTOMERS_ENABLED === "1";

export const customersDailyLimit = (env: Env = process.env): number =>
  whole(env.AI_AUDIT_CUSTOMERS_DAILY, 40, 500);

export function auditLimits(env: Env = process.env) {
  return {
    ip: whole(env.AI_AUDIT_PER_IP_DAILY, 3, 20),
    email: whole(env.AI_AUDIT_PER_EMAIL_DAILY, 2, 20),
    global: whole(env.AI_AUDIT_DAILY_CAP, 40, 1_000),
  };
}
