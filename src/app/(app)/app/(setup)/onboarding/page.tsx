import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/button";
import { loadOwnedAudits } from "@/server/audit/owned";
import { requireAppUser } from "@/server/auth/session";
import { onboardingStart } from "@/server/onboarding/from-audit";
import { loadOnboardingView } from "@/server/onboarding/wiring";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { confirmAction } from "./actions";
import { EditForm } from "./edit-form";
import { FoundSummary } from "./found-summary";
import { PasteForm } from "./paste-form";

export const metadata: Metadata = { title: "Set up your product" };
export const dynamic = "force-dynamic";
/** Reading the site (30 s) and the draft (45 s) fit with room to spare (8.3: under 2 minutes). */
export const maxDuration = 120;

/** Onboarding (docs/PLAN.md 4.3): paste one thing, see what we found, one click confirms. */
export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ again?: string }>;
}) {
  const user = await requireAppUser("/app/onboarding");
  const client = await createSupabaseServerClient();
  const view = await loadOnboardingView(client, user.id);
  // One product per account: a confirmed one goes to the app, never a second setup.
  if (view && view.product.status !== "draft") redirect("/app");
  const again = (await searchParams).again === "1";
  // A claimed audit already named the site: never ask for it again. A failed read is no audit.
  const audits = view && view.terms.length > 0 ? [] : await loadOwnedAudits(client).catch(() => []);
  const start = onboardingStart(view, audits, again);

  if (start.kind === "auto") {
    return (
      <>
        <h1 className="font-serif text-3xl tracking-tight">Set up your product</h1>
        <p className="mt-4 max-w-prose text-muted">
          {`We are reading ${start.domain}, the site from your audit: what it does, who it's for, its competitors and what people write when they need it. You check it before anything is collected.`}
        </p>
        <PasteForm auto={{ url: start.url, domain: start.domain }} />
      </>
    );
  }

  if (start.kind === "paste" || !view) {
    return (
      <>
        <h1 className="font-serif text-3xl tracking-tight">Set up your product</h1>
        <p className="mt-4 max-w-prose text-muted">
          Paste your website and we read it: what it does, who it&apos;s for, its competitors and
          what people write when they need it. You check it before anything is collected.
        </p>
        <PasteForm initial={start.kind === "paste" ? start.initial : ""} />
      </>
    );
  }

  return (
    <>
      <h1 className="mb-6 font-serif text-3xl tracking-tight">Here&apos;s what we found</h1>
      <FoundSummary view={view} />
      <form action={confirmAction} className="mt-6 flex flex-wrap items-center gap-4">
        <input type="hidden" name="seen" value={view.product.updated_at} />
        <Button type="submit">Looks right</Button>
        <Link href="/app/onboarding?again=1" className={buttonClass("quiet")}>
          Not my product?
        </Link>
      </form>
      <details className="mt-8">
        <summary className="cursor-pointer text-sm font-medium">Change something</summary>
        <EditForm view={view} />
      </details>
    </>
  );
}
