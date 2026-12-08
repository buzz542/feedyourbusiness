import Link from "next/link";
import { CheckIcon } from "@/components/ui/icons";
import {
  ADVERTISED_PRICE,
  FULL_REFUND_HOURS,
  REMINDER_CRON_PERIOD_HOURS,
  REMINDER_HOURS_BEFORE_CHARGE,
  REMINDER_SCHEDULER_SLACK_HOURS,
  TRIAL_DAYS,
} from "@/server/billing/constants";
import { PRICE } from "../../_components/price";
import { PAYWALL_NOTE_SIGNATURE, signupFromReport } from "./paywall";

/**
 * The paywall under the free report is the trial offer (docs/DESIGN-V2.md 4.3), on one screen and
 * in this order: a short note (signed, with the founder's story, only once PAYWALL_NOTE_SIGNATURE
 * is set; the report headline above already carries the result, so the card does not repeat it), the trial as three steps (today, the reminder, the first charge),
 * the full price with tax, the card requirement, the refund, two-click cancel and one button.
 *
 * Every day, hour and amount comes from the billing constants, so the card follows billing: with
 * no trial (TRIAL_DAYS 0) there is no timeline, no reminder and no card line, and the price is the
 * plan starting today. No countdown, scarcity, pre-ticked box or blurred teaser: the result above
 * is the whole free part, and nothing locked is shown.
 */
export function PaywallCard({
  token,
  trialDays = TRIAL_DAYS,
  reminderHours = REMINDER_HOURS_BEFORE_CHARGE,
  cronPeriodHours = REMINDER_CRON_PERIOD_HOURS,
  schedulerSlackHours = REMINDER_SCHEDULER_SLACK_HOURS,
  signature = PAYWALL_NOTE_SIGNATURE,
}: {
  /** The report's token, so sign-up can carry the audit into the new account (PAID-FIX F1). */
  token?: string;
  trialDays?: number;
  reminderHours?: number;
  cronPeriodHours?: number;
  schedulerSlackHours?: number;
  signature?: string | null;
} = {}) {
  const price = PRICE;
  const every = ADVERTISED_PRICE.interval;
  const trial = trialDays > 0;
  // A reminder "at least N hours before" the charge is promised only when the reminder cron can
  // send it in time: its first run after the trial starts may come one cron period plus the
  // scheduler's slack later (src/server/billing/trial-reminders.ts). Never promise one it cannot.
  const reminderFits = trialDays * 24 >= reminderHours + cronPeriodHours + schedulerSlackHours;
  const steps: [string, string][] = [
    ["Today, when you start the trial", "Full access, and nothing is charged today."],
    ...(reminderFits
      ? [
          [
            "Reminder",
            `We email you at least ${reminderHours} hours before your first charge.`,
          ] as [string, string],
        ]
      : []),
    [
      `In ${trialDays} ${trialDays === 1 ? "day" : "days"}`,
      `Your card is charged ${price}, unless you cancel before then. After that, ${price} every ${every} until you cancel.`,
    ],
  ];

  return (
    <section
      aria-labelledby="paywall-heading"
      data-audit-signup=""
      className="overflow-hidden rounded-3xl border border-control bg-surface"
    >
      <div className="flex flex-col gap-6 p-5 sm:p-10">
        <div
          data-paywall-note=""
          className="flex flex-col gap-3 border-l-2 border-ink pl-4 sm:pl-5"
        >
          <h2 id="paywall-heading" className="text-3xl tracking-tight">
            Find the people asking for this
          </h2>
          {signature ? (
            <>
              <p className="leading-relaxed">
                Every time I started a business of my own, finding the first customers was the
                hardest part.
              </p>
              <p className="leading-relaxed">
                I built FeedYourBusiness to find the people whose problem you are trying to fix, so
                you can talk to them and hear what they really think.
              </p>
            </>
          ) : null}
          <p className="leading-relaxed text-muted">
            This audit shows which brands one AI assistant names. FeedYourBusiness finds the public
            posts where people ask for a product like yours, and suggests a reply that you edit and
            post yourself.
          </p>
          {signature ? (
            <p data-paywall-signature="" className="font-medium">
              {signature}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-6 border-t border-rule bg-panel p-5 sm:p-10">
        {trial ? (
          <div className="flex flex-col gap-4">
            <h3 id="trial-heading" className="text-lg font-semibold">
              How the trial works
            </h3>
            <ol data-trial-timeline="" aria-labelledby="trial-heading" className="flex flex-col">
              {steps.map(([when, what], i) => (
                <li
                  key={when}
                  data-now={i === 0 ? "" : undefined}
                  className="group relative flex gap-4 pb-5 last:pb-0"
                >
                  {i < steps.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute top-4 bottom-0 left-[7px] w-0.5 bg-rule"
                    />
                  ) : null}
                  <span
                    aria-hidden="true"
                    className="relative mt-1 size-4 shrink-0 rounded-full border-2 border-ink bg-surface group-data-now:bg-ink"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold">{when}</span>{" "}
                    <span className="leading-relaxed text-muted">{what}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        <div className="flex flex-col gap-1">
          <p className="text-lg font-semibold">
            {trial
              ? `Free for ${trialDays} ${trialDays === 1 ? "day" : "days"}, then ${price} a ${every}, tax included where it applies.`
              : `${price} a ${every}, tax included where it applies.`}
          </p>
          <p className="text-sm text-muted">Prices in US dollars.</p>
          {trial ? (
            <p className="text-sm text-muted">A card is required to start the trial.</p>
          ) : null}
        </div>
        <ul className="flex flex-col gap-2.5">
          <li className="flex gap-2.5">
            <CheckIcon size={16} className="mt-1" />
            <span>
              If you ask within {FULL_REFUND_HOURS} hours of your first {price} payment, we refund
              that payment in full.{" "}
              <Link
                href="/terms#cooling-off"
                className="inline-flex min-h-6 items-center underline underline-offset-4"
              >
                How to ask
              </Link>
            </span>
          </li>
          <li className="flex gap-2.5">
            <CheckIcon size={16} className="mt-1" />
            <span>Cancel online in Settings in two clicks.</span>
          </li>
        </ul>
        <Link
          href={signupFromReport(token)}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent-fill px-6 text-base font-medium text-accent-ink hover:opacity-90 sm:w-fit"
        >
          Create an account
        </Link>
      </div>
    </section>
  );
}
