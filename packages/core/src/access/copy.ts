import type { Rates } from "../currency.ts";
import type { Minor } from "../money.ts";

/** One thing in the list of what the user spent and earned, as the app has it. */
export interface AccessRow {
  id: string;
  /** The day and the time where the user is, "2026-12-28T19:40". */
  at: string;
  /** "share": the user's part of a split. */
  type: "expense" | "income" | "share";
  /** Empty when it has none. */
  title: string;
  /** The id of a category. Names are in `AccessAbout`: another language or a new name doesn't change a month then. */
  category: string;
  amount: Minor;
  currency: string;
  note?: string;
  /** Of a split: what it came to, who paid, and who else is in it, by their ids. The user is among those who paid under their own. */
  total?: Minor;
  paid?: string[];
  people?: string[];
  group?: string;
}

/** What the months are read with, and what is true now and not of a month. */
export interface AccessAbout {
  /** The time zone the days and times are in, by its name; empty when the phone doesn't tell. */
  zone: string;
  /** The language the app speaks. */
  language: string;
  /** The currency totals are in. */
  currency: string;
  /** The user's own id among those who paid. */
  me: string;
  categories: Record<string, string>;
  people: Record<string, string>;
  groups: Record<string, string>;
  /** Only of the currencies in use. */
  rates: Rates | null;
  /** What is open between the user and each friend: above zero it is owed to the user. */
  debts: [person: string, currency: string, amount: Minor][];
}

/** The part of a copy that is `AccessAbout`. Every other part is a month, "2026-12", and the rows in it. */
export const ABOUT = "about";
export const ACCESS_PART = /^(?:about|\d{4}-(?:0[1-9]|1[0-2]))$/;

/** A moment as the clock on the user's wall shows it: "2026-12-28T19:40". */
export function wallTime(unix: number): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const date = new Date(unix * 1000);
  return `${String(date.getFullYear()).padStart(4, "0")}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** The month a row belongs to. */
export const monthOf = (at: string): string => at.slice(0, 7);
