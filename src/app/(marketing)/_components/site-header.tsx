import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";
import { isLaunchOpen } from "@/lib/launch";
import { auditLinkOpen } from "@/server/audit/wiring";
import { CtaLink } from "./tracked";

/**
 * The site navigation (the founder's redesign brief, 27 Nov 2026; design v2): a centered, rounded,
 * pale-grey bar with the icon and name, How it works, Example, Pricing, Sign in and, once sign-up
 * is open, Start free trial (from md up). Below 360px the name gives way to the icon alone.
 */
export function SiteHeader() {
  const open = isLaunchOpen();
  return (
    <header className="sticky top-3 z-30 py-3">
      <nav
        aria-label="Site"
        className="mx-auto flex max-w-4xl items-center gap-1 rounded-full border border-rule bg-panel/95 py-2 pr-2 pl-4 backdrop-blur-sm"
      >
        <Link href="/" className="mr-auto" aria-label="FeedYourBusiness, home">
          <Wordmark className="max-[359px]:hidden" />
          <Wordmark iconOnly className="min-[360px]:hidden" />
        </Link>
        <div className="hidden items-center gap-1 text-sm text-muted md:flex">
          <Link href="/#how" className="rounded-full px-3 py-1.5 hover:text-ink">
            How it works
          </Link>
          <Link href="/#example" className="rounded-full px-3 py-1.5 hover:text-ink">
            Example
          </Link>
          <Link href="/pricing" className="rounded-full px-3 py-1.5 hover:text-ink">
            Pricing
          </Link>
          {auditLinkOpen() ? (
            <Link href="/ai-audit" className="rounded-full px-3 py-1.5 hover:text-ink">
              Free AI audit
            </Link>
          ) : null}
        </div>
        <Link
          href="/login"
          className="rounded-full px-3 py-1.5 text-sm whitespace-nowrap text-muted hover:text-ink md:ml-2"
        >
          Sign in
        </Link>
        {/* To pricing, never straight to checkout: every page shows this button, and the full
            price and trial terms must sit beside the action that starts a paid trial. Hidden below
            md (the founder, 10 Dec 2026): on a phone it was clipped at the right edge, and the page's
            own primary button (the free audit) should not compete with it. */}
        {open ? (
          <CtaLink
            placement="nav"
            href="/pricing"
            className="hidden min-h-9 items-center rounded-full bg-accent-fill px-4 text-sm font-medium whitespace-nowrap text-accent-ink hover:opacity-90 md:inline-flex"
          >
            Start free trial
          </CtaLink>
        ) : null}
      </nav>
    </header>
  );
}
