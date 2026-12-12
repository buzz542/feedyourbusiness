"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";

const ERRORS: Record<string, string> = {
  consent_required: "Check the box to continue.",
  subscription_exists: "You already have a subscription. See Settings.",
  private_beta: "FeedYourBusiness is in private beta.",
};

type Plan = "trial" | "now";

export interface PlanOption {
  title: string;
  /** What is charged today, in large type. */
  price: string;
  /** The terms for this way in. */
  body: ReactNode;
  /** The button inside the card. */
  action: string;
  badge?: string;
}

/**
 * The consent box and the two ways in (docs/PLAN.md 10.1, 10.2; the founder, 2 and 3 Dec 2026):
 * each option is a card with its own button, the chosen card has the strong outline, and the free
 * trial is chosen to begin with. One consent box covers both.
 */
export function CheckoutForm({
  consentWording,
  startCheckout,
  options,
}: {
  consentWording: string;
  startCheckout: (consent: boolean, plan: Plan) => Promise<{ url?: string; error?: string }>;
  /** The ways in this tier offers: both, or only "now" for a tier with no trial (Starter). */
  options: Partial<Record<Plan, PlanOption>>;
}) {
  const plans = (["trial", "now"] as const).filter((p) => options[p]);
  const [consent, setConsent] = useState(false);
  const [chosen, setChosen] = useState<Plan>(plans[0] ?? "now");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(plan: Plan) {
    setChosen(plan);
    setBusy(true);
    setError(null);
    try {
      const result = await startCheckout(consent, plan);
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      setError(
        ERRORS[result.error ?? ""] ?? "Checkout is not available right now. Try again soon.",
      );
    } catch {
      setError("Checkout is not available right now. Try again soon.");
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="consent"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-1"
        />
        <span>{consentWording}</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {plans.map((plan) => {
          const option = options[plan]!;
          const selected = chosen === plan;
          return (
            <section
              key={plan}
              data-option={plan}
              data-selected={selected ? "true" : "false"}
              aria-labelledby={`option-${plan}`}
              onClick={() => setChosen(plan)}
              className={cx(
                "flex cursor-pointer flex-col gap-2 rounded-xl border-2 p-4 transition-colors",
                selected ? "border-ink" : "border-rule",
              )}
            >
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="plan"
                  value={plan}
                  checked={selected}
                  onChange={() => setChosen(plan)}
                  className="size-4"
                />
                <span id={`option-${plan}`} className="text-lg font-semibold">
                  {option.title}
                </span>
                {option.badge ? (
                  <span className="ml-auto rounded-full bg-ink px-2.5 py-0.5 text-xs font-medium text-paper">
                    {option.badge}
                  </span>
                ) : null}
              </label>
              <p className="text-3xl font-semibold tracking-tight">{option.price}</p>
              <div className="text-sm">{option.body}</div>
              <Button
                variant={selected ? "primary" : "secondary"}
                disabled={!consent || busy}
                onClick={(event) => {
                  event.stopPropagation();
                  void start(plan);
                }}
                className="mt-auto self-start"
              >
                {option.action}
              </Button>
            </section>
          );
        })}
      </div>
      <p role="status" aria-live="polite" className="text-sm text-muted">
        {error ?? (consent ? "" : "Tick the box above, then choose how to start.")}
      </p>
    </div>
  );
}
