import { loadAccountExport } from "@/server/account/account-server";
import { createCsvExportHandler } from "@/server/account/csv-handler";
import { loadAccount } from "@/server/auth/account";
import { guard } from "@/server/http/respond";
import { createSupabaseServerClient } from "@/server/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** CSV downloads for Growth and Agency (docs/TASKS.md GR1). */
export async function GET(request: Request) {
  const kind = new URL(request.url).searchParams.get("kind") ?? "";
  return guard(() =>
    createCsvExportHandler({
      async getUser() {
        const supabase = await createSupabaseServerClient();
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) return null;
        return { id: data.user.id, email: data.user.email ?? null };
      },
      getPlan: async (userId) => (await loadAccount(userId)).plan,
      load: loadAccountExport,
      now: () => new Date(),
    })(kind),
  );
}
