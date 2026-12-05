/**
 * A rough price in the visitor's own currency, for display only. Checkout still charges GBP
 * (docs/claims.md "plan-price", "plan-local-estimate"). Nothing leaves the browser: the country
 * comes from the browser's locale, so there is no lookup, no cookie and no outbound call.
 *
 * The rates are fixed, rounded and approximate (units per 1 GBP, as of 4 Dec 2026). They are an
 * estimate shown as one, never a price. Refresh them by hand when they drift.
 */
const RATES: Record<string, { rate: number; symbol: string; digits: 0 | 2 }> = {
  USD: { rate: 1.27, symbol: "$", digits: 0 },
  EUR: { rate: 1.18, symbol: "€", digits: 0 },
  CAD: { rate: 1.76, symbol: "CA$", digits: 0 },
  AUD: { rate: 1.95, symbol: "A$", digits: 0 },
  NZD: { rate: 2.12, symbol: "NZ$", digits: 0 },
  CHF: { rate: 1.12, symbol: "CHF ", digits: 0 },
  SEK: { rate: 13.5, symbol: "SEK ", digits: 0 },
  NOK: { rate: 13.8, symbol: "NOK ", digits: 0 },
  DKK: { rate: 8.8, symbol: "DKK ", digits: 0 },
  SGD: { rate: 1.7, symbol: "S$", digits: 0 },
  JPY: { rate: 190, symbol: "¥", digits: 0 },
  INR: { rate: 106, symbol: "₹", digits: 0 },
};

const EURO_AREA = [
  "AT",
  "BE",
  "CY",
  "DE",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PT",
  "SI",
  "SK",
];

const CURRENCY_BY_REGION: Record<string, string> = {
  US: "USD",
  CA: "CAD",
  AU: "AUD",
  NZ: "NZD",
  CH: "CHF",
  SE: "SEK",
  NO: "NOK",
  DK: "DKK",
  SG: "SGD",
  JP: "JPY",
  IN: "INR",
  ...Object.fromEntries(EURO_AREA.map((r) => [r, "EUR"])),
};

/** The country in a browser locale such as "en-US"; a bare language gets its likely country. */
export function regionFromLocale(locale: string): string | null {
  if (!locale) return null;
  try {
    return new Intl.Locale(locale).maximize().region ?? null;
  } catch {
    return null;
  }
}

/**
 * The monthly price in the region's currency, rounded to a whole unit, or null where the price is
 * already in pounds or the region has no listed currency.
 */
export function estimateLocalPrice(
  gbpPence: number,
  region: string | null,
): { currency: string; text: string } | null {
  if (!region || region === "GB") return null;
  const currency = CURRENCY_BY_REGION[region];
  const entry = currency ? RATES[currency] : undefined;
  if (!currency || !entry) return null;
  const amount = Math.round((gbpPence / 100) * entry.rate);
  return { currency, text: `${entry.symbol}${amount.toLocaleString("en-US")}` };
}

/** The note shown under a price: the estimate, then plainly what is actually charged. */
export function localPriceNote(gbpPence: number, region: string | null): string | null {
  const local = estimateLocalPrice(gbpPence, region);
  if (!local) return null;
  const pounds = gbpPence / 100;
  return `About ${local.text} a month at recent exchange rates. You are charged £${pounds} in pounds sterling, and your bank may add a currency fee.`;
}

/** Pounds first, then every currency we can estimate. */
export const CURRENCIES: readonly string[] = ["GBP", ...Object.keys(RATES)];

/** The currency a country most likely uses, or GBP where we have no estimate for it. */
export function currencyForRegion(region: string | null): string {
  return (region && CURRENCY_BY_REGION[region]) || "GBP";
}

/** The note for a currency the visitor picked or we guessed; null for pounds or an unknown code. */
export function noteForCurrency(gbpPence: number, currency: string): string | null {
  const entry = RATES[currency];
  if (!entry) return null;
  const amount = Math.round((gbpPence / 100) * entry.rate);
  const pounds = gbpPence / 100;
  return `About ${entry.symbol}${amount.toLocaleString("en-US")} a month at recent exchange rates. You are charged £${pounds} in pounds sterling, and your bank may add a currency fee.`;
}
