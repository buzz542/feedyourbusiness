"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ComponentType } from "react";
import { cx } from "@/components/ui/cx";
import {
  AllIcon,
  HiddenIcon,
  ProductIcon,
  RepliedIcon,
  ResultsIcon,
  RivalsIcon,
  SavedIcon,
  SettingsIcon,
  TodayIcon,
  FindClientsIcon,
  GetFoundIcon,
} from "@/components/ui/icons";
import { FEED_VIEWS, type FeedView, type ViewCounts } from "@/lib/feed-views";
import { useFeedCounts } from "./feed-counts";
import { VIEW_LABELS } from "./view-labels";

export type NavItem =
  FeedView | "rivals" | "threads" | "results" | "get-found" | "product" | "settings";
export type Section = "find" | "get-found";

const ICONS: Record<NavItem, ComponentType<{ size?: number }>> = {
  today: TodayIcon,
  all: AllIcon,
  saved: SavedIcon,
  replied: RepliedIcon,
  hidden: HiddenIcon,
  rivals: RivalsIcon,
  threads: GetFoundIcon,
  results: ResultsIcon,
  "get-found": GetFoundIcon,
  product: ProductIcon,
  settings: SettingsIcon,
};

export const viewHref = (view: FeedView): string =>
  view === "today" ? "/app/reply" : `/app/reply?view=${view}`;

/** Which item the address is on: a Reply view (Today by default), another page, or none. */
export function currentNavItem(pathname: string | null, view: string | null): NavItem | null {
  if (pathname === "/app/settings" || pathname?.startsWith("/app/settings/")) return "settings";
  if (pathname === "/app/rivals") return "rivals";
  if (pathname === "/app/threads") return "threads";
  if (pathname === "/app/results") return "results";
  if (pathname === "/app/get-found") return "get-found";
  if (pathname === "/app/product") return "product";
  if (pathname !== "/app/reply") return null;
  return (FEED_VIEWS as readonly string[]).includes(view ?? "") ? (view as FeedView) : "today";
}

/**
 * The two tabs (the founder, 8 Dec 2026): Find clients holds the Reply views, Rivals and Results;
 * Get found stands alone. Product and Settings belong to the account, in neither tab.
 */
export function sectionOf(item: NavItem | null): Section | null {
  if (item === "get-found") return "get-found";
  if (item === null || item === "product" || item === "settings") return null;
  return "find";
}

const TABS: ReadonlyArray<{ id: Section; href: string; label: string }> = [
  { id: "find", href: "/app/reply", label: "Find clients" },
  { id: "get-found", href: "/app/get-found", label: "Get found" },
];

function Count({ value, badge }: { value: number; badge?: boolean }) {
  return (
    <span
      className={cx(
        "tabular-nums",
        badge
          ? "absolute -top-1.5 left-3.5 min-w-5 rounded-full border border-rule bg-surface px-1 text-center text-[10px] leading-4 text-ink"
          : "text-xs text-muted",
      )}
    >
      {value}
      <span className="sr-only">{value === 1 ? " conversation" : " conversations"}</span>
    </span>
  );
}

type Item = { id: NavItem; href: string; label: string; count?: number; note?: string };

/** Inside Find clients: the five Reply views with their counts, then Rivals and Results. */
function findItems(counts: ViewCounts | null, threads = false): Item[] {
  return [
    ...FEED_VIEWS.map((view) => ({
      id: view,
      href: viewHref(view),
      label: VIEW_LABELS[view],
      count: counts?.[view],
    })),
    { id: "rivals", href: "/app/rivals", label: "Rivals", note: "Included" },
    // Only while the Google threads page is switched on (GOOGLE_THREADS_ENABLED, 13 Dec 2026).
    ...(threads ? [{ id: "threads" as const, href: "/app/threads", label: "Google threads" }] : []),
    { id: "results", href: "/app/results", label: "Results" },
  ];
}

function CurrentBar({ side }: { side: "left" | "top" | "bottom" }) {
  return (
    <span
      data-current-bar=""
      aria-hidden="true"
      className={cx(
        "absolute bg-accent",
        side === "left" && "inset-y-1.5 left-0 w-[3px] rounded-r-sm",
        side === "top" && "inset-x-4 top-0 h-[3px] rounded-b-sm",
        side === "bottom" && "inset-x-2 bottom-0 h-[3px] rounded-t-sm",
      )}
    />
  );
}

function PanelLink({ item, on, indent }: { item: Item; on: boolean; indent?: boolean }) {
  const Icon = ICONS[item.id];
  return (
    <Link
      href={item.href}
      aria-current={on ? "page" : undefined}
      className={cx(
        "relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm",
        indent && "pl-6",
        on
          ? "bg-selected font-semibold text-ink"
          : "text-muted hover:bg-selected/60 hover:text-ink",
      )}
    >
      {on ? <CurrentBar side="left" /> : null}
      <Icon />
      <span className="flex-1">{item.label}</span>
      {item.note ? (
        <span className="rounded-full border border-rule px-2 py-0.5 text-[10px] leading-none text-muted">
          {item.note}
        </span>
      ) : null}
      {item.count !== undefined ? <Count value={item.count} /> : null}
    </Link>
  );
}

/**
 * The two tabs, Find clients and Get found (the founder, 8 Dec 2026). "panel" is the side panel on
 * wide screens and the narrow screens' drawer: each tab, with Find clients' views, Rivals and Results
 * indented under it. "bar" is the narrow screens' tab bar: the two tabs only. "sub" is the row of
 * Find clients' pages shown on narrow screens while you are in it. The current item has
 * aria-current, a heavier weight and a bar in the accent color, never color alone.
 */
export function ViewNavList({
  variant,
  current,
  counts,
  className,
  threads = false,
}: {
  variant: "panel" | "bar" | "sub";
  current: NavItem | null;
  counts: ViewCounts | null;
  className?: string;
  /** Lists Google threads, while that page is on. */
  threads?: boolean;
}) {
  const section = sectionOf(current);

  if (variant === "sub") {
    return (
      <nav aria-label="Find clients" className={className}>
        <ul className="flex gap-1 overflow-x-auto">
          {findItems(counts, threads).map((item) => {
            const on = item.id === current;
            return (
              <li key={item.id} className="shrink-0">
                <Link
                  href={item.href}
                  aria-current={on ? "page" : undefined}
                  className={cx(
                    "relative inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm whitespace-nowrap",
                    on ? "font-semibold text-ink" : "text-muted hover:text-ink",
                  )}
                >
                  {on ? <CurrentBar side="bottom" /> : null}
                  {item.label}
                  {item.count !== undefined ? <Count value={item.count} /> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  if (variant === "bar") {
    return (
      <nav aria-label="Main" className={className}>
        <ul data-tabs="" className="flex">
          {TABS.map((tab) => {
            const on = tab.id === section;
            const Icon = tab.id === "find" ? FindClientsIcon : GetFoundIcon;
            return (
              <li key={tab.id} data-tab={tab.id} className="flex-1">
                <Link
                  href={tab.href}
                  aria-current={on ? "page" : undefined}
                  className={cx(
                    "relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] leading-none",
                    on
                      ? "bg-selected font-semibold text-ink"
                      : "text-muted hover:bg-selected/60 hover:text-ink",
                  )}
                >
                  {on ? <CurrentBar side="top" /> : null}
                  <Icon size={20} />
                  <span>{tab.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label="Main" className={className}>
      <ul data-tabs="" className="flex flex-col gap-4">
        {/* Get found first in the side panel (the founder, 13 Dec 2026): below Find clients'
            seven links it sat under the fold on an iPad, and people missed it. */}
        {[...TABS].reverse().map((tab) => (
          <li key={tab.id} data-tab={tab.id} className="flex flex-col gap-0.5">
            <Link
              href={tab.href}
              data-section-current={tab.id === section ? "" : undefined}
              aria-current={tab.id === "get-found" && current === "get-found" ? "page" : undefined}
              className={cx(
                "relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-semibold",
                tab.id === "get-found" && current === "get-found"
                  ? "bg-selected text-ink"
                  : "text-ink hover:bg-selected/60",
              )}
            >
              {tab.id === "get-found" && current === "get-found" ? (
                <CurrentBar side="left" />
              ) : null}
              {tab.id === "find" ? <FindClientsIcon /> : <GetFoundIcon />}
              <span className="flex-1">{tab.label}</span>
            </Link>
            {tab.id === "find" ? (
              <ul className="flex flex-col gap-0.5">
                {findItems(counts, threads).map((item) => (
                  <li key={item.id} className={cx(item.id === "rivals" && "mt-2")}>
                    <PanelLink item={item} on={item.id === current} indent />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Product and Settings: the account's own pages, apart from the two tabs. */
export function AccountNav({
  current,
  className,
}: {
  current: NavItem | null;
  className?: string;
}) {
  const items: Item[] = [
    { id: "product", href: "/app/product", label: "Product" },
    { id: "settings", href: "/app/settings", label: "Settings" },
  ];
  return (
    <nav aria-label="Account" className={className}>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item.id}>
            <PanelLink item={item} on={item.id === current} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The views nav for the frame: the current item from the address, counts from the provider. */
export function ViewNav({
  variant,
  className,
  threads = false,
}: {
  variant: "panel" | "bar" | "sub";
  className?: string;
  threads?: boolean;
}) {
  const pathname = usePathname();
  const view = useSearchParams()?.get("view") ?? null;
  const { counts } = useFeedCounts();
  return (
    <ViewNavList
      variant={variant}
      current={currentNavItem(pathname, view)}
      counts={counts}
      className={className}
      threads={threads}
    />
  );
}

/** Product and Settings for the frame, the current one from the address. */
export function AccountNavFromPath({ className }: { className?: string }) {
  const pathname = usePathname();
  return <AccountNav current={currentNavItem(pathname, null)} className={className} />;
}

/** The row of Find clients' pages on narrow screens, only while you are in Find clients. */
export function SectionRow() {
  const pathname = usePathname();
  const view = useSearchParams()?.get("view") ?? null;
  const { counts } = useFeedCounts();
  const current = currentNavItem(pathname, view);
  if (sectionOf(current) !== "find") return null;
  return (
    <div data-section-row="" className="border-b border-rule bg-panel px-2 lg:hidden">
      <ViewNavList variant="sub" current={current} counts={counts} />
    </div>
  );
}
