// Everything a file comes to as one list of rows, and what of it is here
// already, as far as that can be told.

import type { Expense, Minor } from "@nonbank/core";
import type { PlannedSplit } from "@nonbank/core/exchange";
import type { Split } from "../data/store.ts";

/** Something with a day and a sum: a row of a file, or what is here. */
export interface Dated {
  id: string;
  /** Unix seconds. */
  date: number;
  currency: string;
  amount: Minor;
  /** Money spent, by the user alone or by several; money that came in; money given back. */
  way: "out" | "in" | "back";
  title: string;
}

/** A row of a file: a split it will be, or something of the user's alone. */
export type FileRow = Dated & ({ split: PlannedSplit; own?: undefined } | { own: Expense; split?: undefined });

const ofExpense = ({ id, date, currency, amount, income, title }: Expense): Dated => ({ id, date, currency, amount, way: income ? "in" : "out", title });
const ofSplit = ({ id, date, currency, total, kind, title }: Pick<Split, "id" | "date" | "currency" | "total" | "kind" | "title">): Dated =>
  ({ id, date, currency, amount: total, way: kind === "payback" ? "back" : "out", title });

/** What a file comes to, the newest first, as the list of the app has it. */
export const rowsOf = (splits: readonly PlannedSplit[], own: readonly Expense[]): FileRow[] =>
  [...splits.map((split) => ({ ...ofSplit(split), split })), ...own.map((expense) => ({ ...ofExpense(expense), own: expense }))].sort((a, b) => b.date - a.date);

/** What the server calls a split that came from a file: the row's own id is in the middle of it (server/import.ts). */
const FROM_A_FILE = /^x([0-9a-z]{16,32})-\d+$/;

/** What is here, to look the rows up among. */
export const hereOf = (splits: readonly Split[], expenses: readonly Expense[]): Dated[] =>
  [...splits.map((split) => ({ ...ofSplit(split), id: FROM_A_FILE.exec(split.id)?.[1] ?? split.id })), ...expenses.map(ofExpense)];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The rows that look like something that is here, each with what it is taken
 * for: one that came from this very row before, or else the same sum on the
 * same day, whatever either is called. One that is here stands for one row,
 * the one called the same before any other: where a coffee was put down once
 * and the file has two, the second is new.
 */
export function already(rows: readonly Dated[], here: readonly Dated[]): Map<string, Dated> {
  // A day is looked up in the calendar once for each moment: a table has many rows of one noon.
  const days = new Map<number, string>();
  const key = ({ date, currency, amount, way }: Dated) => {
    if (!days.has(date)) days.set(date, new Date(date * 1000).toDateString());
    return `${days.get(date)!}|${currency}|${amount}|${way}`;
  };
  const [byId, free] = [new Map(here.map((one) => [one.id, one])), new Map<string, Dated[]>()];
  const found = new Map<string, Dated>();
  for (const { id } of rows) if (byId.has(id)) found.set(id, byId.get(id)!);
  const taken = new Set([...found.values()].map(({ id }) => id));
  for (const one of here) {
    if (taken.has(one.id)) continue;
    const like = free.get(key(one));
    if (like) like.push(one);
    else free.set(key(one), [one]);
  }
  for (const named of [true, false]) {
    for (const row of rows) {
      const like = found.has(row.id) ? undefined : free.get(key(row));
      const at = like?.findIndex((one) => !named || same(one.title, row.title)) ?? -1;
      if (at >= 0) found.set(row.id, like!.splice(at, 1)[0]!);
    }
  }
  return found;
}
