"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ClaimState } from "./actions";

export function ClaimForm({ claim }: { claim: () => Promise<ClaimState> }) {
  const [state, submit, pending] = useActionState<ClaimState>(claim, { kind: "idle" });
  return (
    <form action={submit} className="mt-8 flex max-w-prose flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" aria-disabled={pending}>
          {pending ? "Adding it..." : "Add it to my account"}
        </Button>
        <Link
          href="/app"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          Not now
        </Link>
      </div>
      <p role="status" aria-live="polite" className="min-h-6 text-sm">
        {state.kind === "refused" ? state.message : ""}
      </p>
    </form>
  );
}
