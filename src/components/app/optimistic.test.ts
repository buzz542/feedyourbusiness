import { describe, expect, it } from "vitest";
import { begin, settle, type ToggleModel } from "./optimistic";

/** Optimistic Save, Hide and I replied with Undo (docs/DESIGN-V2.md 5). */

const start: ToggleModel = { state: "new", previous: null, failed: false };

describe("optimistic toggles", () => {
  it("shows the change at once, before the server answers, with Undo ready", () => {
    const { model } = begin(start, "saved");
    expect(model).toEqual({ state: "saved", previous: "new", failed: false });
  });

  it("Undo restores the state before the change, and offers no Undo of the Undo", () => {
    const { model: saved } = begin(start, "saved");
    const { model: undone } = begin(saved, saved.previous!, { undo: true });
    expect(undone).toEqual({ state: "new", previous: null, failed: false });
  });

  it("rolls back and says so when the server refuses", () => {
    const { model, rollback } = begin(start, "hidden");
    expect(settle(model, rollback, false)).toEqual({ state: "new", previous: null, failed: true });
    expect(settle(model, rollback, true)).toEqual(model);
  });

  it("keeps the earlier Undo when an Undo itself fails", () => {
    const { model: saved } = begin(start, "saved");
    const { model: undone, rollback } = begin(saved, "new", { undo: true });
    expect(settle(undone, rollback, false)).toEqual({ ...saved, failed: true });
  });
});
