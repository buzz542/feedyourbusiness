"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { formatMinor, parseAmount } from "@/server/proof/money";
import { CustomerForm, type MarkCustomer, type UnmarkCustomer } from "./results-controls";

/**
 * "This became a customer" on a Reply card (the founder's brief, 6 Dec 2026). The user marks it
 * themselves, with revenue if they like. Nothing about the customer is asked for or stored.
 */

export interface CardCustomerMark {
  id: string;
  revenueMinor: number | null;
  currency: string | null;
}

export function CustomerMark({
  productPostId,
  existing = null,
  mark,
  unmark,
}: {
  productPostId: string;
  existing?: CardCustomerMark | null;
  mark?: MarkCustomer;
  unmark?: UnmarkCustomer;
}) {
  const [saved, setSaved] = useState<CardCustomerMark | null>(existing);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  if (!mark) return null;

  if (saved)
    return (
      <div data-card-customer="marked" className="flex flex-wrap items-center gap-2 text-sm">
        <p className="font-medium text-ink">
          Marked as a customer
          {saved.revenueMinor !== null && saved.currency
            ? `: ${formatMinor(saved.revenueMinor, saved.currency)}`
            : ""}
        </p>
        {unmark ? (
          <Button
            variant="quiet"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await unmark(saved.id).catch(() => ({ ok: false }));
                if (result.ok) {
                  setSaved(null);
                  setOpen(false);
                }
              })
            }
          >
            Undo
          </Button>
        ) : null}
      </div>
    );

  if (!open)
    return (
      <div data-card-customer="none">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          This became a customer
        </Button>
      </div>
    );

  return (
    <div data-card-customer="form" className="flex flex-col gap-2">
      <CustomerForm
        productPostId={productPostId}
        mark={mark}
        submitLabel="Mark as a customer"
        onDone={({ id, amount, currency }) => {
          const minor = amount ? parseAmount(amount) : null;
          setSaved({ id, revenueMinor: minor, currency: minor === null ? null : currency });
          setOpen(false);
        }}
      />
    </div>
  );
}
