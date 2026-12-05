"use client";

import { useSyncExternalStore } from "react";
import { currencyForRegion, regionFromLocale } from "./local-price";

/**
 * The currency a visitor picked for the price estimate, kept in memory only: nothing is stored in
 * the browser, so there is no cookie and no storage to disclose. It lasts while they move around
 * the site and resets on a full reload, when we guess again from the browser's language.
 */
let chosen: string | null = null;
const listeners = new Set<() => void>();

export function chooseCurrency(code: string): void {
  chosen = code;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const current = (): string => chosen ?? currencyForRegion(regionFromLocale(navigator.language));

/** The currency to show: the visitor's pick, else a guess; pounds on the server. */
export function useCurrency(): string {
  return useSyncExternalStore(subscribe, current, () => "GBP");
}
