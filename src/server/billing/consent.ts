/**
 * The consent to start the service during the cancellation period (docs/PLAN.md 2.4, 10.2).
 * It matches the 14-day cancellation terms on /terms (checked at launch, 1 Dec 2026, without a
 * solicitor at the founder's request); change both together. 3 Dec 2026: it names the 24-hour full
 * refund first, as the founder asked; a "no refund after 24 hours" wording was refused, because UK
 * consumers keep a 14-day right to cancel that a checkbox cannot remove. 12 Dec 2026: the founder
 * dropped the tick box; the express request is now the press of a start button, with this wording
 * shown right above the buttons, so the request is still explicit and recorded.
 */
export const CONSENT_WORDING =
  "When you press a start button below, you ask us to start your service now. You can get a full refund if you ask within 24 hours of your first payment. After that, if you cancel within 14 days of your first payment, you may be charged for the days you have used.";
