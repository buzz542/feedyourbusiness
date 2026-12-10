import type { Metadata } from "next";
import { MAX_QUESTIONS, MIN_QUESTIONS } from "@/server/audit/rules";
import { auditOpen } from "@/server/audit/wiring";
import { auditEmailOptional } from "@/server/audit/config";
import { runDraftAction, startAuditAction } from "./actions";
import { AuditStart } from "./audit-start";

/** Reading the site and writing the questions can take a while; Vercel Hobby allows 60 seconds. */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Who does AI recommend?",
  description:
    "A free audit: ask Claude the questions your buyers ask, and see which brands and pages it names.",
  alternates: { canonical: "/ai-audit" },
};

/** The free audit's front page (audit-start.tsx). Every paragraph has a claims row. */
export default function Page() {
  return (
    <AuditStart
      open={auditOpen()}
      min={MIN_QUESTIONS}
      max={MAX_QUESTIONS}
      start={startAuditAction}
      runDraft={runDraftAction}
      emailRequired={!auditEmailOptional()}
    />
  );
}
