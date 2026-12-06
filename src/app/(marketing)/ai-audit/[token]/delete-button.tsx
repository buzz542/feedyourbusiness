"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Deletes the audit now, for whoever holds the link. */
export function DeleteButton({
  token,
  remove,
}: {
  token: string;
  remove: (token: string) => Promise<{ ok: boolean }>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    if (!window.confirm("Delete this audit and its report now?")) return;
    setBusy(true);
    const result = await remove(token).catch(() => ({ ok: false }));
    if (result.ok) router.refresh();
    else {
      setBusy(false);
      setError("Could not delete it just now. Try again in a minute.");
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className="rounded-full border border-control px-3 py-1 text-sm hover:bg-wash disabled:opacity-50"
      >
        Delete this audit
      </button>
      <p role="status" aria-live="polite" className="mt-1 text-sm text-muted">
        {error}
      </p>
    </div>
  );
}
