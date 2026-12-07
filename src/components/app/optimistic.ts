/**
 * Optimistic card toggles with Undo (docs/DESIGN-V2.md 5; Vercel's interface guidelines): the
 * change shows at once, the server is asked after, and a refusal rolls it back and says so. Pure,
 * so the rules are unit tested; post-actions.tsx holds the state.
 */

export type ToggleState = "new" | "saved" | "replied" | "hidden";

export interface ToggleModel {
  state: ToggleState;
  /** What Undo goes back to; null when there is nothing to undo. */
  previous: ToggleState | null;
  /** The last change was refused by the server and rolled back. */
  failed: boolean;
}

/** Apply a change now. Keep `rollback` to restore if the server refuses it. */
export function begin(
  model: ToggleModel,
  next: ToggleState,
  { undo = false }: { undo?: boolean } = {},
): { model: ToggleModel; rollback: ToggleModel } {
  return {
    model: { state: next, previous: undo ? null : model.state, failed: false },
    rollback: { ...model, failed: false },
  };
}

/** The server's answer: keep the change, or go back to before it and say it did not save. */
export function settle(model: ToggleModel, rollback: ToggleModel, ok: boolean): ToggleModel {
  return ok ? model : { ...rollback, failed: true };
}
