import { FEED_VIEWS } from "@/lib/feed-views";
import { VIEW_LABELS } from "./view-labels";

/**
 * The command palette's commands and keys (docs/DESIGN-V2.md 5), pure so they are unit tested.
 * Every command is a place in our own app or our own help: nothing here acts on a platform.
 */

export interface Command {
  id: string;
  label: string;
  /** Words people may type for it besides the label. */
  keywords: string;
  /** Where it goes; a command without one is handled by the palette (the keys list). */
  href?: string;
  group: "Views" | "Go to" | "Help";
}

const viewHref = (view: (typeof FEED_VIEWS)[number]) =>
  view === "today" ? "/app/reply" : `/app/reply?view=${view}`;

export const COMMANDS: readonly Command[] = [
  ...FEED_VIEWS.map((view): Command => ({
    id: `view-${view}`,
    label: VIEW_LABELS[view],
    keywords: "reply conversations feed posts",
    href: viewHref(view),
    group: "Views",
  })),
  {
    id: "get-found",
    label: "Get found",
    keywords: "audit ai assistants seo search cited sites",
    href: "/app/get-found",
    group: "Go to",
  },
  {
    id: "rivals",
    label: "Rivals",
    keywords: "competitors switching",
    href: "/app/rivals",
    group: "Go to",
  },
  {
    id: "results",
    label: "Results",
    keywords: "tracked links customers clicks",
    href: "/app/results",
    group: "Go to",
  },
  {
    id: "product",
    label: "Product",
    keywords: "profile terms searches website",
    href: "/app/product",
    group: "Go to",
  },
  {
    id: "settings",
    label: "Settings",
    keywords: "billing plan cancel email account export",
    href: "/app/settings",
    group: "Go to",
  },
  { id: "shortcuts", label: "Keyboard shortcuts", keywords: "keys help", group: "Help" },
];

/** Cmd+K on a Mac, Ctrl+K elsewhere; never a bare k, which is the previous-post key. */
export function isPaletteShortcut(e: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k";
}

/**
 * True while an input method editor (Japanese, Chinese, Korean) is composing: Enter and the
 * arrows then belong to the IME. Safari reports the Enter that ends a composition with keyCode 229
 * after compositionend, so isComposing alone is not enough.
 */
export function isImeKey(e: { isComposing?: boolean; keyCode?: number }): boolean {
  return e.isComposing === true || e.keyCode === 229;
}

/** Every word of the query in the label or keywords; labels that start with it come first. */
export function filterCommands(query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...COMMANDS];
  const q = query.trim().toLowerCase();
  return COMMANDS.filter((c) => {
    const hay = `${c.label} ${c.keywords}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  })
    .map((c, i) => ({ c, i, rank: c.label.toLowerCase().startsWith(q) ? 0 : 1 }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map(({ c }) => c);
}

/** Arrow keys move through the list and wrap; -1 when there is nothing to choose. */
export function movePaletteIndex(current: number, dir: "up" | "down", count: number): number {
  if (count === 0) return -1;
  return (current + (dir === "down" ? 1 : -1) + count) % count;
}
