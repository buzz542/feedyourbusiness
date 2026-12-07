/**
 * Reply tab keyboard shortcuts (docs/PLAN.md 4.4; docs/DESIGN-V2.md 5): j and k move between
 * cards, o opens the post, c copies the suggested reply, s saves, r marks replied, h hides, ? shows
 * the keys. After s, r or h the focus moves to the next card. s, r and h press the card's toggles, so a
 * second press moves the post back. Pure, so the mapping is unit tested.
 */

export type FeedKeyAction =
  "next" | "previous" | "open" | "copy" | "save" | "replied" | "hide" | "help";

export const FEED_KEYS: ReadonlyArray<[string, FeedKeyAction, string]> = [
  ["j", "next", "Next post"],
  ["k", "previous", "Previous post"],
  ["o", "open", "Open the post in a new tab"],
  ["c", "copy", "Copy the suggested reply"],
  ["s", "save", "Save, or unsave"],
  ["r", "replied", "Mark as replied, or unmark"],
  ["h", "hide", "Hide, or unhide"],
  ["?", "help", "Show or hide these keys"],
];

const BY_KEY = new Map(FEED_KEYS.map(([key, action]) => [key, action]));

export interface KeyLike {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  /** True for the auto-repeats of a key held down. */
  repeat?: boolean;
  /** The element the key was pressed in. */
  target: { tagName?: string; isContentEditable?: boolean } | null;
}

/** Null for keys we leave alone: typing in a field, or with a modifier (browser shortcuts). */
export function feedKeyAction(event: KeyLike): FeedKeyAction | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const tag = event.target?.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target?.isContentEditable)
    return null;
  const action = BY_KEY.get(event.key) ?? null;
  // A held key must not run an action again on every card it lands on: only moving repeats.
  if (event.repeat && action !== "next" && action !== "previous") return null;
  return action;
}

/** The card to move to: -1 means none chosen yet; it never runs past either end. */
export function moveIndex(current: number, action: "next" | "previous", count: number): number {
  if (count === 0) return -1;
  if (current < 0) return action === "next" ? 0 : count - 1;
  return Math.min(count - 1, Math.max(0, current + (action === "next" ? 1 : -1)));
}

/**
 * The card to focus after an action (docs/DESIGN-V2.md 5): save, mark replied and hide are done with
 * the card, so focus moves to the next one (staying on the last); open and copy leave it where it is.
 */
export function focusAfterAction(action: FeedKeyAction, current: number, count: number): number {
  if (action === "save" || action === "replied" || action === "hide")
    return Math.min(count - 1, current + 1);
  return current;
}
