"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CURRENCIES } from "@/server/proof/money";

/**
 * The Results tab's controls (the founder's brief, 6 Dec 2026). The server actions come in as props
 * and decide everything; these only gather what the user types. No free text about a customer is
 * ever asked for: a customer is a mark, with revenue if the user wants to add it.
 */

type Result = { ok: true } | { ok: false; error: string };
export type CreateLink = (input: {
  destination: string;
  platform: string | null;
  label: string;
}) => Promise<Result>;
export type DeleteLink = (id: string) => Promise<Result>;
export type MarkCustomer = (input: {
  productPostId: string | null;
  linkId: string | null;
  amount: string | null;
  currency: string | null;
}) => Promise<{ ok: true; id: string } | { ok: false; error: string }>;
export type UnmarkCustomer = (id: string) => Promise<Result>;

const PROBLEMS: Record<string, string> = {
  destination: "That address must be a page on your own site.",
  label: "Keep the name short.",
  limit: "You have reached the limit of tracked links. Delete one first.",
  amount: "Enter an amount like 49 or 49.50, and pick a currency.",
  invalid: "Check what you entered and try again.",
  unavailable: "Could not save that. Try again in a minute.",
};
const problem = (error: string) => PROBLEMS[error] ?? PROBLEMS.unavailable!;

const PLATFORMS: readonly [string, string][] = [
  ["", "Anywhere"],
  ["reddit", "Reddit"],
  ["x", "X"],
  ["bluesky", "Bluesky"],
  ["hackernews", "Hacker News"],
  ["other", "Somewhere else"],
];

const FIELD = "min-h-11 sm:min-h-9 rounded-xl border border-control bg-surface px-2 text-ink";

export function NewLinkForm({ create }: { create: CreateLink }) {
  const router = useRouter();
  const [destination, setDestination] = useState("");
  const [platform, setPlatform] = useState("");
  const [label, setLabel] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ids = [useId(), useId(), useId()];

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    start(async () => {
      setNotice(null);
      const result = await create({ destination, platform: platform || null, label }).catch(
        (): Result => ({ ok: false, error: "unavailable" }),
      );
      if (result.ok) {
        setDestination("");
        setLabel("");
        router.refresh();
      } else setNotice(problem(result.error));
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-60 flex-1 flex-col gap-1">
          <label htmlFor={ids[0]} className="text-muted">
            A page on your site
          </label>
          <input
            id={ids[0]}
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            required
            maxLength={600}
            placeholder="yourproduct.com/pricing"
            className={FIELD}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids[1]} className="text-muted">
            Where you will share it
          </label>
          <select
            id={ids[1]}
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className={FIELD}
          >
            {PLATFORMS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids[2]} className="text-muted">
            Name (optional)
          </label>
          <input
            id={ids[2]}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={60}
            className={FIELD}
          />
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Making..." : "Make tracked link"}
        </Button>
      </div>
      {notice ? (
        <p role="status" className="text-muted">
          {notice}
        </p>
      ) : null}
    </form>
  );
}

export function CopyLink({ href }: { href: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(href);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copied" : "Copy link"}
    </Button>
  );
}

export function DeleteLinkButton({ id, remove }: { id: string; remove: DeleteLink }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="quiet"
      disabled={pending}
      onClick={() =>
        start(async () => {
          if (!window.confirm("Delete this link? Its clicks are deleted with it.")) return;
          const result = await remove(id).catch((): Result => ({ ok: false, error: "x" }));
          if (result.ok) router.refresh();
        })
      }
    >
      Delete
    </Button>
  );
}

/** Revenue is optional: leave the amount empty to mark a customer with no figure. */
export function CustomerForm({
  productPostId = null,
  linkId = null,
  mark,
  onDone,
  submitLabel = "Save",
}: {
  productPostId?: string | null;
  linkId?: string | null;
  mark: MarkCustomer;
  onDone: (mark: { id: string; amount: string; currency: string }) => void;
  submitLabel?: string;
}) {
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<string>(CURRENCIES[0]);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ids = [useId(), useId()];

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    start(async () => {
      setNotice(null);
      const result = await mark({
        productPostId,
        linkId,
        amount: amount.trim() ? amount : null,
        currency: amount.trim() ? currency : null,
      }).catch((): { ok: false; error: string } => ({ ok: false, error: "unavailable" }));
      if (result.ok) onDone({ id: result.id, amount: amount.trim(), currency });
      else setNotice(problem(result.error));
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3 text-sm">
      <div className="flex flex-col gap-1">
        <label htmlFor={ids[0]} className="text-muted">
          Revenue (optional)
        </label>
        <input
          id={ids[0]}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          maxLength={30}
          placeholder="49.00"
          className={`${FIELD} w-28`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids[1]} className="text-muted">
          Currency
        </label>
        <select
          id={ids[1]}
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          className={FIELD}
        >
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving..." : submitLabel}
      </Button>
      {notice ? (
        <p role="status" className="basis-full text-muted">
          {notice}
        </p>
      ) : null}
    </form>
  );
}

/** "Add a customer" under a tracked link: marks one customer that came from that link. */
export function AddLinkCustomer({ linkId, mark }: { linkId: string; mark: MarkCustomer }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        This became a customer
      </Button>
    );
  return (
    <CustomerForm
      linkId={linkId}
      mark={mark}
      submitLabel="Add customer"
      onDone={() => {
        setOpen(false);
        router.refresh();
      }}
    />
  );
}

export function DeleteCustomerButton({ id, remove }: { id: string; remove: UnmarkCustomer }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="quiet"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await remove(id).catch((): Result => ({ ok: false, error: "x" }));
          if (result.ok) router.refresh();
        })
      }
    >
      Remove
    </Button>
  );
}
