// What a file of another app for splitting expenses holds, in one shape
// whatever app wrote it: the people, and for each expense who put in how
// much and whose it was. Every reader (splitwise.ts, settleup.ts,
// spliit.ts, bills.ts) fills this in, and the files written for other apps
// are made from it. So does the reader of this app's own table (ours.ts),
// which has more to say: what is the user's alone, and what is wrong in it.

import { isCurrency } from "../currency.ts";
import { stableId } from "../id.ts";
import { type Minor, allocate } from "../money.ts";

/** What wrote the file. "ours": an AI of the user's, in the way this app asks for (ours.ts). */
export type Service = "splitwise" | "settleup" | "spliit" | "ihatemoney" | "cospend" | "ours";

/** What one person has to do with one entry, by their place in `Foreign.people`. */
export interface ForeignShare {
  who: number;
  paid: Minor;
  owed: Minor;
}

export interface ForeignEntry {
  /**
   * What tells it from every other entry of its group, and is the same in
   * a later file of the same group: reading that one brings only what is
   * new. From what the entry says, or the id the app itself gave it.
   */
  key: string;
  /** Money handed over to settle up, rather than something bought. */
  payback: boolean;
  /** Unix seconds: the moment the file names, or noon of its day on this device where it names only the day. */
  date: number;
  title: string;
  /** As the app calls it, in its own words. Empty where the file has none. */
  category: string;
  /** A picture the file gives the entry, where it does. */
  emoji: string;
  /** Null where the file names none: a group kept in one currency that only its people know. */
  currency: string | null;
  total: Minor;
  /** Only whoever paid or has a share. Both columns come to `total`. */
  shares: ForeignShare[];
  note: string;
}

/** An expense or an income of the user's alone: only this app's own table has those. */
export interface OwnEntry extends Pick<ForeignEntry, "key" | "date" | "title" | "category" | "currency" | "total" | "note"> {
  income: boolean;
}

/** One thing that is wrong with a row of this app's own table. */
export interface Problem {
  /**
   * The cell that can't be read: "kind", "day", "amount", "currency". Or
   * what isn't said: who paid ("payer"), whom the money was given back to
   * ("payee"), who of several gave how much to which of several ("payback").
   * Or the parts of those who paid ("paid"), or of those it was for
   * ("shares"), that don't come to the amount.
   */
  what: "kind" | "day" | "amount" | "currency" | "payer" | "payee" | "payback" | "paid" | "shares";
  /** What the cell says. Empty where it says nothing. */
  said: string;
  /** What the parts come to, what they should, and in what. */
  comes?: Minor;
  total?: Minor;
  currency?: string | null;
}

export interface Issue {
  /** As a spreadsheet counts rows: the head of the table is the first. */
  row: number;
  title: string;
  problems: Problem[];
}

export interface Foreign {
  service: Service;
  /** What the group is called, where the file says. */
  name: string;
  people: string[];
  entries: ForeignEntry[];
  /** Rows that could not be read: no day, a currency unknown here, amounts that don't come together. */
  skipped: number;
  /** Titles of entries where the file didn't say everything and something was assumed: who of several paid how much. */
  unsure: string[];
  /** Which of the people the file itself says is the user. Only this app's own table does, and has the next two. */
  me?: number | null;
  own?: OwnEntry[];
  /** Rows that need another look, for the table to be mended and brought again. */
  issues?: Issue[];
}

/** The file is of a kind that is known, and can't be read for what it lacks: who paid, in the table of Spliit, or whole columns of this app's own. */
export class Unreadable extends Error {
  readonly what: "spliit-csv" | "columns";
  constructor(what: Unreadable["what"]) {
    super(`unreadable: ${what}`);
    this.name = "Unreadable";
    this.what = what;
  }
}

/** More than this is not one group's history. */
export const MAX_ENTRIES = 5000;
export const MAX_PEOPLE = 50;

/** Noon of a day as the file writes it, on this device: an expense of the 17th is of the 17th wherever it is read. */
export function noon(day: string): number | null {
  const [, year, month, date] = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/.exec(day.trim()) ?? [];
  if (!year) return null;
  const at = new Date(Number(year), Number(month) - 1, Number(date), 12);
  // The 31st of a month that has thirty days is not a day.
  return at.getMonth() === Number(month) - 1 && at.getDate() === Number(date) ? Math.floor(at.getTime() / 1000) : null;
}

/** A currency as files write it, or null: "eur", " USD ". */
export function currencyOf(text: string): string | null {
  const code = text.trim().toUpperCase();
  return isCurrency(code) ? code : null;
}

const SIGNS: Readonly<Record<string, string>> = {
  "$": "USD", "US$": "USD", "€": "EUR", "£": "GBP", "¥": "JPY", "₹": "INR", "₽": "RUB", "₴": "UAH", "₺": "TRY", "₩": "KRW", "₪": "ILS",
  "zł": "PLN", "Kč": "CZK", "R$": "BRL", "A$": "AUD", "C$": "CAD", "CHF": "CHF", "₫": "VND", "฿": "THB", "₱": "PHP", "₸": "KZT", "₾": "GEL",
};

/** The currency a sign stands for where it is one currency's own, for a file that has only the sign. */
export function currencyOfSign(sign: string): string | null {
  return currencyOf(sign) ?? SIGNS[sign.trim()] ?? null;
}

/**
 * The same shares with both columns coming to `total`, whatever rounding the
 * file did: what is left over or missing goes in proportion to what is there.
 * Null when there is nothing to go by.
 */
export function evened(total: Minor, paid: readonly number[], owed: readonly number[]): { paid: Minor[]; owed: Minor[] } | null {
  if (total <= 0 || !paid.some((part) => part > 0) || !owed.some((part) => part > 0)) return null;
  return { paid: allocate(total, paid), owed: allocate(total, owed) };
}

/** The shares of an entry, without those who neither paid nor owe. */
export function sharesOf(paid: readonly Minor[], owed: readonly Minor[]): ForeignShare[] {
  return paid.flatMap((part, who) => (part > 0 || owed[who]! > 0 ? [{ who, paid: part, owed: owed[who]! }] : []));
}

/** Money handed over by one to another, and nothing else: what a payback is. */
export function isHandOver(shares: readonly ForeignShare[]): boolean {
  const from = shares.filter((share) => share.paid > 0);
  const to = shares.filter((share) => share.owed > 0);
  return shares.length === 2 && from.length === 1 && to.length === 1 && from[0] !== to[0];
}

/** An entry before it has its key: with what it says of itself, in the file's own words. */
export type Draft = Omit<ForeignEntry, "key"> & { said: readonly string[] };

/**
 * Gives every entry its key, from what it says of itself. Two that say the
 * same are told apart by their order, so a file read again gives each the
 * key it had. Then puts them in the order of the file within a day: each a
 * second after the one before it.
 */
export function keyed(service: Service, drafts: readonly Draft[]): ForeignEntry[] {
  const seen = new Map<string, number>();
  const taken = new Map<number, number>();
  return drafts.map(({ said, ...entry }) => {
    const text = said.join("\u001f");
    const nth = seen.get(text) ?? 0;
    seen.set(text, nth + 1);
    const later = taken.get(entry.date) ?? 0;
    taken.set(entry.date, later + 1);
    return { ...entry, date: entry.date + Math.min(later, 3600), key: stableId("", service, text, String(nth)) };
  });
}

/**
 * A file as it is handed on: without the people none of its entries is
 * about, and with no more entries than one group's history has.
 */
export function tidy(foreign: Foreign): Foreign {
  const entries = foreign.entries.slice(0, MAX_ENTRIES);
  const used = [...new Set(entries.flatMap((entry) => entry.shares.map((share) => share.who)))].sort((a, b) => a - b);
  const place = new Map(used.map((who, index) => [who, index]));
  const own = foreign.own?.slice(0, MAX_ENTRIES);
  return {
    ...foreign,
    people: used.map((who) => foreign.people[who] ?? "?"),
    entries: entries.map((entry) => ({ ...entry, shares: entry.shares.map((share) => ({ ...share, who: place.get(share.who)! })) })),
    skipped: foreign.skipped + foreign.entries.length - entries.length + (foreign.own?.length ?? 0) - (own?.length ?? 0),
    ...(own ? { own, me: place.get(foreign.me ?? -1) ?? null } : {}),
  };
}

/**
 * An entry of a file that names no currency, in the units of the one the
 * user says it is. Such a file counts in hundredths; a currency with no
 * places, or with three, counts otherwise. Null for an amount that comes
 * to nothing in it.
 */
export function inUnitsOf(entry: ForeignEntry, digits: number): Pick<ForeignEntry, "total" | "shares"> | null {
  if (entry.currency !== null || digits === 2) return entry;
  const total = Math.round(entry.total * 10 ** (digits - 2));
  const even = evened(total, entry.shares.map((share) => share.paid), entry.shares.map((share) => share.owed));
  if (!even) return null;
  const shares = entry.shares.map((share, index) => ({ ...share, paid: even.paid[index]!, owed: even.owed[index]! }));
  return { total, shares: shares.filter((share) => share.paid > 0 || share.owed > 0) };
}

/** A name as two files may write the same one: without the case and the spaces around. */
export const nameKey = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();
