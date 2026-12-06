import type { Metadata } from "next";
import Link from "next/link";
import { auditOpen } from "@/server/audit/wiring";
import { startAuditAction } from "./actions";
import { StartForm } from "./start-form";

/** Reading the site and writing the questions can take a while; Vercel Hobby allows 60 seconds. */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Who does AI recommend?",
  description:
    "A free audit: ask Claude the questions your buyers ask, and see which brands and pages it names.",
  alternates: { canonical: "/ai-audit" },
};

/** The free audit's front page. Every paragraph has a claims row. */
export default function Page() {
  const open = auditOpen();
  return (
    <article className="space-y-6">
      <h1 className="font-serif text-3xl tracking-tight">Who does AI recommend?</h1>
      <p>
        Buyers ask AI assistants which product to pick. This free audit asks Claude,
        Anthropic&apos;s AI assistant, with web search on, the questions your buyers might ask. It
        then lists the brands it names and the pages it cites, so you can see whether yours is among
        them. It shows what one assistant says, not every AI assistant.
      </p>
      {open ? (
        <>
          <p>
            Enter your website. We read it and write 10 to 15 questions. You change them, then we
            run them and email you the report. It is one run on one day: AI answers vary, so it is
            not a ranking.
          </p>
          <StartForm start={startAuditAction} />
        </>
      ) : (
        <p role="status" className="rounded-xl border border-rule p-4">
          The audit is not open yet. Check back soon.
        </p>
      )}
      <p className="text-sm text-muted">
        We keep your site address, your email, your questions and the report for 30 days, then
        delete them. You can delete the report sooner on its page. More in our{" "}
        <Link href="/privacy" className="underline">
          privacy notice
        </Link>
        .
      </p>
    </article>
  );
}
