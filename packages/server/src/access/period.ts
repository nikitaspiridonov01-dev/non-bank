// Which days to read: "today", "month", "2026-11", "2026-11-03..2026-11-17".

/** From one day to another, both in it: "2026-12-01". */
export interface Period {
  from: string;
  to: string;
  /** How it was asked for: by one of the names, or by dates. */
  said: Named | "day" | "of-month" | "of-year" | "range";
}

/** The names of periods, as they are written in an address. What is still ahead in one of them isn't told (pages.ts). */
export const NAMED = ["today", "yesterday", "week", "last-week", "month", "last-month", "year", "last-year", "all"] as const;
export type Named = (typeof NAMED)[number];

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** So many days after a day, or before it. */
export const plusDays = (day: string, days: number): string => iso(Date.parse(day) + days * DAY);
/** So many months after a month, "2026-12", or before it. */
export function plusMonths(month: string, months: number): string {
  const [year = 0, of = 1] = month.split("-").map(Number);
  return iso(Date.UTC(year, of - 1 + months, 1)).slice(0, 7);
}
const lastOf = (month: string) => plusDays(`${plusMonths(month, 1)}-01`, -1);

/**
 * The period a text asks for, or null when it asks for none. `today` is the
 * day where the user is. Weeks begin on Monday.
 */
export function periodOf(text: string, today: string): Period | null {
  const asked = text.trim().toLowerCase().replace(/[_\s]+/g, "-").replace(/^this-/, "");
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const monday = plusDays(today, -((new Date(today).getUTCDay() + 6) % 7));
  const named: Record<Named, readonly [from: string, to: string]> = {
    today: [today, today],
    yesterday: [plusDays(today, -1), plusDays(today, -1)],
    week: [monday, plusDays(monday, 6)],
    "last-week": [plusDays(monday, -7), plusDays(monday, -1)],
    month: [`${month}-01`, lastOf(month)],
    "last-month": [`${plusMonths(month, -1)}-01`, plusDays(`${month}-01`, -1)],
    year: [`${year}-01-01`, `${year}-12-31`],
    "last-year": [`${year - 1}-01-01`, `${year - 1}-12-31`],
    all: ["0001-01-01", today],
  };
  if (Object.hasOwn(named, asked)) {
    const [from, to] = named[asked as Named];
    return { from, to, said: asked as Named };
  }
  const ends = asked.split("..");
  if (ends.length === 1) return dated(asked);
  const [one, other] = ends.map(dated);
  if (ends.length > 2 || !one || !other) return null;
  const [first, last] = one.from <= other.from ? [one, other] : [other, one];
  return { from: first.from, to: last.to > first.to ? last.to : first.to, said: "range" };
}

/** A day, a month or a year by its number. */
function dated(text: string): Period | null {
  if (/^\d{4}$/.test(text) && text !== "0000") return { from: `${text}-01-01`, to: `${text}-12-31`, said: "of-year" };
  if (/^\d{4}-(?:0[1-9]|1[0-2])$/.test(text)) return { from: `${text}-01`, to: lastOf(text), said: "of-month" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const at = Date.parse(text);
  // There is no 31 November.
  return Number.isNaN(at) || iso(at) !== text ? null : { from: text, to: text, said: "day" };
}
