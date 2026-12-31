// Stretches of time to look at what was shared in: all of it, a year, a month, or the days from one to another.

/** A stretch of time: `from` is its first second and `to` the first one after it, in unix seconds, by the clock of this phone. */
export interface Period {
  /** What it is told apart by: "all", "2026", "2026-12", or its two days, "2026-07-03..2026-07-17". */
  id: string;
  kind: "all" | "year" | "month" | "days";
  from: number;
  to: number;
}

export const ALL_TIME: Period = { id: "all", kind: "all", from: -Infinity, to: Infinity };

const seconds = (date: Date): number => Math.floor(date.getTime() / 1000);
const two = (n: number): string => String(n).padStart(2, "0");

/** The month that moment is in. */
export function monthOf(unix: number): Period {
  const day = new Date(unix * 1000);
  const [year, month] = [day.getFullYear(), day.getMonth()];
  return { id: `${year}-${two(month + 1)}`, kind: "month", from: seconds(new Date(year, month, 1)), to: seconds(new Date(year, month + 1, 1)) };
}

/** The year that moment is in. */
export function yearOf(unix: number): Period {
  const year = new Date(unix * 1000).getFullYear();
  return { id: String(year), kind: "year", from: seconds(new Date(year, 0, 1)), to: seconds(new Date(year + 1, 0, 1)) };
}

/** From the first moment of one day to the last of another, whichever of the two comes first. One day, said twice, is that day. */
export function daysFrom(one: number, other: number): Period {
  const [first, last] = [new Date(Math.min(one, other) * 1000), new Date(Math.max(one, other) * 1000)];
  const name = (day: Date) => `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
  return {
    id: `${name(first)}..${name(last)}`, kind: "days",
    from: seconds(new Date(first.getFullYear(), first.getMonth(), first.getDate())),
    to: seconds(new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)),
  };
}

export const within = (period: Period, date: number): boolean => date >= period.from && date < period.to;

/** As many of the latest months have a place of their own. */
const MONTHS = 2;

/**
 * The stretches worth a tap of their own for things that happened at these
 * moments: the latest months that have something, and every year that has,
 * the newest first. What is still ahead doesn't count. Where all of it was
 * in one month there are none: nothing is told apart by them. And years
 * are among them only where there are several: one year would be all there is.
 */
export function periodsOf(dates: readonly number[], now: number): Period[] {
  const months = new Map<string, Period>();
  // They come in the order they happened in, as a rule: a month is looked up in the calendar once, not for every one of them.
  let last: Period | null = null;
  for (const date of dates) {
    if (date > now) continue;
    if (last && within(last, date)) continue;
    last = monthOf(date);
    months.set(last.id, last);
  }
  if (months.size < 2) return [];
  const newest = [...months.values()].sort((a, b) => b.from - a.from);
  const years = new Map<string, Period>();
  for (const month of newest) {
    const year = month.id.slice(0, 4);
    if (!years.has(year)) years.set(year, yearOf(month.from));
  }
  return [...newest.slice(0, MONTHS), ...(years.size > 1 ? years.values() : [])];
}
