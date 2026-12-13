import type { ReactNode } from "react";

/** When the legal pages last changed (in force from launch, 2 December 2026; updated 8 December 2026 for the free audit, the $69 price and the claim; 10 December 2026 for the price tiers, the optional audit email and the report checks; 12 December 2026 for Starter without a trial; 13 December 2026 for the Reddit search in the free audit). */
export const LEGAL_LAST_UPDATED = "13 December 2026";

/**
 * A legal page (docs/PLAN.md 12.9), in force from launch. The founder could not use a solicitor
 * (1 Dec 2026), so the pages were checked against the UK rules in a build session instead.
 */
export function LegalDraft({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="space-y-6">
      <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">{title}</h1>
      <p className="text-sm text-muted">Last updated {LEGAL_LAST_UPDATED}.</p>
      {children}
    </article>
  );
}

export function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-2xl tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}
