"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Deletes the audit now: by its token for an unclaimed audit, or by its id for the signed-in owner
 * of a claimed one (the action checks the session).
 */
export function DeleteButton({
  target,
  remove,
}: {
  target: string;
  remove: (target: string) => Promise<{ ok: boolean }>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    if (!window.confirm("Delete this audit and its report now?")) return;
    setBusy(true);
    const result = await remove(target).catch(() => ({ ok: false }));
    if (result.ok) router.refresh();
    else {
      setBusy(false);
      setError("Could not delete it just now. Try again in a minute.");
    }
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className="inline-flex min-h-11 items-center justify-center rounded-full border border-control bg-surface px-5 text-sm font-medium transition-colors duration-150 hover:border-ink disabled:opacity-50"
      >
        Delete this audit
      </button>
      <p role="status" aria-live="polite" className="text-sm text-muted">
        {error}
      </p>
    </div>
  );
}
