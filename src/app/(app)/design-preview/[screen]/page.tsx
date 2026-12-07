import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ReportView } from "@/app/(marketing)/ai-audit/[token]/report-view";
import { SiteFooter } from "@/app/(marketing)/_components/site-footer";
import { SiteHeader } from "@/app/(marketing)/_components/site-header";
import { AppFrame } from "@/components/app/app-frame";
import { exampleReport } from "../fakes";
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

const SCREENS: Record<string, () => ReactNode> = {
  report: () => (
    <div data-site="" className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-6">
      <SiteHeader />
      <main id="main" className="flex-1 py-10">
        <article className="mx-auto w-full max-w-3xl space-y-6">
          <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
            Example, invented
          </p>
          <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">
            Who does AI recommend?
          </h1>
          <p className="text-muted">Audit for ledgerly.example</p>
          <ReportView report={exampleReport()} />
        </article>
      </main>
      <SiteFooter />
    </div>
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
