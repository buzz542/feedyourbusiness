/**
 * The price tiers (the founder, 10 Dec 2026: "$29 is the search customers, then $69 is the current
 * product, then $149 we will need to add some things, and $349 for now"). docs/research/pricing-tiers.md
 * has the reasoning; docs/BILLING.md the Stripe steps.
 *
 * Two rules live here so no page or handler can break them:
 * - A tier is sold only when its features exist (`built`) and its Stripe price ID is set. Growth and
 *   Agency have nothing built behind them, so they are "Coming soon" whatever the env says.
 * - What a plan unlocks is `entitlementsFor`, read from `profiles.plan`, which only the Stripe
 *   webhook writes. The Founder plan is stored as 'pro', its name before tiers, so existing
 *   customers keep everything with no data change.
 */

export type TierId = "starter" | "founder" | "growth" | "agency";
/** profiles.plan (migration audit_conversion_tiers). */
export type StoredPlan = "none" | "starter" | "pro" | "growth" | "agency";

/** The Growth line that is true only while the weekly re-run is switched on (tierFeatures). */
export const RECHECK_FEATURE = "Your audit checked every 3 days instead of every week";

export interface Tier {
  id: TierId;
  name: string;
  /** What the webhook writes to profiles.plan for this tier. */
  plan: Exclude<StoredPlan, "none">;
  /** The advertised monthly price in cents (USD, tax included where it applies). */
  unitAmount: number;
  /** False until every feature the tier lists exists. Never sold while false. */
  built: boolean;
  /** One line under the name on the pricing page. */
  summary: string;
  /** What the tier includes, as the pricing page lists it. Each line has a claims row. */
  features: readonly string[];
  /** Includes the Get found tab (claimed audit, insights, site checks, weekly re-run). */
  getFound: boolean;
  /** Starts with the free 3-day trial. Starter does not (the founder, 12 Dec 2026). */
  trial: boolean;
  /** Includes suggested replies on Reply cards. Starter does not (the founder, 12 Dec 2026). */
  suggestedReplies: boolean;
}

export const TIERS: readonly Tier[] = [
  {
    id: "starter",
    name: "Starter",
    plan: "starter",
    unitAmount: 2900,
    built: true,
    summary: "Find clients: the people asking for what you built.",
    features: [
      "A daily feed of public conversations that match your product",
      "Rivals: posts about the tools you compete with",
      "Tracked links and marked customers",
    ],
    getFound: false,
    // The founder, 12 Dec 2026: "the $29 only find customer with no suggested replies", and the
    // free trial is for the $69 plan, not this one.
    trial: false,
    suggestedReplies: false,
  },
  {
    id: "founder",
    name: "Founder",
    plan: "pro",
    unitAmount: 6900,
    built: true,
    summary: "Find clients and get found.",
    features: [
      "Everything in Starter",
      "Suggested replies for you to change and post yourself",
      "Get found: your AI audit kept in your account, with every fix",
      "Which brands are named for each buyer question, and the pages cited",
      "Your own site's basic checks",
    ],
    getFound: true,
    trial: true,
    suggestedReplies: true,
  },
  {
    id: "growth",
    name: "Growth",
    plan: "growth",
    unitAmount: 14900,
    // Built 11 Dec 2026 (docs/TASKS.md GR1, GR2, GR3, GR5). Sold once its Stripe price exists.
    built: true,
    summary:
      "Everything in Founder, plus up to twice as many posts checked each day, your rivals tracked over time and CSV exports.",
    features: [
      "Everything in Founder",
      "Up to twice the daily collection for your feed",
      "Rivals over time in Get found",
      "Your feed and your Get found history as CSV",
      RECHECK_FEATURE,
    ],
    getFound: true,
    // No trial on Growth either (the founder, 12 Dec 2026): only Founder has one.
    trial: false,
    suggestedReplies: true,
  },
  {
    id: "agency",
    name: "Agency",
    plan: "agency",
    unitAmount: 34900,
    built: false,
    // Not built, and client workspaces and seats would need D9 changed: nothing is advertised.
    summary: "Details to come.",
    features: [],
    getFound: true,
    trial: true,
    suggestedReplies: true,
  },
] as const;

export const DEFAULT_TIER: TierId = "founder";

/**
 * A tier's feature lines as a page may show them: the every-3-days line only while the re-run is on
 * (AUDIT_RECHECK_ENABLED), so no card lists a check that does not run.
 */
export function tierFeatures(tier: Tier, opts: { recheckOn: boolean }): readonly string[] {
  return opts.recheckOn ? tier.features : tier.features.filter((f) => f !== RECHECK_FEATURE);
}

export const isTierId = (value: unknown): value is TierId =>
  typeof value === "string" && TIERS.some((t) => t.id === value);

export function tierById(id: TierId): Tier {
  return TIERS.find((t) => t.id === id)!;
}

/** The tier a stored plan belongs to, or null for 'none' and anything unknown. */
export function tierOfPlan(plan: string | null | undefined): Tier | null {
  return TIERS.find((t) => t.plan === plan) ?? null;
}

export interface Entitlements {
  /** The Find clients tab: Reply feed, Rivals, Results. */
  findClients: boolean;
  /** Suggested replies on Reply cards (Founder and up). */
  suggestedReplies: boolean;
  /** The Get found tab and the weekly re-run of the claimed audit. */
  getFound: boolean;
  /** CSV downloads of the Reply feed and the Get found history (Growth and up, GR1). */
  csvExport: boolean;
  /** Days between checks of the claimed audit: 7, or 3 for Growth and up (GR2). */
  recheckEveryDays: number;
  /** Rivals over time in Get found (Growth and up, GR3). */
  rivalTrend: boolean;
  /** Multiplier on the feed's daily collection budget (Growth and up, GR5). */
  feedBudgetFactor: number;
}

/** What Growth adds over Founder; Agency has it too. */
const GROWTH_AND_UP: ReadonlySet<StoredPlan> = new Set(["growth", "agency"]);

/**
 * What a plan unlocks, given that the subscription is entitled (trialing or active; the app gate
 * checks that separately). Unknown plans unlock nothing beyond Find clients, so a bad value can never
 * grant more than the cheapest tier.
 */
export function entitlementsFor(plan: string | null | undefined): Entitlements {
  const tier = tierOfPlan(plan);
  const growth = tier !== null && GROWTH_AND_UP.has(tier.plan);
  return {
    findClients: true,
    suggestedReplies: tier?.suggestedReplies ?? false,
    getFound: tier?.getFound ?? false,
    csvExport: growth,
    recheckEveryDays: growth ? 3 : 7,
    rivalTrend: growth,
    feedBudgetFactor: growth ? 2 : 1,
  };
}

type Env = Readonly<Record<string, string | undefined>>;
const PRICE = /^price_[A-Za-z0-9]+$/;

const ENV_VAR: Record<TierId, string> = {
  starter: "STRIPE_PRICE_ID_STARTER",
  founder: "STRIPE_PRICE_ID_FOUNDER",
  growth: "STRIPE_PRICE_ID_GROWTH",
  agency: "STRIPE_PRICE_ID_AGENCY",
};

export const priceEnvVar = (id: TierId): string => ENV_VAR[id];

/**
 * Each tier's Stripe price ID from the env; a tier without a well-formed ID is absent. The Founder
 * tier falls back to STRIPE_PRICE_ID, its name before tiers.
 */
export function priceIdsFromEnv(env: Env = process.env): Partial<Record<TierId, string>> {
  const out: Partial<Record<TierId, string>> = {};
  for (const tier of TIERS) {
    const raw =
      env[ENV_VAR[tier.id]] || (tier.id === "founder" ? env.STRIPE_PRICE_ID : undefined) || "";
    if (PRICE.test(raw.trim())) out[tier.id] = raw.trim();
  }
  return out;
}

/** Sold only when built and priced. */
export function isSellable(tier: Tier, priceIds: Partial<Record<TierId, string>>): boolean {
  return tier.built && Boolean(priceIds[tier.id]);
}

/** The tier a Stripe price belongs to, or null when the price is none of ours. */
export function tierForPriceId(
  priceId: string | null | undefined,
  priceIds: Partial<Record<TierId, string>>,
): Tier | null {
  if (!priceId) return null;
  return TIERS.find((t) => priceIds[t.id] === priceId) ?? null;
}

/** "$29" from 2900. Whole dollars only: every tier is priced in whole dollars. */
export const dollars = (cents: number): string => `$${Math.round(cents / 100)}`;
