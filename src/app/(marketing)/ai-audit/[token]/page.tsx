import type { Metadata } from "next";
import { MAX_QUESTIONS, MIN_QUESTIONS } from "@/server/audit/rules";
import { loadAudit, STALLED_AFTER_MS } from "@/server/audit/service";
import { auditOpen, auditStore } from "@/server/audit/wiring";
import { currentUserId } from "@/server/audit/viewer";
import { deleteAuditAction, deleteOwnedAuditAction, runAuditAction } from "../actions";
import { AuditFailed, AuditMissing, AuditNoResult, AuditRunning } from "./audit-states";
import { AuditQuestions, AuditFooter, AuditQuestionsClosed } from "./audit-views";
import { ReportView } from "./report-view";

/** The run asks every question, so it needs the full minute Vercel Hobby allows. */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** The link is a private key: never indexed, never sent on as a referrer. */
export const metadata: Metadata = {
  title: "Your AI audit",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * One audit: the editable questions, the run, then the report. Whoever holds the link sees it.
 * Each state is a plain view in audit-states.tsx and audit-views.tsx, which the dev-only design
 * preview also draws from invented data.
 */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await loadAudit(auditStore(), token, new Date());
  if (!row) return <AuditMissing />;

  // A claimed audit: the link still opens the report, but only its signed-in owner may delete it.
  const claimed = row.claimedAt !== null;
  const isOwner = claimed && row.ownerId !== null && (await currentUserId()) === row.ownerId;
  const footer = claimed ? (
    <AuditFooter target={row.id} remove={isOwner ? deleteOwnedAuditAction : null} claimed />
  ) : (
    <AuditFooter target={row.token} remove={deleteAuditAction} />
  );
  switch (row.status) {
    case "draft":
      return auditOpen() ? (
        <AuditQuestions
          token={row.token}
          domain={row.domain}
          brand={row.brand ?? ""}
          questions={row.questions}
          min={MIN_QUESTIONS}
          max={MAX_QUESTIONS}
          run={runAuditAction}
          footer={footer}
        />
      ) : (
        <AuditQuestionsClosed domain={row.domain} footer={footer} />
      );
    case "running":
      return (
        <>
          <AuditRunning
            token={row.token}
            questions={row.questions.length}
            stalledAfterMinutes={Math.round(STALLED_AFTER_MS / 60_000)}
          />
          {footer}
        </>
      );
    case "failed":
      return (
        <>
          <AuditFailed />
          {footer}
        </>
      );
    case "done":
      return row.result ? (
        <>
          <ReportView
            report={row.result}
            domain={row.domain}
            token={row.token}
            claimed={claimed}
            owner={isOwner}
          />
          {footer}
        </>
      ) : (
        <>
          <AuditNoResult />
          {footer}
        </>
      );
    default:
      return <AuditMissing />;
  }
}
