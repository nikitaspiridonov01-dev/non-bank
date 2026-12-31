import { type Minor, type Rates, formatMoney, moneyParts, plainMajor, rate, shownDigits } from "@nonbank/core";
import { t } from "../i18n/index.ts";
import { drawn } from "./signs.ts";

export function money(amount: Minor, currency: string, sign?: "auto" | "always" | "never"): string {
  return formatMoney(amount, currency, { locale: t.locale, sign, drawn });
}

/** The same in pieces, for a screen that sets the decimals smaller. Every amount of the app is made here or in `money`: a sign the typeface lacks is a code in both. */
export function moneyPieces(amount: Minor, currency: string, sign?: "auto" | "always" | "never", locale: string = t.locale): ReturnType<typeof moneyParts> {
  return moneyParts(amount, currency, { locale, sign, drawn });
}

/**
 * An amount where there is little room and the currency is known from what
 * stands next to it: with its sign if it has one ("€30"), without its
 * letters if it hasn't ("742.99", not "ALL 742.99").
 */
export function briefMoney(amount: Minor, currency: string): string {
  const parts = moneyPieces(amount, currency);
  const signed = parts.some(({ type, value }) => type === "currency" && value.length === 1);
  return parts.filter(({ type }) => signed || type === "whole" || type === "fraction").map(({ value }) => value).join("").trim();
}

/** Only the number of an amount, grouped as the language groups it: "1,250.50". For where its currency stands beside it already. */
export function bareMoney(amount: Minor, currency: string): string {
  return moneyPieces(amount, currency).filter(({ type }) => type === "whole" || type === "fraction").map(({ value }) => value).join("");
}

/**
 * An amount as a banking app takes it in its amount field: digits and a
 * point, no sign, no spaces, no currency. Cents only when there are any:
 * "1694.38", "585".
 */
export function plainAmount(amount: Minor, currency: string): string {
  const [whole = "", fraction] = plainMajor(Math.abs(amount), currency).split(".");
  return fraction === undefined ? whole : `${whole}.${fraction.padEnd(shownDigits(currency), "0")}`;
}

/** An amount and what it is in. */
export type Sum = readonly [amount: Minor, currency: string];

/**
 * A sentence cut at the amounts in it, each with what it is copied as. The
 * longest are looked for first: "€8" is also how "€80" begins.
 */
export function amountsIn(text: string, sums: readonly Sum[]): (string | { text: string; plain: string })[] {
  let pieces: (string | { text: string; plain: string })[] = [text];
  const written = sums.map(([amount, currency]) => ({ text: money(amount, currency), plain: plainAmount(amount, currency) }));
  for (const sum of written.sort((a, b) => b.text.length - a.text.length)) {
    const at = pieces.findIndex((piece) => typeof piece === "string" && piece.includes(sum.text));
    const piece = pieces[at];
    if (typeof piece !== "string") continue;
    const cut = piece.indexOf(sum.text);
    pieces = [...pieces.slice(0, at), piece.slice(0, cut), sum, piece.slice(cut + sum.text.length), ...pieces.slice(at + 1)];
  }
  return pieces.filter((piece) => piece !== "");
}

/** ["1 EUR", "117.81 RSD"], turned so that one buys at least one of the other. */
export function marketRate(from: string, to: string, rates: Rates | null): [one: string, other: string] | null {
  const value = rate(from, to, rates);
  if (value === null) return null;
  const [one, other, units] = value < 1 ? [to, from, 1 / value] : [from, to, value];
  return [`1 ${one}`, `${new Intl.NumberFormat(t.locale, { maximumFractionDigits: units < 10 ? 4 : 2 }).format(units)} ${other}`];
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();
/** What writes a date in one of the ways there are. Making one takes longer than all that is written with it, and a list of splits asks for the same one with every row. Anew where the phone has gone to another time zone. */
function dates(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${t.locale} ${new Date().getTimezoneOffset()} ${JSON.stringify(options)}`;
  let format = dateFormats.get(key);
  if (!format) dateFormats.set(key, (format = new Intl.DateTimeFormat(t.locale, options)));
  return format;
}
const date = (unix: number, options: Intl.DateTimeFormatOptions) => dates(options).format(new Date(unix * 1000));

/** Whole local days from today: 0 is today, −1 yesterday. */
export function daysFromToday(unix: number, now = Date.now()): number {
  const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  // Days around a clock change are 23 or 25 hours long.
  return Math.round((midnight(unix * 1000) - midnight(now)) / 86_400_000);
}

export function day(unix: number): string {
  const days = daysFromToday(unix);
  if (days === 0) return t.today;
  if (days === -1) return t.yesterday;
  if (days === 1) return t.tomorrow;
  const sameYear = new Date(unix * 1000).getFullYear() === new Date().getFullYear();
  return date(unix, { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

/**
 * A day as a leaf of a calendar shows it: its month in short and its
 * number, and under the leaf how far it is from today, or which day of the
 * week it is, or the year when that is not this one.
 */
export function leaf(unix: number): { month: string; day: string; under: string } {
  const days = daysFromToday(unix);
  const sameYear = new Date(unix * 1000).getFullYear() === new Date().getFullYear();
  const under = days === 0 ? t.today : days === -1 ? t.yesterday : days === 1 ? t.tomorrow : date(unix, sameYear ? { weekday: "short" } : { year: "numeric" });
  // A month in short ends in a full stop in some languages, "дек.": a leaf has no room for it and reads without.
  return { month: date(unix, { month: "short" }).replace(/\.$/, ""), day: date(unix, { day: "numeric" }), under };
}

/**
 * A word of the language at the head of a line. What a language calls a
 * month, a day or a currency begins small in many of them, "декабрь",
 * "евро": right inside a sentence, and not where it stands alone.
 */
export function titled(text: string): string {
  const [first = ""] = text;
  return first.toLocaleUpperCase(t.locale) + text.slice(first.length);
}

/** A month of another year inside a sentence: "December 2025", «декабрь 2025». Without what a language ends a year with there, " г.". */
export function monthOfYear(month: Date): string {
  const parts = dates({ month: "long", year: "numeric" }).formatToParts(month);
  while (parts.at(-1)?.type === "literal") parts.pop();
  return parts.map((part) => part.value).join("");
}

/** A month over its calendar: "December 2026", «Декабрь 2026». */
export const monthAndYear = (month: Date): string => titled(monthOfYear(month));

/** A day of the week over its column of a calendar, 0 being Monday: as short as the language's own calendars have it (`weekdays` in the words). */
export function weekdayHead(day: number): string {
  // 5 January 2026 was a Monday.
  return titled(dates({ weekday: t.weekdays, timeZone: "UTC" }).format(Date.UTC(2026, 0, 5 + day)).replace(/\.$/, ""));
}

/** "22 November 2026", whatever today is. */
export function fullDate(unix: number): string {
  return date(unix, { day: "numeric", month: "long", year: "numeric" });
}

export function dayAndTime(unix: number): string {
  return `${day(unix)}, ${date(unix, { hour: "2-digit", minute: "2-digit" })}`;
}

/** The same behind a word and a colon, as short as it is clear: "14:05" today, and with its date on another day. */
export function stamp(unix: number): string {
  return date(unix, { ...(daysFromToday(unix) === 0 ? {} : { day: "numeric", month: "short" }), hour: "2-digit", minute: "2-digit" });
}

/** When something was bought, as its receipt says (core's bought.ts): what the clock of the shop showed, whatever the time is here. The year where it is not this one. */
export function onReceipt(bought: string): string {
  const time = bought.length > 10;
  return dates({
    day: "numeric", month: "short", ...(Number(bought.slice(0, 4)) === new Date().getFullYear() ? {} : { year: "numeric" }),
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "UTC",
  }).format(Date.parse(time ? `${bought}Z` : bought));
}

export function month(unix: number, long = true): string {
  return date(unix, { month: long ? "long" : "short" });
}

/** 1 = Monday … 7 = Sunday. */
export function weekday(n: number): string {
  // 5 January 2026 was a Monday.
  return dates({ weekday: "long", timeZone: "UTC" }).format(Date.UTC(2026, 0, 4 + n));
}

/** A share as a percent, rounded for the eye. `exact` is for one that was typed: it reads as it was typed, "12.5%". */
export function percent(share: number, exact = false): string {
  return new Intl.NumberFormat(t.locale, { style: "percent", maximumFractionDigits: exact ? 2 : share < 0.1 ? 1 : 0 }).format(share);
}

/** "Mila, Boris and Dan" the way the language joins a list. */
export function list(names: readonly string[]): string {
  return new Intl.ListFormat(t.locale, { type: "conjunction" }).format(names);
}

/** Longer than this, a list of names is no longer read at a glance: two lines of a small text on a phone. */
const GLANCE = 48;

/** Who it is about, by name as long as that is read at a glance, and else how many of them there are. */
export function listOrCount(names: readonly string[]): string {
  const said = list(names);
  return names.length > 1 && said.length > GLANCE ? t.people(names.length) : said;
}

/**
 * How many of something a receipt line is, and what one costs: "2 × €8.50",
 * "0.385 × €12.99". Null for a line of one.
 */
export function each(line: { amount: number; quantity?: number }, currency: string): { text: string; sums: readonly Sum[] } | null {
  const { quantity } = line;
  if (!quantity || quantity === 1 || quantity < 0) return null;
  // Six digits, as a scale prints them.
  const count = String(Number.isInteger(quantity) ? quantity : Number(quantity.toPrecision(6)));
  const one = Math.round(line.amount / quantity);
  return { text: `${count} × ${money(one, currency)}`, sums: [[one, currency]] };
}
