import type { RecheckConfig } from "./recheck";

/**
 * The weekly re-run's switch and limits from the environment (docs/PLAN.md 14). Off unless
 * `AUDIT_RECHECK_ENABLED` is exactly "1": it costs money per paying user. Limits that are not a
 * number in range fall back to the defaults, never to "no limit".
 */

type Env = Readonly<Record<string, string | undefined>>;

export const DEFAULT_MAX_PER_DAY = 50;
export const DEFAULT_DAILY_SHARE = 0.4;

const whole = (raw: string | undefined, fallback: number, max: number) => {
  const n = Number(raw);
  return raw && Number.isInteger(n) && n >= 1 && n <= max ? n : fallback;
};
const share = (raw: string | undefined, fallback: number) => {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= 0.05 && n <= 1 ? n : fallback;
};

export const recheckEnabled = (env: Env = process.env): boolean =>
  env.AUDIT_RECHECK_ENABLED === "1";

export function loadRecheckConfig(env: Env = process.env): RecheckConfig {
  return {
    enabled: recheckEnabled(env),
    maxPerDay: whole(env.AUDIT_RECHECK_MAX_PER_DAY, DEFAULT_MAX_PER_DAY, 500),
    dailyShare: share(env.AUDIT_RECHECK_DAILY_SHARE, DEFAULT_DAILY_SHARE),
  };
}
