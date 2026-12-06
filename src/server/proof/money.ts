/** Revenue the user types and shows: whole minor units (pence, cents), never a float. */

/** The database's limit: 20,000,000.00 in one currency. */
const MAX_MINOR = 2_000_000_000;

export const CURRENCIES = ["GBP", "USD", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const isCurrency = (value: string): value is Currency =>
  (CURRENCIES as readonly string[]).includes(value);

/** "49", "49.50", "£1,200.00" as minor units; null for anything else (no negatives, 2 decimals at most). */
export function parseAmount(text: string): number | null {
  const cleaned = text.trim().replace(/^[£$€]/, "");
  if (!/^\d{1,3}(,\d{3})+(\.\d{1,2})?$|^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.replace(/,/g, "").split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor <= MAX_MINOR ? minor : null;
}

export function formatMinor(minor: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 100);
}
