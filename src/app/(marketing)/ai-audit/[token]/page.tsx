import type { Metadata } from "next";
import Link from "next/link";
import { MAX_QUESTIONS, MIN_QUESTIONS } from "@/server/audit/rules";
import { loadAudit } from "@/server/audit/service";
import { auditOpen, auditStore } from "@/server/audit/wiring";
import { deleteAuditAction, runAuditAction } from "../actions";
import { DeleteButton } from "./delete-button";
import { QuestionForm } from "./question-form";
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

/** One audit: the editable questions, then the report. Whoever holds the link sees it. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await loadAudit(auditStore(), token, new Date());

  if (!row)
    return (
      <article className="space-y-4">
        <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">
          We could not find this audit
        </h1>
        <p>It may have been deleted, or the link is wrong. Audits are deleted after 30 days.</p>
        <p>
          <Link href="/ai-audit" className="underline">
            Start a new audit
          </Link>
        </p>
      </article>
    );

  const status = row.status;

  return (
    <article className="space-y-6">
      <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">
        Who does AI recommend?
      </h1>
      <p className="text-muted">Audit for {row.domain}</p>

      {status === "draft" ? (
        auditOpen() ? (
          <>
            <p>
              {row.questions.length > 0
                ? "These are questions a buyer might ask. Change any of them, remove some or add your own."
                : "We could not write questions from your site. Write your own below."}
            </p>
            <QuestionForm
              token={row.token}
              initialBrand={row.brand ?? ""}
              initialQuestions={row.questions}
              min={MIN_QUESTIONS}
              max={MAX_QUESTIONS}
              run={runAuditAction}
            />
          </>
        ) : (
          <p role="status" className="rounded-3xl border border-rule bg-panel p-6">
            The audit is not open yet. Check back soon.
          </p>
        )
      ) : null}

      {status === "running" ? (
        <p role="status" className="rounded-3xl border border-rule bg-panel p-6">
          This audit is running. Refresh this page in a minute. We will also email the report.
        </p>
      ) : null}

      {status === "failed" ? (
        <p role="status" className="rounded-3xl border border-rule bg-panel p-6">
          The audit could not get enough answers, so there is no report. Your site address, email
          and questions are deleted after 30 days.{" "}
          <Link href="/ai-audit" className="underline">
            Start a new audit
          </Link>
        </p>
      ) : null}

      {status === "done" && row.result ? <ReportView report={row.result} /> : null}

      <DeleteButton token={row.token} remove={deleteAuditAction} />
    </article>
  );
}
