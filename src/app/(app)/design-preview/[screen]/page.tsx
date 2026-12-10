import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  AuditFailed,
  AuditMissing,
  AuditNoResult,
  AuditRunning,
} from "@/app/(marketing)/ai-audit/[token]/audit-states";
import { ReportView } from "@/app/(marketing)/ai-audit/[token]/report-view";
import { FixesView, WaitingView } from "@/app/(marketing)/ai-audit/[token]/report-fixes";
import { buildFixes, publicFixes } from "@/server/audit/fixes";
import { SITE_CHECK_STEPS } from "@/server/audit/site-check-copy";
import { SiteFooter } from "@/app/(marketing)/_components/site-footer";
import { SiteHeader } from "@/app/(marketing)/_components/site-header";
import { AppFrame } from "@/components/app/app-frame";
import { MAX_QUESTIONS, MIN_QUESTIONS } from "@/server/audit/rules";
import { STALLED_AFTER_MS } from "@/server/audit/service";
import { FooterPreview, QuestionsPreview, StartPreview } from "../audit-preview";
import { EXAMPLE_QUESTIONS, exampleReport } from "../fakes";
import { ReplyPreview } from "../reply-preview";

/**
 * Design preview (docs/DESIGN-V2.md 7): screens that need a database in real use, rendered from
 * invented example data so they can be screenshotted on localhost. Only `next dev` serves them;
 * every build, preview deployments included, answers 404. No real person, post or brand appears.
 */
export const metadata: Metadata = {
  title: "Design preview",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** A public page as the marketing layout draws it, labeled as an invented example. */
function Site({ children }: { children: ReactNode }) {
  return (
    <div data-site="" className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-6">
      <SiteHeader />
      <main id="main" className="flex-1 py-10">
        <div className="mx-auto w-full max-w-3xl">
          <p className="mb-6 text-xs font-semibold tracking-[0.14em] text-muted uppercase">
            Example, invented
          </p>
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/**
 * Every state of the free audit (docs/DESIGN-V2.md 7, P5) and the Reply list. The audit's views are
 * the same components the real pages render, given invented data.
 */
const SCREENS: Record<string, () => ReactNode> = {
  "audit-start": () => (
    <Site>
      <StartPreview open min={MIN_QUESTIONS} max={MAX_QUESTIONS} />
    </Site>
  ),
  "audit-closed": () => (
    <Site>
      <StartPreview open={false} min={MIN_QUESTIONS} max={MAX_QUESTIONS} />
    </Site>
  ),
  "audit-questions": () => (
    <Site>
      <QuestionsPreview min={MIN_QUESTIONS} max={MAX_QUESTIONS} />
    </Site>
  ),
  "audit-questions-refused": () => (
    <Site>
      <QuestionsPreview min={MIN_QUESTIONS} max={MAX_QUESTIONS} refused />
    </Site>
  ),
  "audit-running": () => (
    <Site>
      <AuditRunning
        token={"0".repeat(64)}
        questions={EXAMPLE_QUESTIONS.length}
        stalledAfterMinutes={Math.round(STALLED_AFTER_MS / 60_000)}
      />
      <FooterPreview />
    </Site>
  ),
  report: () => (
    <Site>
      <ReportView
        report={exampleReport()}
        domain="ledgerly.example"
        token={"0".repeat(64)}
        fixes={
          <FixesView
            fixes={publicFixes(
              buildFixes(exampleReport(), "ledgerly.example", {
                kind: "checked",
                site: "https://ledgerly.example/",
                checks: [
                  { id: "indexable", label: "", ok: true, steps: [] },
                  { id: "sitemap", label: "", ok: false, steps: [SITE_CHECK_STEPS.sitemap] },
                  {
                    id: "description",
                    label: "",
                    ok: false,
                    steps: [SITE_CHECK_STEPS.description],
                  },
                ],
              }),
            )}
            site="checked"
            unlockHref="/signup"
            unlockLabel="Start 3-day free trial"
            priceLine="Free for 3 days, then $69 a month on the Founder plan, tax included where it applies. A card is required to start the trial."
          />
        }
        waiting={
          <WaitingView waiting={{ count: 37, platform: "Hacker News", terms: ["Xero", "Wave"] }} />
        }
      />
      <FooterPreview />
    </Site>
  ),
  "audit-failed": () => (
    <Site>
      <AuditFailed />
      <FooterPreview />
    </Site>
  ),
  "audit-no-result": () => (
    <Site>
      <AuditNoResult />
      <FooterPreview />
    </Site>
  ),
  "audit-deleted": () => (
    <Site>
      <AuditMissing />
    </Site>
  ),
  reply: () => (
    <AppFrame productName="Ledgerly (example)" email={null} counts={null} threshold={60}>
      <p className="mb-4 text-xs font-semibold tracking-[0.14em] text-muted uppercase">
        Example, invented
      </p>
      <ReplyPreview now="2026-12-07T10:00:00Z" />
    </AppFrame>
  ),
};

export default async function DesignPreview({ params }: { params: Promise<{ screen: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { screen } = await params;
  const render = SCREENS[screen];
  if (!render) notFound();
  return render();
}
