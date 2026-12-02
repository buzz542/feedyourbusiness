import { TRIAL_DAYS } from "./constants";

export interface PriceTerms {
  /** Smallest currency unit, as Stripe stores it. */
  unitAmount: number;
  currency: string;
  interval: "day" | "week" | "month" | "year";
  intervalCount?: number;
}

export function formatMoney(unitAmount: number, currency: string): string {
  const formatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  });
  // Stripe stores amounts in the smallest unit: cents for USD, whole yen for JPY.
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(unitAmount / 10 ** digits);
}

export function formatInterval(interval: PriceTerms["interval"], count = 1): string {
  return count === 1 ? interval : `${count} ${interval}s`;
}

/**
 * The renewal terms shown before payment (DMCC: clear price, renewal and cancellation terms up
 * front). The same wording is used on the Stripe Checkout page and in the reminder email. The trial
 * is free (the founder, 2 Dec 2026), and the first charge is stated in the same sentence.
 */
export function renewalTerms(price: PriceTerms, trialDays: number = TRIAL_DAYS): string {
  const amount = formatMoney(price.unitAmount, price.currency);
  const every = formatInterval(price.interval, price.intervalCount);
  // No trial (a customer who chooses to start the plan now, 2 Dec 2026): charged today.
  if (trialDays <= 0) {
    return (
      `${amount} is charged today, then every ${every} until you cancel. ` +
      `You can cancel online from Settings in two clicks.`
    );
  }
  return (
    `Your ${trialDays}-day trial is free. When it ends, your card is charged ${amount}, ` +
    `then every ${every} until you cancel. You can cancel online from Settings in two clicks.`
  );
}
