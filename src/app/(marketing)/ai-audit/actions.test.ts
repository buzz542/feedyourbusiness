import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Deleting an audit (F1 review): the report link deletes only an unclaimed audit; a claimed one
 * only its signed-in owner, with the user taken from the session and their own client.
 */

const s = vi.hoisted(() => ({
  viewer: null as string | null,
  owned: [] as unknown[][],
  byToken: [] as string[],
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/server/audit/viewer", () => ({ currentUserId: async () => s.viewer }));
vi.mock("@/server/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ db: 1 }),
}));
vi.mock("@/server/audit/owned", () => ({
  deleteOwnedAudit: async (...args: unknown[]) => {
    s.owned.push(args);
    return true;
  },
}));
vi.mock("@/server/audit/wiring", () => ({
  auditStore: () => ({
    remove: async (token: string) => {
      s.byToken.push(token);
      return false;
    },
  }),
  auditOpen: () => false,
  auditIpHash: () => "",
  createRunDeps: () => null,
  siteReader: () => ({}),
}));
vi.mock("@/server/llm", () => ({ createLlmFromEnv: () => null }));

const { deleteAuditAction, deleteOwnedAuditAction } = await import("./actions");
const ID = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  s.viewer = null;
  s.owned = [];
  s.byToken = [];
});

describe("deleteOwnedAuditAction", () => {
  it("refuses when nobody is signed in, and never asks the database", async () => {
    expect(await deleteOwnedAuditAction(ID)).toEqual({ ok: false });
    expect(s.owned).toEqual([]);
  });

  it("deletes for the session user, by id, through the user's own client", async () => {
    s.viewer = "00000000-0000-4000-8000-0000000000a1";
    expect(await deleteOwnedAuditAction(ID)).toEqual({ ok: true });
    expect(s.owned).toEqual([[{ db: 1 }, ID, s.viewer]]);
  });

  it("refuses an id that is not one", async () => {
    s.viewer = "00000000-0000-4000-8000-0000000000a1";
    expect(await deleteOwnedAuditAction("' or 1=1")).toEqual({ ok: false });
    expect(s.owned).toEqual([]);
  });
});

describe("deleteAuditAction", () => {
  it("goes through the store's token delete, which never deletes a claimed audit", async () => {
    expect(await deleteAuditAction("a".repeat(64))).toEqual({ ok: false });
    expect(s.byToken).toEqual(["a".repeat(64)]);
  });
});
