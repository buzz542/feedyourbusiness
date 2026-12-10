"use client";

import { AuditStart } from "@/app/(marketing)/ai-audit/audit-start";
import { AuditFooter, AuditQuestions } from "@/app/(marketing)/ai-audit/[token]/audit-views";
import { EXAMPLE_QUESTIONS } from "./fakes";

/**
 * The audit's forms with invented data and local stand-in actions (docs/DESIGN-V2.md 7, P5).
 * Nothing is stored and nothing leaves the page. The stand-in run never answers, so the running
 * state stays on screen for screenshots, or (refused) refuses after a moment so the error state can
 * be seen; the start and delete stand-ins refuse.
 */
const TOKEN = "0".repeat(64);
const never = () => new Promise<never>(() => {});

export function StartPreview({ open, min, max }: { open: boolean; min: number; max: number }) {
  return (
    <AuditStart
      open={open}
      min={min}
      max={max}
      start={async () => ({ ok: false, error: "unavailable" })}
      runDraft={async () => ({ ok: false, error: "unavailable" })}
      emailRequired={false}
    />
  );
}

const refuse = () =>
  new Promise<{ ok: false; error: string }>((done) =>
    setTimeout(() => done({ ok: false, error: "unavailable" }), 300),
  );

export function QuestionsPreview({
  min,
  max,
  refused = false,
}: {
  min: number;
  max: number;
  refused?: boolean;
}) {
  return (
    <AuditQuestions
      token={TOKEN}
      domain="ledgerly.example"
      brand="Ledgerly"
      questions={EXAMPLE_QUESTIONS}
      min={min}
      max={max}
      run={refused ? refuse : never}
      footer={<FooterPreview />}
    />
  );
}

export function FooterPreview() {
  return <AuditFooter target={TOKEN} remove={async () => ({ ok: false })} />;
}
