import { describe, expect, it } from "vitest";
import { FEED_KEYS, feedKeyAction, focusAfterAction, moveIndex, type KeyLike } from "./feed-keys";

/** Reply tab keys (docs/PLAN.md 4.4). The browser wiring runs in tests/e2e/reply.spec.ts. */

const key = (k: string, over: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  target: { tagName: "BODY" },
  ...over,
});

describe("feedKeyAction", () => {
  it.each([
    ["j", "next"],
    ["k", "previous"],
    ["o", "open"],
    ["s", "save"],
    ["r", "replied"],
    ["h", "hide"],
    ["?", "help"],
    ["c", "copy"],
  ])("%s is %s", (k, action) => {
    expect(feedKeyAction(key(k))).toBe(action);
  });

  it("ignores a held key for actions, but lets j and k keep moving", () => {
    for (const k of ["s", "r", "h", "c", "o", "?"])
      expect(feedKeyAction(key(k, { repeat: true }))).toBeNull();
    expect(feedKeyAction(key("j", { repeat: true }))).toBe("next");
    expect(feedKeyAction(key("k", { repeat: true }))).toBe("previous");
  });

  it("leaves typing in a field, modifiers and other keys alone", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"])
      expect(feedKeyAction(key("j", { target: { tagName } }))).toBeNull();
    expect(
      feedKeyAction(key("s", { target: { tagName: "DIV", isContentEditable: true } })),
    ).toBeNull();
    expect(feedKeyAction(key("r", { metaKey: true }))).toBeNull();
    expect(feedKeyAction(key("s", { ctrlKey: true }))).toBeNull();
    expect(feedKeyAction(key("x"))).toBeNull();
    expect(feedKeyAction(key("J"))).toBeNull();
  });
});

describe("moveIndex", () => {
  it("starts at the first card going down and the last going up, and stops at the ends", () => {
    expect(moveIndex(-1, "next", 5)).toBe(0);
    expect(moveIndex(-1, "previous", 5)).toBe(4);
    expect(moveIndex(4, "next", 5)).toBe(4);
    expect(moveIndex(0, "previous", 5)).toBe(0);
    expect(moveIndex(2, "next", 5)).toBe(3);
    expect(moveIndex(0, "next", 0)).toBe(-1);
  });
});

describe("focusAfterAction (docs/DESIGN-V2.md 5: after an action, focus moves to the next row)", () => {
  it("moves on after save, mark replied and hide, and stays on the last row at the end", () => {
    for (const action of ["save", "replied", "hide"] as const) {
      expect(focusAfterAction(action, 1, 4)).toBe(2);
      expect(focusAfterAction(action, 3, 4)).toBe(3);
    }
  });

  it("stays put after open and copy, which leave the row to be worked on", () => {
    expect(focusAfterAction("open", 1, 4)).toBe(1);
    expect(focusAfterAction("copy", 1, 4)).toBe(1);
  });
});

describe("the keys list", () => {
  it("names copy, and the palette shortcut, so the help shows every key", () => {
    expect(FEED_KEYS.map(([k]) => k)).toContain("c");
  });

  it("ignores every key typed in the reply field or any other field, copy included", () => {
    for (const k of ["c", "s", "h", "r", "j", "k", "o", "?"])
      expect(feedKeyAction(key(k, { target: { tagName: "TEXTAREA" } }))).toBeNull();
  });
});
