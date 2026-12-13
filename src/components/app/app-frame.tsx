import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter } from "@/app/(marketing)/_components/site-footer";
import { Wordmark } from "@/components/ui/brand";
import { MenuIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import type { ViewCounts } from "@/lib/feed-views";
import { AccountMenu } from "./account-menu";
import { CommandPalette, PaletteTrigger } from "./command-palette";
import { FeedCountsProvider } from "./feed-counts";
import { AccountNavFromPath, SectionRow, ViewNav } from "./view-nav";

/**
 * The app frame (docs/PLAN.md 9.5, two tabs since the founder's 8 Dec 2026 change). Wide screens
 * (1024px and up): a fixed side panel with the wordmark, the product, the two tabs (Find clients,
 * with its views, Rivals and Results under it, and Get found), then the account area (Product,
 * Settings, the account), with the page in the main column. Narrow screens (iPad portrait and
 * phones): a top bar with a Menu button that opens a navigation drawer with the same, a row of Find
 * clients' pages while you are in it, and a tab bar of the two tabs at the bottom. Go to, or
 * Cmd/Ctrl+K, opens the command palette on every screen.
 */
export function AppFrame({
  productName,
  email,
  counts,
  threshold,
  threads = false,
  children,
}: {
  productName: string | null;
  email: string | null;
  counts: ViewCounts | null;
  threshold: number | null;
  /** The Google threads page is on (GOOGLE_THREADS_ENABLED). */
  threads?: boolean;
  children: ReactNode;
}) {
  return (
    <FeedCountsProvider initial={counts} threshold={threshold}>
      <div
        data-app-theme=""
        className="theme-dark min-h-dvh bg-panel text-ink lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]"
      >
        <aside className="hidden bg-panel lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
          <div className="px-5 pt-6 pb-5">
            <Link href="/app" aria-label="FeedYourBusiness, app home">
              <Wordmark />
            </Link>
            {productName ? (
              <p className="mt-0.5 truncate text-sm text-muted" title={productName}>
                {productName}
              </p>
            ) : null}
          </div>
          <div className="px-3 pb-3">
            <PaletteTrigger className="w-full" />
          </div>
          <ViewNav threads={threads} variant="panel" className="flex-1 overflow-y-auto px-3" />
          <div className="px-5 py-4">
            <AccountNavFromPath className="-mx-3 mb-3" />
            <AccountMenu email={email} variant="inline" />
            <p className="mt-3 text-xs text-muted">
              Press{" "}
              <kbd className="rounded-md border border-control px-1 font-mono text-ink">?</kbd> on
              the Reply list for its keys.
            </p>
          </div>
        </aside>
        <div className="flex min-h-dvh min-w-0 flex-col bg-paper lg:my-3 lg:mr-3 lg:min-h-[calc(100dvh-1.5rem)] lg:rounded-3xl lg:border lg:border-rule">
          <header className="flex items-center gap-3 border-b border-rule bg-panel px-4 py-2.5 sm:px-6 lg:hidden">
            <Link href="/app" aria-label="FeedYourBusiness, app home">
              <Wordmark />
            </Link>
            {productName ? (
              <span className="hidden min-w-0 truncate text-sm text-muted sm:inline">
                {productName}
              </span>
            ) : null}
            {/* The drawer holds every place in the app and the account; the tab bar below keeps
                the five views one tap away (the founder's brief: a navigation drawer on phones). */}
            <div className="ml-auto flex items-center gap-1">
              <PaletteTrigger className="border-transparent" />
              <Sheet
                id="app-menu"
                title="Menu"
                side="left"
                closeAbove="(min-width: 1024px)"
                trigger={
                  <>
                    <MenuIcon />
                    Menu
                  </>
                }
                triggerClassName="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm text-muted hover:text-ink"
              >
                {productName ? (
                  <p className="truncate text-sm text-muted" title={productName}>
                    {productName}
                  </p>
                ) : null}
                <ViewNav threads={threads} variant="panel" />
                <div className="border-t border-rule pt-4">
                  <AccountNavFromPath className="-mx-3 mb-3" />
                  <AccountMenu email={email} variant="inline" />
                </div>
              </Sheet>
            </div>
          </header>
          <SectionRow />
          <main id="main" className="flex-1 px-4 pt-6 pb-10 sm:px-6 lg:px-10 lg:pt-8">
            <div className="mx-auto w-full max-w-3xl">{children}</div>
          </main>
          <div className="px-4 pb-20 sm:px-6 lg:px-10 lg:pb-0">
            <div className="mx-auto w-full max-w-3xl">
              <SiteFooter signedIn />
            </div>
          </div>
        </div>
        <ViewNav
          threads={threads}
          variant="bar"
          className="fixed inset-x-0 bottom-0 z-20 border-t border-rule bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden"
        />
        <CommandPalette />
      </div>
    </FeedCountsProvider>
  );
}
