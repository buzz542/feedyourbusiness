"use client";

import { AuditStart } from "@/app/(marketing)/ai-audit/audit-start";
import { AuditFooter, AuditQuestions } from "@/app/(marketing)/ai-audit/[token]/audit-views";
import { EXAMPLE_QUESTIONS } from "./fakes";

/**
 * The audit's forms with invented data and local stand-in actions (docs/DESIGN-V2.md 7, P5).
 * Nothing is stored and nothing leaves the page. The stand-in run never answers, so the running
 * state stays on screen for screenshots; the start and delete stand-ins refuse.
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
    />
  );
}

export function QuestionsPreview({ min, max }: { min: number; max: number }) {
  return (
    <AuditQuestions
      token={TOKEN}
      domain="ledgerly.example"
      brand="Ledgerly"
      questions={EXAMPLE_QUESTIONS}
      min={min}
      max={max}
      run={never}
      footer={<FooterPreview />}
    />
  );
}

export function FooterPreview() {
  return <AuditFooter token={TOKEN} remove={async () => ({ ok: false })} />;
}
