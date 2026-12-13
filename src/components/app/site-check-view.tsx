"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { fixPrompt } from "@/server/audit/fix-prompt";
import { CopyPromptButton } from "./copy-prompt-button";
import { fixCount, SITE_CHECK_COPY, type SiteState } from "@/server/audit/site-check-copy";

/**
 * The own-site checks in Get found (docs/TASKS.md G4): each basic is a pass or a fix, with fixed
 * plain-English steps for a fix. Honest framing first: these are basics for search engines, and
 * nothing here promises a ranking or a change in what AI assistants say. "Check my site" asks the
 * server to run the checks again; nothing is stored.
 */

export type { SiteState } from "@/server/audit/site-check-copy";

export function CheckSiteButton() {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      disabled={busy}
      onClick={() => startTransition(() => router.refresh())}
    >
      {busy ? SITE_CHECK_COPY.pending : SITE_CHECK_COPY.button}
    </Button>
  );
}

export function SiteChecksView({ site }: { site: SiteState }) {
  return (
    <section id="on-site" className="flex flex-col gap-4">
      <h2 className="font-serif text-2xl tracking-tight">{SITE_CHECK_COPY.heading}</h2>
      <div className="flex flex-col gap-1 text-sm text-muted">
        <p>{SITE_CHECK_COPY.intro}</p>
        <p>{SITE_CHECK_COPY.honest}</p>
        <p>{SITE_CHECK_COPY.limits}</p>
      </div>
      {site === "pending" ? (
        <p role="status">{SITE_CHECK_COPY.pending}</p>
      ) : site === null ? null : site.kind === "unreachable" ? (
        <p role="status">{site.message}</p>
      ) : (
        <>
          {fixCount(site) === 0 ? <p>{SITE_CHECK_COPY.allPassed}</p> : null}
          <ul className="flex flex-col gap-3">
            {site.checks.map((c) => (
              <li
                key={c.id}
                data-site-check={c.id}
                data-ok={c.ok ? "true" : "false"}
                className="flex flex-col gap-2 rounded-2xl border border-rule bg-surface p-4"
              >
                <div className="flex items-baseline gap-3">
                  <span
                    className={
                      c.ok
                        ? "w-10 shrink-0 text-xs font-semibold uppercase text-muted"
                        : "w-10 shrink-0 text-xs font-semibold uppercase text-ink"
                    }
                  >
                    {c.ok ? "Pass" : "Fix"}
                  </span>
                  <span className="min-w-0 font-medium">{c.label}</span>
                </div>
                {c.steps.length > 0 ? (
                  <ol className="flex list-decimal flex-col gap-1.5 pl-14 text-sm">
                    {c.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                ) : null}
                {c.ok ? null : (
                  <div className="pl-14">
                    <CopyPromptButton
                      prompt={fixPrompt({ title: c.label, steps: c.steps }, null)}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {site === "pending" ? null : (
        <div>
          <CheckSiteButton />
        </div>
      )}
    </section>
  );
}
