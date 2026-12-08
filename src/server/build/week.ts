import { londonDate } from "@/server/email/schedule";

/**
 * The Build tab's weeks (docs/PLAN.md 6.5, 6.6): a week is named by its Monday, a London date
 * (YYYY-MM-DD), and runs from London midnight on that Monday to London midnight the next Monday.
 */

const DAY_MS = 24 * 3_600_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const utcDay = (date: string) => new Date(`${date}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (date: string, days: number) =>
  iso(new Date(utcDay(date).getTime() + days * DAY_MS));

/** True for a real calendar date that is a Monday. */
export function isMonday(date: string): boolean {
  if (!DATE.test(date)) return false;
  const d = utcDay(date);
  return !Number.isNaN(d.getTime()) && iso(d) === date && d.getUTCDay() === 1;
}

/** The Monday of the week a date falls in. */
export function mondayOf(date: string): string {
  const dow = utcDay(date).getUTCDay(); // 0 Sunday .. 6 Saturday
  return addDays(date, -((dow + 6) % 7));
}

export const previousWeek = (week: string) => addDays(week, -7);

/**
 * The week a synthesis run at `now` covers. The weekly cron runs on Sunday night and covers the week
 * then ending; on any other day (the daily cron's Monday catch-up) it is the week before the
 * current one, the last complete week.
 */
export function buildWeekFor(now: Date): string {
  const today = londonDate(now);
  const monday = mondayOf(today);
  return utcDay(today).getUTCDay() === 0 ? monday : previousWeek(monday);
}

/** The instant London's clock reads 00:00 on a date (00:00 or 23:00 UTC). */
function londonMidnight(date: string): Date {
  for (const offset of [0, 1]) {
    const at = new Date(utcDay(date).getTime() - offset * 3_600_000);
    if (londonDate(at) === date && londonDate(new Date(at.getTime() - 1)) !== date) return at;
  }
  throw new RangeError("No London midnight on that date");
}

/** [from, to): the week's posts were stored at or after `from` and before `to`. */
export function weekBounds(week: string): { from: Date; to: Date } {
  return { from: londonMidnight(week), to: londonMidnight(addDays(week, 7)) };
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "Week of December 7, 2026". */
export function weekLabel(week: string): string {
  const d = utcDay(week);
  return `Week of ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}
