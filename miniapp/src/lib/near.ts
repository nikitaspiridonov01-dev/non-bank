// A long list within a page that scrolls, and what of it is near what is seen.

/**
 * How tall the things a long list is made of are, in pixels: a row, the
 * name of a group over its rows, and the room between two groups. Where
 * each of them stands is worked out from these, so the styles hold them to
 * it (`.long` in ui/kit.css).
 */
export const ROW = 64;
export const HEAD = 36;
export const BETWEEN = 4;

/** Rows of one group to draw: from `from`, up to `to`. */
export interface Part { group: number; from: number; to: number }

export interface Near {
  parts: Part[];
  /** The room taken by the groups that aren't drawn, in pixels: over the first of the parts, and under the last. */
  before: number;
  after: number;
}

/**
 * What of a list has to be drawn for everything between `from` and `to`
 * to be there: both in pixels from its top. `counts` says how many rows
 * each of its groups has, `named` whether there is a name over them.
 */
export function near(counts: readonly number[], named: boolean, from: number, to: number): Near {
  const parts: Part[] = [];
  let [top, before, end] = [0, 0, 0];
  counts.forEach((count, group) => {
    const rows = top + (named ? HEAD : 0);
    const bottom = rows + count * ROW;
    if (bottom > from && top < to) {
      if (parts.length === 0) before = top;
      const within = (row: number) => Math.min(count, Math.max(0, row));
      parts.push({ group, from: within(Math.floor((from - rows) / ROW)), to: within(Math.ceil((to - rows) / ROW)) });
      end = bottom;
    }
    top = bottom + BETWEEN;
  });
  const whole = Math.max(0, top - BETWEEN);
  return parts.length === 0 ? { parts, before: whole, after: 0 } : { parts, before, after: whole - end };
}

export interface Day<T> { id: string; date: number; items: T[] }

/** Things that happened, newest first, under the days they happened on. */
export function byDay<T>(items: readonly T[], dateOf: (item: T) => number): Day<T>[] {
  const days: Day<T>[] = [];
  let [from, until] = [0, 0];
  for (const item of items) {
    const date = dateOf(item);
    // A day is looked up in the calendar once, not for everything that happened on it.
    if (days.length === 0 || date < from || date >= until) {
      const day = new Date(date * 1000);
      from = day.setHours(0, 0, 0, 0) / 1000;
      until = day.setDate(day.getDate() + 1) / 1000;
      days.push({ id: String(from), date, items: [] });
    }
    days.at(-1)!.items.push(item);
  }
  return days;
}
