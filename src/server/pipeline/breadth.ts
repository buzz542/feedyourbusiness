/**
 * How niche a product is, judged when its first run finishes (the founder, 27 Nov 2026). It sets the
 * feed minimum only; every first-run source reads the past week whatever the breadth (5 Dec 2026).
 *
 * A strong match is a stored post scoring STRONG_SCORE or more, posted in the last RECENT_DAYS. With
 * WIDE_MIN_STRONG or more the topic is wide and the feed minimum stays at the default 60. With fewer
 * it is niche, and once every first-run source has finished the minimum drops to 50 (only where it
 * is 60, the default: a user who kept 60 through onboarding is moved too, which is what the founder
 * asked; any other value the user chose is kept). The founder set 10 strong posts in 14 days when
 * the first run read a month; with a week read, the same rate is 5 in 7.
 */

export const STRONG_SCORE = 60;
export const RECENT_DAYS = 7;
export const WIDE_MIN_STRONG = 5;

export const WIDE_WINDOW_HOURS = 7 * 24;
export const NICHE_WINDOW_HOURS = 7 * 24;

export const DEFAULT_THRESHOLD = 60;
export const NICHE_THRESHOLD = 50;

/** The paid source waits at most this long for the free sources, then reads the week. */
export const FREE_WAIT_MS = 10 * 60_000;
/** How soon a waiting paid first run looks again. */
export const FREE_RECHECK_MS = 20_000;

export type Breadth = "wide" | "niche";

export const breadthOf = (strongRecent: number): Breadth =>
  strongRecent >= WIDE_MIN_STRONG ? "wide" : "niche";

export const firstRunWindowHours = (breadth: Breadth): number =>
  breadth === "wide" ? WIDE_WINDOW_HOURS : NICHE_WINDOW_HOURS;
