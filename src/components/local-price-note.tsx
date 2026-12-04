"use client";

import { useEffect, useState } from "react";
import { localPriceNote, regionFromLocale } from "@/lib/local-price";

/**
 * An estimate of the price in the visitor's own currency, shown under the pound price (the
 * founder, 4 Dec 2026). The server renders nothing, so the page stays static and the pound price
 * is always the first thing said; the browser adds the estimate from its own locale. No lookup,
 * no cookie. Checkout still charges pounds (docs/claims.md "plan-local-estimate").
 */
export function LocalPriceNote({ pence }: { pence: number }) {
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    // The visitor's country is known only in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNote(localPriceNote(pence, regionFromLocale(navigator.language)));
  }, [pence]);
  return note ? <p className="text-sm text-muted">{note}</p> : null;
}
