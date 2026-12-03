"use client";

import { useEffect, useState } from "react";

/** About how long a first run takes (Reddit's first runs measured at about 14 minutes, 3 Dec 2026). */
export const EXPECTED_MS = 18 * 60_000;

/**
 * The meter's percentage: time so far against the expected time, with finished sources as a floor,
 * and never 100 while a source is still collecting.
 */
export function meterPercent(elapsedMs: number, done: number, total: number): number {
  const byTime = (Math.max(0, elapsedMs) / EXPECTED_MS) * 100;
  const bySources = total > 0 ? (done / total) * 50 : 0;
  return Math.min(95, Math.round(Math.max(byTime, bySources, 3)));
}

const clock = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

/** A progress bar and a running timer for the first collection (the founder, 3 Dec 2026). */
export function FirstRunMeter({
  startedAt,
  serverNow,
  done,
  total,
}: {
  startedAt: string | null;
  /** The server's time when the page was made, so the first render matches on both sides. */
  serverNow: string;
  done: number;
  total: number;
}) {
  const start = startedAt ? Date.parse(startedAt) : Date.parse(serverNow);
  const [now, setNow] = useState(() => Date.parse(serverNow));
  useEffect(() => {
    const offset = Date.parse(serverNow) - Date.now();
    const timer = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(timer);
  }, [serverNow]);
  const elapsed = now - start;
  const percent = meterPercent(elapsed, done, total);
  return (
    <div className="mt-3 flex flex-col gap-1.5">
      <div
        role="progressbar"
        aria-label="First collection"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2.5 w-full overflow-hidden rounded-full bg-selected"
      >
        <div
          className="h-full rounded-full bg-ink transition-[width] duration-1000"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="flex justify-between text-xs text-muted tabular-nums">
        <span>{clock(elapsed)} so far</span>
        <span>{percent}%</span>
      </p>
    </div>
  );
}
