"use client";

import { chooseCurrency, useCurrency } from "@/lib/currency-choice";
import { CURRENCIES } from "@/lib/local-price";

/**
 * A small currency picker for the top bar (the founder, 5 Dec 2026). It only changes the estimate
 * shown under the pound price; checkout still charges pounds. The choice is kept in memory only.
 */
export function CurrencyPicker() {
  const currency = useCurrency();
  return (
    <select
      aria-label="Currency"
      value={currency}
      onChange={(e) => chooseCurrency(e.target.value)}
      className="ml-auto rounded-full border border-rule bg-transparent py-1 pr-1 pl-2 text-sm text-muted hover:text-ink md:ml-2"
    >
      {CURRENCIES.map((code) => (
        <option key={code} value={code}>
          {code}
        </option>
      ))}
    </select>
  );
}
