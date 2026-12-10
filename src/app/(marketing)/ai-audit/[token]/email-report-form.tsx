"use client";

import { useState } from "react";
import { SECONDARY_ACTION } from "./audit-ui";

type Result = "sent" | "already" | "invalid" | "not_found" | "limited" | "unavailable";

const SAID: Record<Result, string> = {
  sent: "Sent. Check your inbox for the link to this report.",
  already: "This report has already been sent to an email address.",
  invalid: "Enter a valid email address.",
  not_found: "We could not find this report. It may have been deleted.",
  limited: "That email has had a lot of reports today. Please try again tomorrow.",
  unavailable: "We could not send it just now. Please try again in a minute.",
};

/**
 * "Email me this report" (optional, the founder's brief, 10 Dec 2026). The report is already on
 * screen; this only saves the address on this audit, once, and sends the link.
 */
export function EmailReportForm({ send }: { send: (email: string) => Promise<Result> }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Result | null>(null);
  if (said === "sent") {
    return (
      <p role="status" className="text-sm">
        {SAID.sent}
      </p>
    );
  }
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        const email = String(new FormData(event.currentTarget).get("email") ?? "");
        setSaid(await send(email).catch((): Result => "unavailable"));
        setBusy(false);
      }}
      className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
    >
      <label className="flex flex-1 flex-col gap-2 text-sm font-medium">
        Email me this report (optional)
        <input
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          className="min-h-12 w-full rounded-xl border border-control bg-surface px-4 text-base font-normal"
        />
      </label>
      <button type="submit" aria-disabled={busy} {...SECONDARY_ACTION}>
        {busy ? "Sending..." : "Send"}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-muted sm:basis-full">
        {said ? SAID[said] : ""}
      </p>
    </form>
  );
}
