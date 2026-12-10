import Link from "next/link";
import { AuditHeader, ClosedNote } from "./[token]/audit-states";
import { StartForm } from "./start-form";

type StartResult = { ok: true; token: string } | { ok: false; error: string };
type RunResult = { ok: true } | { ok: false; error: string };

/**
 * The free audit's front page as a plain view (docs/DESIGN-V2.md 4.1 and 7): one heading, one short
 * lead, one form. How it works and what we keep sit below it, quieter. While the audit is closed
 * there is no form and nothing links to one. Every sentence has a claims row.
 */
export function AuditStart({
  open,
  min,
  max,
  start,
  runDraft,
  emailRequired,
}: {
  open: boolean;
  /** The question limits, from the audit rules (passed in, so this view has no server import). */
  min: number;
  max: number;
  start: (form: { url: string; email?: string }) => Promise<StartResult>;
  runDraft: (token: string) => Promise<RunResult>;
  /** True until production has the migration that makes the email optional. */
  emailRequired: boolean;
}) {
  return (
    <article className="flex flex-col gap-10">
      <div className="flex flex-col gap-8">
        <AuditHeader eyebrow="Free AI audit" title="Who does AI recommend?">
          <p className="max-w-[36rem] text-lg leading-relaxed text-muted">
            Buyers ask AI assistants which product to pick. This free audit asks Claude,
            Anthropic&apos;s AI assistant, with web search on, the questions your buyers might ask.
          </p>
        </AuditHeader>
        {open ? (
          <StartForm start={start} runDraft={runDraft} emailRequired={emailRequired} />
        ) : (
          <ClosedNote />
        )}
      </div>

      <section aria-labelledby="audit-how" className="flex flex-col gap-4">
        <h2 id="audit-how" className="text-2xl tracking-tight">
          How it works
        </h2>
        <ol className="grid gap-3 [counter-reset:step] sm:grid-cols-3">
          {[
            `We read your site and write ${min} to ${max} questions a buyer might ask.`,
            "Claude answers them with web search on, and we note which brands it names.",
            "You get your score, every question and one fix in full. No account needed.",
          ].map((step) => (
            <li
              key={step}
              className="flex flex-col gap-3 rounded-2xl border border-rule p-5 leading-relaxed [counter-increment:step] before:inline-flex before:size-7 before:items-center before:justify-center before:rounded-full before:bg-selected before:text-sm before:font-semibold before:content-[counter(step)]"
            >
              {step}
            </li>
          ))}
        </ol>
        <p className="text-sm leading-relaxed text-muted">
          It shows what one assistant says, not every AI assistant. It is one run on one day: AI
          answers vary, so it is not a ranking.
        </p>
      </section>

      <p className="border-t border-rule pt-6 text-sm leading-relaxed text-muted">
        {emailRequired
          ? "We keep your site address, your email, your questions and the report for 30 days, then delete them."
          : "We keep your site address, your questions and the report for 30 days, then delete them. Your email too, only if you ask us to send you the report."}{" "}
        You can delete the report sooner on its page. More in our{" "}
        <Link href="/privacy" className="underline underline-offset-4">
          privacy notice
        </Link>
        .
      </p>
    </article>
  );
}
