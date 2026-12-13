import type { Metadata } from "next";
import { after } from "next/server";
import { Suspense } from "react";
import { auditEmailOptional } from "@/server/audit/config";
import { beginCustomerSearch } from "@/server/audit/customers";
import { createCustomerDeps } from "@/server/audit/customers-wiring";
import { buildFixes, publicFixes } from "@/server/audit/fixes";
import { conversationsWaiting } from "@/server/audit/leads";
import type { AuditReport } from "@/server/audit/rules";
import { TRIAL_DAYS } from "@/server/billing/constants";
import { MAX_QUESTIONS, MIN_QUESTIONS } from "@/server/audit/rules";
import { loadAudit, STALLED_AFTER_MS } from "@/server/audit/service";
import {
  auditMailer,
  auditOpen,
  auditStore,
  countWaiting,
  reportSiteCheck,
} from "@/server/audit/wiring";
import { currentUserId } from "@/server/audit/viewer";
import {
  deleteAuditAction,
  deleteOwnedAuditAction,
  emailReportAction,
  runAuditAction,
} from "../actions";
import { AuditFailed, AuditMissing, AuditNoResult, AuditRunning } from "./audit-states";
import { AuditQuestions, AuditFooter, AuditQuestionsClosed } from "./audit-views";
import { EmailReportForm } from "./email-report-form";
import { signupFromReport } from "./paywall";
import { FixesPending, FixesView, WaitingView } from "./report-fixes";
import { ReportView } from "./report-view";
import { PRICE } from "../../_components/price";

/** Give up on a slow dependency and show the report without it. */
function within<T>(ms: number, work: Promise<T>): Promise<T | null> {
  return Promise.race([
    work.catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

/**
 * The fix list: the own-site checks (fetchOwnSite, the audit's own site only, at most 5 requests,
 * nothing stored) plus the questions that did not name the brand. Only publicFixes reaches the view,
 * so a locked fix's steps never leave the server.
 */
async function ReportFixes({
  report,
  domain,
  siteUrl,
  token,
}: {
  report: AuditReport;
  domain: string;
  siteUrl: string;
  token: string;
}) {
  const site = await within(20_000, reportSiteCheck(siteUrl));
  const fixes = publicFixes(buildFixes(report, domain, site));
  return (
    <FixesView
      fixes={fixes}
      site={site?.kind === "checked" ? "checked" : "unreachable"}
      unlockHref={signupFromReport(token)}
      unlockLabel={TRIAL_DAYS > 0 ? `Start ${TRIAL_DAYS}-day free trial` : "Start the Founder plan"}
      priceLine={
        TRIAL_DAYS > 0
          ? `Free for ${TRIAL_DAYS} days, then ${PRICE} a month on the Founder plan, tax included where it applies. A card is required to start the trial.`
          : `${PRICE} a month on the Founder plan, tax included where it applies.`
      }
    />
  );
}

/** The conversations teaser: a count from Hacker News, asked for no posts (leads.ts). */
async function ReportWaiting({ report }: { report: AuditReport }) {
  const waiting = await within(6_000, conversationsWaiting(report, countWaiting, new Date()));
  return <WaitingView waiting={waiting} />;
}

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
            customers={createCustomerDeps().enabled()}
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
    case "done": {
      // The customers step (13 Dec 2026): start the Reddit search now, so it is under way while the
      // visitor reads the report. Idempotent, and a no-op while the step is off.
      const customers = row.result ? createCustomerDeps() : null;
      const customersOn = customers?.enabled() ?? false;
      if (customers && customersOn && !claimed)
        after(() =>
          beginCustomerSearch(customers, {
            token: row.token,
            brand: row.brand ?? row.domain,
            domain: row.domain,
            questions: row.questions,
          }),
        );
      return row.result ? (
        <>
          <ReportView
            report={row.result}
            domain={row.domain}
            token={row.token}
            claimed={claimed}
            owner={isOwner}
            nextHref={customersOn && !claimed ? `/ai-audit/${row.token}/customers` : null}
            fixes={
              <Suspense fallback={<FixesPending />}>
                <ReportFixes
                  report={row.result}
                  domain={row.domain}
                  siteUrl={row.url}
                  token={row.token}
                />
              </Suspense>
            }
            waiting={
              <Suspense fallback={null}>
                <ReportWaiting report={row.result} />
              </Suspense>
            }
            emailForm={
              !row.email && auditEmailOptional() && auditMailer() ? (
                <EmailReportForm send={emailReportAction.bind(null, row.token)} />
              ) : null
            }
          />
          {footer}
        </>
      ) : (
        <>
          <AuditNoResult />
          {footer}
        </>
      );
    }
    default:
      return <AuditMissing />;
  }
}
