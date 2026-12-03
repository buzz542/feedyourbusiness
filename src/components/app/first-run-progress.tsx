import { CheckIcon } from "@/components/ui/icons";
import { SOURCE_LABELS } from "@/server/reply/tips";
import type { SourceProgress } from "@/server/pipeline/first-run";
import { FirstRunMeter } from "./first-run-meter";
import { FirstRunRefresh } from "./first-run-refresh";

const STATUS: Record<SourceProgress["status"], string> = {
  queued: "Waiting to start",
  running: "Collecting",
  waiting: "Collecting",
  done: "Done",
  failed: "Could not finish; we will try again tomorrow",
};

/**
 * The first run, by source (docs/PLAN.md 4.3 step 6, 4.9). The page refreshes itself while it runs
 * (first-run-refresh.tsx), so posts show as they are stored. Each line
 * says its state in words; the mark beside it only repeats it.
 */
export function FirstRunProgress({
  progress,
  startedAt = null,
  now = new Date(),
}: {
  progress: readonly SourceProgress[];
  startedAt?: string | null;
  now?: Date;
}) {
  return (
    <section
      aria-live="polite"
      className="rounded-xl border border-control bg-surface p-4 text-sm sm:p-5"
    >
      <h2 className="font-serif text-lg tracking-tight">Your first collection is running</h2>
      {/* The wait, said up front (the founder, 3 Dec 2026): Bright Data takes 3 to 9 minutes, and
          the run is checked every 2 (vercel.json tick). */}
      <p className="mt-1 font-medium">Full results take about 5 to 15 minutes.</p>
      <p className="mt-1 text-muted">
        We show every conversation together when it is ready. This page updates itself, and we will
        email you too, so you can close it.
      </p>
      <FirstRunMeter
        startedAt={startedAt}
        serverNow={now.toISOString()}
        done={progress.filter((p) => p.status === "done" || p.status === "failed").length}
        total={progress.length}
      />
      <FirstRunRefresh />
      <ul className="mt-3 flex flex-col gap-1.5">
        {progress.map((p) => (
          <li key={p.source} className="flex items-center gap-2">
            {p.status === "done" ? (
              <CheckIcon size={14} />
            ) : (
              <span
                aria-hidden="true"
                className={`mx-[3px] size-2 shrink-0 rounded-full border border-ink ${p.status === "running" || p.status === "waiting" ? "bg-ink motion-safe:animate-pulse" : ""}`}
              />
            )}
            <span>
              {SOURCE_LABELS[p.source] ?? p.source}: {STATUS[p.status]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
