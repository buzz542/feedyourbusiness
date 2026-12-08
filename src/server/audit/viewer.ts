import "server-only";
import { createSupabaseAuthGateway } from "@/server/auth/supabase-auth";

/**
 * Who is looking at a public audit page, if anyone is signed in. Used only to decide whether the
 * owner of a claimed audit sees its Delete button; the delete itself checks again (owned.ts, RLS).
 */
export async function currentUserId(): Promise<string | null> {
  try {
    const auth = await createSupabaseAuthGateway();
    return (await auth.currentUser())?.id ?? null;
  } catch (error) {
    console.error(
      `[audit] viewer lookup failed: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
    return null;
  }
}
