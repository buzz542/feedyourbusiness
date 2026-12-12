import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BillingOffer } from "@/components/app/billing-offer";
import { loadAccount } from "@/server/auth/account";
import { nextStepFor } from "@/server/auth/next-step";
import { requireAppUser } from "@/server/auth/session";
import Link from "next/link";
import { loadPlanPrice } from "@/server/billing/plan-load";
import {
  DEFAULT_TIER,
  dollars,
  isSellable,
  isTierId,
  priceIdsFromEnv,
  TIERS,
  tierById,
} from "@/server/billing/tiers";
import { startCheckout } from "./actions";

export const metadata: Metadata = { title: "Start your trial" };
export const dynamic = "force-dynamic";

/** Start the trial (docs/PLAN.md 10.1): the full terms and the consent box before Checkout. */
export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAppUser("/app/billing");
  const step = nextStepFor(await loadAccount(user.id));
  if (step !== "/app/billing") redirect(step);
  const params = await searchParams;
  // The tier from the pricing page (?tier=starter); only one on sale, else the Founder plan.
  const priceIds = priceIdsFromEnv();
  const onSale = TIERS.filter((t) => isSellable(t, priceIds));
  const asked = isTierId(params.tier) ? tierById(params.tier) : null;
  const tier = asked && isSellable(asked, priceIds) ? asked.id : DEFAULT_TIER;
  const price = await loadPlanPrice(tier);
  const canceled = params.checkout === "canceled";
  return (
    <>
      <h1 className="mb-6 font-serif text-3xl tracking-tight">
        {tierById(tier).trial ? "Start your trial" : "Start your plan"}
      </h1>
      {canceled ? (
        <p className="mb-4 text-sm text-muted">Checkout was canceled. Nothing was charged.</p>
      ) : null}
      {onSale.length > 1 ? (
        <nav aria-label="Plans" className="mb-6 flex flex-wrap gap-2">
          {onSale.map((t) => (
            <Link
              key={t.id}
              href={`/app/billing?tier=${t.id}`}
              aria-current={t.id === tier ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium ${
                t.id === tier ? "border-ink bg-selected" : "border-control"
              }`}
            >
              {t.name}, {dollars(t.unitAmount)} a month
            </Link>
          ))}
        </nav>
      ) : null}
      <BillingOffer
        key={tier}
        price={price}
        tier={tier}
        now={new Date()}
        startCheckout={startCheckout.bind(null, tier)}
      />
    </>
  );
}
