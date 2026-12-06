import type { RenderedEmail } from "./trial-reminder";

/**
 * The finished audit's email: one link to the report and the counts, nothing else. No answer text,
 * no cited page text, no marketing and no tracking. A one-off service email: it is sent once, to the
 * address the visitor typed, and starts no list. US English, no em dashes.
 */

export interface AuditReportEmail {
  brand: string;
  reportUrl: string;
  /** "2 December 2026", from the report. */
  runDateText: string;
  named: number;
  answered: number;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderAuditReport(input: AuditReportEmail): RenderedEmail {
  const subject = `Your AI recommendation audit for ${input.brand}`;
  const summary = `Across ${input.answered} answers from Claude with web search, ${input.brand} was named in ${input.named}.`;
  const vary = `AI answers vary from run to run and by location. This is one run on ${input.runDateText}, not a ranking.`;
  const keep =
    "The report stays at this link for 30 days, then we delete it. You can delete it sooner on the report page. If you did not ask for this audit, ignore this email and we will delete it. We send nothing else.";
  const text = [summary, vary, "", `Open the report: ${input.reportUrl}`, "", keep].join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;line-height:1.5;max-width:36rem"><p>${escapeHtml(summary)}</p><p>${escapeHtml(vary)}</p><p><a href="${escapeHtml(input.reportUrl)}">Open the report</a></p><p style="font-size:12px;color:#555">${escapeHtml(keep)}</p></div>`;
  return { subject, text, html };
}
