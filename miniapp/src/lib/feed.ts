// The user's own spending: personal expenses, and their share of splits.

import { type Category, type Expense, type Minor, type Rates, type Repeat, type TableRow, convert, nextOccurrence } from "@nonbank/core";
import type { Split } from "@nonbank/server";

export interface Entry {
  id: string;
  /** Null for a share of a split. */
  expense: Expense | null;
  date: number;
  emoji: string;
  title: string;
  category: string;
  income: boolean;
  amount: Minor;
  currency: string;
  note: string;
}

/** Newest first; what is still ahead isn't in it. */
export function feed(
  expenses: readonly Expense[], splits: readonly Split[], me: string, categories: readonly Category[], now: number,
): Entry[] {
  const known = new Map(categories.map((category) => [category.id, category]));
  const own = expenses.filter(({ date }) => date <= now).map((expense): Entry => ({
    id: expense.id, expense, date: expense.date, emoji: known.get(expense.category)?.emoji ?? "🙂",
    title: expense.title, category: expense.category, income: expense.income, amount: expense.amount, currency: expense.currency,
    note: expense.note,
  }));
  const shares = splits.flatMap((split): Entry[] => {
    const amount = split.members.find((member) => member.id === me)?.owed ?? 0;
    if (split.kind !== "expense" || amount === 0 || split.date > now) return [];
    return [{
      id: split.id, expense: null, date: split.date, emoji: split.emoji, title: split.title, category: split.category,
      income: false, amount, currency: split.currency, note: split.note,
    }];
  });
  return [...own, ...shares].sort((a, b) => b.date - a.date || (a.id < b.id ? 1 : -1));
}

/** The feed as lines of a spreadsheet. `titleOf` names a category in the user's language. */
export function table(entries: readonly Entry[], categories: readonly Category[], titleOf: (category: Category) => string): TableRow[] {
  const known = new Map(categories.map((category) => [category.id, category]));
  return entries.map(({ expense, date, title, category, emoji, income, amount, currency, note }) => {
    const kind = known.get(category);
    return {
      date, title, emoji, amount, currency, note,
      type: expense === null ? "split" : income ? "income" : "expense",
      category: kind ? titleOf(kind) : "",
    };
  });
}

export interface MonthTotals {
  spent: Minor;
  earned: Minor;
  /** Spending of every day of the month, from the first. */
  days: Minor[];
  /** Currencies left out because there is no rate. */
  missing: string[];
  about: boolean;
}

export function monthTotals(entries: readonly Entry[], days: number, currency: string, rates: Rates | null): MonthTotals {
  const totals: MonthTotals = { spent: 0, earned: 0, days: new Array<Minor>(days).fill(0), missing: [], about: false };
  for (const entry of entries) {
    const amount = convert(entry.amount, entry.currency, currency, rates);
    if (amount === null) {
      if (!totals.missing.includes(entry.currency)) totals.missing.push(entry.currency);
      continue;
    }
    totals.about ||= entry.currency !== currency;
    if (entry.income) totals.earned += amount;
    else {
      totals.spent += amount;
      totals.days[new Date(entry.date * 1000).getDate() - 1]! += amount;
    }
  }
  return totals;
}

export interface Planned {
  id: string;
  date: number;
  expense: Expense | null;
  repeat: Repeat | null;
}

/** What comes next: expenses dated ahead, and the next time of each repeating one. */
export function planned(expenses: readonly Expense[], repeats: readonly Repeat[], now: number): Planned[] {
  return [
    ...expenses.filter(({ date }) => date > now).map((expense): Planned => ({ id: expense.id, date: expense.date, expense, repeat: null })),
    ...repeats.map((repeat): Planned => ({
      id: repeat.id, repeat, expense: null,
      date: Math.floor(nextOccurrence(repeat.rule, new Date(Math.max(now, repeat.done) * 1000)).getTime() / 1000),
    })),
  ].sort((a, b) => a.date - b.date);
}
