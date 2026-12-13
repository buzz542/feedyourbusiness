"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * "Copy prompt": puts a ready-made prompt for a fix on the clipboard, for the user to paste into
 * their own AI assistant. Nothing is sent anywhere (the founder, 13 Dec 2026).
 */
export function CopyPromptButton({ prompt }: { prompt: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        variant="secondary"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(prompt);
            setState("copied");
            setTimeout(() => setState("idle"), 2000);
          } catch {
            setState("failed");
          }
        }}
      >
        {state === "copied" ? "Copied" : "Copy prompt"}
      </Button>
      <span role="status" aria-live="polite" className="text-sm text-muted">
        {state === "copied" ? "Paste it into your AI assistant." : ""}
        {state === "failed" ? "Copy failed. Try again." : ""}
      </span>
    </span>
  );
}
