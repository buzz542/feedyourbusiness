"use client";

import { useCurrency } from "@/lib/currency-choice";
import { noteForCurrency } from "@/lib/local-price";

/**
 * An estimate of the price in the visitor's currency, shown under the pound price (the founder,
 * 4 Dec 2026). The currency is the one picked in the top bar, else a guess from the browser's
 * language. The server renders nothing, so the page stays static and the pound price is always
 * the first thing said. Checkout still charges pounds (docs/claims.md "plan-local-estimate").
 */
export function LocalPriceNote({ pence }: { pence: number }) {
  const note = noteForCurrency(pence, useCurrency());
  return note ? <p className="text-sm text-muted">{note}</p> : null;
}
