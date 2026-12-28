// The date a model has read off a receipt. It is asked for "2026-12-24 19:42",
// and told what day it is, since many receipts print two digits of the year or
// none at all. What it says is still looked at before anyone relies on it: a
// day that hasn't come yet is misread, and so is, as good as always, one long
// past whose numbers in another order make a day of this week.

import { isBought } from "../bought.ts";

const DAY = 86_400_000;
/** In days. A receipt older than this is a misread year sooner than one that somebody kept. */
const OLDEST = 10 * 366;
/** What was bought longer ago than this is held against the other orders of its numbers, */
const LONG_AGO = 31;
/** and another order is right when the day it makes is this near. */
const NEAR = 7;
/** A day that can't be at all gives way to any order that makes one of the last year. */
const YEAR = 366;

const two = (n: number | string) => String(n).padStart(2, "0");
/** Midnight of a day, counted the same in every time zone; NaN for a day there isn't. */
const dayOf = (year: number, month: number, day: number) =>
  (isBought(`${year}-${two(month)}-${two(day)}`) ? Date.UTC(year, month - 1, day) : Number.NaN);

/**
 * When it was bought (bought.ts); null where the receipt doesn't say, or what
 * was read can't be right. `today` is the day it is for whoever took the
 * photo, "2026-12-28".
 */
export function boughtOf(read: string | null, today: string): string | null {
  const text = read ?? "";
  let [, year, month, day] = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(text) ?? [];
  // Not the way it was asked for but the way it is printed, with the day first as nearly everywhere.
  if (!year) [, day, month, year] = /(?:^|\D)(\d{1,2})[-/.]\s?(\d{1,2})[-/.]\s?(\d{4}|\d\d)(?!\d)/.exec(text) ?? [];
  const [y, m, d] = [2000 + (Number(year) % 100), Number(month), Number(day)] as const;

  /** How many days ago it was; less than nothing is still to come. A shop may be a day ahead of the phone. */
  const ago = (date: number) => (Date.parse(today) - date) / DAY;
  const within = (date: number, days: number) => ago(date) >= -1 && ago(date) <= days;
  let date = dayOf(Number(year) < 100 ? y : Number(year), m, d);
  if (!within(date, LONG_AGO)) {
    const others = [dayOf(y, d, m), dayOf(2000 + d, m, y - 2000)].filter((one) => within(one, ago(date) > LONG_AGO ? NEAR : YEAR));
    if (others.length > 0) date = Math.max(...others);
  }
  if (!within(date, OLDEST)) return null;

  const [, hours, minutes, half] = /[\sT,](\d{1,2}):(\d\d)(?::\d\d)?(?!\d)\s*([ap]m)?/i.exec(text) ?? [];
  const hour = half ? (Number(hours) % 12) + (half.toLowerCase() === "pm" ? 12 : 0) : Number(hours);
  const time = `${new Date(date).toISOString().slice(0, 10)}T${two(hour)}:${minutes}`;
  // Midnight to the minute is what a model writes where no time is printed.
  return isBought(time) && !time.endsWith("T00:00") ? time : time.slice(0, 10);
}
