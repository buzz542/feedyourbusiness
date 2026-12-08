import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { termsPathFor } from "@/server/auth/gate";
import { DEFAULT_NEXT_PATH, safeNextPath } from "@/server/auth/next-path";
import { hasAcceptedTerms, requireAppUser } from "@/server/auth/session";
import { TermsForm } from "./terms-form";

/** `next` can carry an audit claim path, whose token is a private key: no index, no referrer. */
export const metadata: Metadata = {
  title: "Before you start",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

/** First sign-in: two confirmations on one screen (docs/PLAN.md 4.3). */
export default async function TermsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  // Where to go afterwards (an audit claim, PAID-FIX F1); only a safe app path is ever used.
  const next = typeof params.next === "string" ? safeNextPath(params.next) : DEFAULT_NEXT_PATH;
  const user = await requireAppUser(
    next === DEFAULT_NEXT_PATH ? "/app/terms" : termsPathFor(next),
    {
      beforeTerms: true,
    },
  );

  if (await hasAcceptedTerms(user.id)) redirect(next);

  return (
    <>
      <h1 className="font-serif text-3xl tracking-tight">Before you start</h1>
      <p className="mt-4 max-w-prose text-muted">
        FeedYourBusiness is for people 18 and older. Please confirm both to continue.
      </p>
      <TermsForm next={next === DEFAULT_NEXT_PATH ? null : next} />
    </>
  );
}
