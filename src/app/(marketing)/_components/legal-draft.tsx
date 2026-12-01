import type { ReactNode } from "react";

/** When the legal pages last changed (in force from launch, 2 December 2026). */
export const LEGAL_LAST_UPDATED = "2 December 2026";

/**
 * A legal page (docs/PLAN.md 12.9), in force from launch. The founder could not use a solicitor
 * (1 Dec 2026), so the pages were checked against the UK rules in a build session instead.
 */
export function LegalDraft({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="space-y-6">
      <h1 className="font-serif text-3xl tracking-tight">{title}</h1>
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
      <h2 id={id} className="font-serif text-2xl tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}
