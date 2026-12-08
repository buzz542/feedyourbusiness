import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CLAIM_MESSAGES, claimPathFor, claimView } from "@/server/audit/claim-flow";
import { loadAudit } from "@/server/audit/service";
import { auditStore } from "@/server/audit/wiring";
import { termsPathFor } from "@/server/auth/gate";
import { hasAcceptedTerms, requireAppUser } from "@/server/auth/session";
import { claimAuditAction } from "./actions";
import { ClaimForm } from "./claim-form";

/** The token in the path is a private key: never indexed, never sent on as a referrer. */
export const metadata: Metadata = {
  title: "Add your audit",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

/**
 * The claim step (docs/PAID-FIX.md F1): sign-up from the report lands here, after the code and
 * the terms. One button adds the audit to the account; nothing is claimed on a GET.
 */
export default async function ClaimAuditPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const path = claimPathFor(token);
  if (!path) notFound();
  const user = await requireAppUser(path, { beforeTerms: true });
  if (!(await hasAcceptedTerms(user.id))) redirect(termsPathFor(path));

  const row = await loadAudit(auditStore(), token, new Date());
  const view = claimView(row);

  return (
    <>
      <h1 className="font-serif text-3xl tracking-tight">Add your audit to your account</h1>
      {view === "ready" && row ? (
        <>
          <p className="mt-4 max-w-prose text-muted">
            {`The AI audit for ${row.domain} will stay in your account until you delete it or delete your account. We remove the email address and connection details the audit was run with.`}
          </p>
          <ClaimForm claim={claimAuditAction.bind(null, token)} />
        </>
      ) : (
        <>
          <p className="mt-4 max-w-prose text-muted">
            {view === "not_ready" ? CLAIM_MESSAGES.not_ready : CLAIM_MESSAGES.not_found}
          </p>
          <Link
            href="/app"
            className="mt-8 inline-flex min-h-11 items-center underline underline-offset-4"
          >
            Continue
          </Link>
        </>
      )}
    </>
  );
}
