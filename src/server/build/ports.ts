import type { BuildPost, PreviousTheme, ThemeRow } from "./synthesis";

/** The weekly Build synthesis's storage (docs/PLAN.md 8.4). Adapter: supabase-build.ts. Fake: fakes.ts. */
export interface BuildStore {
  /** The product's name and one-liner, or null when it is gone. */
  product(productId: string): Promise<{ name: string; oneLiner: string | null } | null>;
  /**
   * The product's relevant posts stored in [from, to) and still inside retention at `now`, best
   * match first, at most `limit`.
   */
  weekPosts(
    productId: string,
    from: Date,
    to: Date,
    now: Date,
    limit: number,
  ): Promise<BuildPost[]>;
  /** The Build rows saved for that week (its themes and opportunities, with their keys). */
  previous(productId: string, week: string): Promise<PreviousTheme[]>;
  /** Replace the week's Build rows (save_build_week); returns how many were saved. */
  save(productId: string, week: string, rows: readonly ThemeRow[]): Promise<number>;
}
