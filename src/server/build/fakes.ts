import type { BuildStore } from "./ports";
import type { BuildPost, PreviousTheme, ThemeRow } from "./synthesis";

/** BuildStore in memory, for tests. `saved` is keyed "<product>:<week>", as save_build_week replaces. */
export class MemoryBuildStore implements BuildStore {
  readonly products = new Map<string, { name: string; oneLiner: string | null }>();
  readonly posts = new Map<string, (BuildPost & { createdAt: Date })[]>();
  readonly saved = new Map<string, ThemeRow[]>();

  addPost(productId: string, post: BuildPost & { createdAt: Date }) {
    this.posts.set(productId, [...(this.posts.get(productId) ?? []), post]);
  }

  async product(productId: string) {
    return this.products.get(productId) ?? null;
  }

  async weekPosts(productId: string, from: Date, to: Date, _now: Date, limit: number) {
    return (this.posts.get(productId) ?? [])
      .filter((p) => p.createdAt >= from && p.createdAt < to)
      .slice(0, limit)
      .map(({ createdAt: _c, ...p }) => p);
  }

  async previous(productId: string, week: string): Promise<PreviousTheme[]> {
    return (this.saved.get(`${productId}:${week}`) ?? []).map((r) => ({
      kind: r.kind,
      themeKey: r.themeKey,
      count: r.count,
    }));
  }

  async save(productId: string, week: string, rows: readonly ThemeRow[]) {
    this.saved.set(`${productId}:${week}`, [...rows]);
    return rows.length;
  }
}
