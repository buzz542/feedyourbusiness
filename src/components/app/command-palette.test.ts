import { describe, expect, it } from "vitest";
import {
  COMMANDS,
  filterCommands,
  isImeKey,
  isPaletteShortcut,
  movePaletteIndex,
} from "./command-palette-model";

/** The command palette (docs/DESIGN-V2.md 5): Cmd or Ctrl+K, type to filter, arrows, Enter. */

const ev = (over: Partial<Parameters<typeof isPaletteShortcut>[0]> = {}) => ({
  key: "k",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...over,
});

describe("isPaletteShortcut", () => {
  it("is Cmd+K on a Mac and Ctrl+K elsewhere, upper or lower case", () => {
    expect(isPaletteShortcut(ev({ metaKey: true }))).toBe(true);
    expect(isPaletteShortcut(ev({ ctrlKey: true }))).toBe(true);
    expect(isPaletteShortcut(ev({ ctrlKey: true, key: "K" }))).toBe(true);
  });

  it("leaves a plain k (the previous-post key), Alt and Shift combinations alone", () => {
    expect(isPaletteShortcut(ev())).toBe(false);
    expect(isPaletteShortcut(ev({ metaKey: true, altKey: true }))).toBe(false);
    expect(isPaletteShortcut(ev({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isPaletteShortcut(ev({ ctrlKey: true, key: "j" }))).toBe(false);
  });
});

describe("filterCommands", () => {
  it("lists every place in the app when the query is empty", () => {
    expect(filterCommands("")).toEqual(COMMANDS);
    const hrefs = COMMANDS.flatMap((c) => (c.href ? [c.href] : []));
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/app/reply",
        "/app/reply?view=saved",
        "/app/reply?view=hidden",
        "/app/results",
        "/app/product",
        "/app/settings",
      ]),
    );
  });

  it("matches words in any order, by label or keyword, ignoring case", () => {
    expect(filterCommands("saved")[0]!.label).toBe("Saved");
    expect(filterCommands("BILL").map((c) => c.label)).toContain("Settings");
    expect(filterCommands("keys")[0]!.id).toBe("shortcuts");
    expect(filterCommands("zzz")).toEqual([]);
  });

  it("puts a label that starts with the query before one that only contains it", () => {
    const labels = filterCommands("re").map((c) => c.label);
    expect(labels[0]).toMatch(/^Re/);
  });

  it("never offers an action on a platform: every command is a place in our own app", () => {
    for (const c of COMMANDS) {
      if (c.href) expect(c.href.startsWith("/app")).toBe(true);
      expect(c.label).not.toMatch(/\b(post|reply to|vote|follow|message|send)\b/i);
    }
  });
});

describe("movePaletteIndex", () => {
  it("wraps at both ends and stays at -1 with nothing to choose", () => {
    expect(movePaletteIndex(0, "down", 3)).toBe(1);
    expect(movePaletteIndex(2, "down", 3)).toBe(0);
    expect(movePaletteIndex(0, "up", 3)).toBe(2);
    expect(movePaletteIndex(0, "down", 0)).toBe(-1);
  });
});

describe("isImeKey", () => {
  it("is true while an input method is composing, including Safari's keyCode 229", () => {
    expect(isImeKey({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(isImeKey({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(isImeKey({ isComposing: false, keyCode: 13 })).toBe(false);
    expect(isImeKey({})).toBe(false);
  });
});
