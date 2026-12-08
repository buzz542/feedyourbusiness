import { classifyInput } from "./input";

/**
 * How setup starts (the founder, 8 Dec 2026): after a claimed audit it never asks for the website
 * again. With no product yet, the read starts on its own from the newest claimed audit's site and
 * lands on the usual "Here's what we found" check. It starts only while there is no product, so a
 * read that stopped part way never runs twice: the form then comes back, prefilled. With no claimed
 * audit, or no usable https site, it is the usual empty form. "Not my product?" asks again.
 */

export type OnboardingStart =
  | { kind: "auto"; url: string; domain: string }
  | { kind: "paste"; initial: string }
  | { kind: "found" };

interface ViewLike {
  product: { url: string | null; status: string };
  terms: readonly unknown[];
}

/** The site of a claimed audit, when the onboarding read can take it as it is. */
export function auditSite(url: string): string | null {
  if (!URL.canParse(url) || new URL(url).protocol !== "https:") return null;
  const input = classifyInput(url);
  return input.kind === "url" ? url : null;
}

export function onboardingStart(
  view: ViewLike | null,
  audits: readonly { url: string; domain: string }[],
  again: boolean,
): OnboardingStart {
  if (again) return { kind: "paste", initial: view?.product.url ?? "" };
  if (view && view.terms.length > 0) return { kind: "found" };
  const newest = audits[0];
  const site = newest ? auditSite(newest.url) : null;
  if (!view && site && newest) return { kind: "auto", url: site, domain: newest.domain };
  return { kind: "paste", initial: view ? (view.product.url ?? site ?? "") : "" };
}
