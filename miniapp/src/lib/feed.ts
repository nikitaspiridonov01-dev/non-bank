// The user's own spending: personal expenses, and their share of splits.

import { type Category, type Expense, type Minor, type Rates, type Repeat, type TableRow, categoryOf, convert, nextOccurrence } from "@nonbank/core";
import type { Plan } from "@nonbank/server";
import type { Split } from "../data/store.ts";
import { madeByPlan, planNext } from "./plan.ts";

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
  /** For a share of a split: the total it is a share of. */
  of: Minor | null;
  /** It came by itself: an expense that repeats added it, or a split that does. */
  repeated: boolean;
}

/** An expense a repeat has added carries the repeat in its id: "<repeat>.<its minute>". See `dueExpenses`. */
export const addedByRepeat = (id: string): boolean => /^.+\.[0-9a-z]+$/.test(id);
/** One that was paid for with the phone, and came by itself, has an id the server gave it (packages/server/src/purchases.ts). */
export const paidByPhone = (id: string): boolean => id.startsWith("pay-");

/** Newest first; what is still ahead isn't in it. */
export function feed(
  expenses: readonly Expense[], splits: readonly Split[], me: string, categories: readonly Category[], now: number,
): Entry[] {
  const own = expenses.filter(({ date }) => date <= now).map((expense): Entry => ({
    id: expense.id, expense, date: expense.date, emoji: categoryOf(categories, expense.category).emoji,
    title: expense.title, category: expense.category, income: expense.income, amount: expense.amount, currency: expense.currency,
    note: expense.note, of: null, repeated: addedByRepeat(expense.id),
  }));
  const shares = splits.flatMap((split): Entry[] => {
    const amount = split.members.find((member) => member.id === me)?.owed ?? 0;
    if (split.kind !== "expense" || amount === 0 || split.date > now) return [];
    return [{
      id: split.id, expense: null, date: split.date, emoji: split.emoji, title: split.title, category: split.category,
      income: false, amount, currency: split.currency, note: split.note, of: split.total, repeated: madeByPlan(split.id),
    }];
  });
  return [...own, ...shares].sort((a, b) => b.date - a.date || (a.id < b.id ? 1 : -1));
}

/** One thing that happened, once in the list: an expense or income of the user's own, a split they can see, or a transfer at an address they watch. */
export interface Item {
  id: string;
  date: number;
  /** One of the two; neither for a transfer at a watched address, which the part about wallets shows (wallets/). */
  expense: Expense | null;
  split: Split | null;
  title: string;
  category: string;
  note: string;
}

/**
 * Everything up to now in one list, newest first: the user's own expenses
 * and every split, whatever their part in it, with what was paid back. What
 * a month cost is still counted from `feed`: a split costs its share there.
 * `more` is what else belongs among them: the transfers at watched addresses.
 */
export function timeline(expenses: readonly Expense[], splits: readonly Split[], now: number, more: readonly Item[] = []): Item[] {
  const own = expenses.filter(({ date }) => date <= now).map((expense): Item => ({
    id: expense.id, date: expense.date, expense, split: null, title: expense.title, category: expense.category, note: expense.note,
  }));
  const shared = splits.filter(({ date }) => date <= now).map((split): Item => ({
    id: split.id, date: split.date, expense: null, split, title: split.title, category: split.category, note: split.note,
  }));
  return [...own, ...shared, ...more].sort((a, b) => b.date - a.date || (a.id < b.id ? 1 : -1));
}

/** The feed as lines of a spreadsheet. `titleOf` names a category in the user's language. */
export function table(entries: readonly Entry[], categories: readonly Category[], titleOf: (category: Category) => string): TableRow[] {
  return entries.map(({ expense, date, title, category, emoji, income, amount, currency, note }) => ({
    date, title, emoji, amount, currency, note,
    type: expense === null ? "split" : income ? "income" : "expense",
    category: titleOf(categoryOf(categories, category)),
  }));
}

export interface MonthTotals {
  spent: Minor;
  earned: Minor;
  /** Spending of every day of the month, from the first. */
  days: Minor[];
  /** Currencies left out because there is no rate. */
  missing: string[];
}

export function monthTotals(entries: readonly Entry[], days: number, currency: string, rates: Rates | null): MonthTotals {
  const totals: MonthTotals = { spent: 0, earned: 0, days: new Array<Minor>(days).fill(0), missing: [] };
  for (const entry of entries) {
    const amount = convert(entry.amount, entry.currency, currency, rates);
    if (amount === null) {
      if (!totals.missing.includes(entry.currency)) totals.missing.push(entry.currency);
      continue;
    }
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
  /** A split that will be made by itself. */
  plan: Plan | null;
}

/** What comes next: expenses dated ahead, the next time of each repeating one, and splits that are made by themselves. */
export function planned(expenses: readonly Expense[], repeats: readonly Repeat[], plans: readonly Plan[], now: number): Planned[] {
  return [
    ...expenses.filter(({ date }) => date > now).map((expense): Planned => ({ id: expense.id, date: expense.date, expense, repeat: null, plan: null })),
    ...repeats.map((repeat): Planned => ({
      id: repeat.id, repeat, expense: null, plan: null,
      date: Math.floor(nextOccurrence(repeat.rule, new Date(Math.max(now, repeat.done) * 1000)).getTime() / 1000),
    })),
    ...plans.map((plan): Planned => ({ id: plan.id, plan, expense: null, repeat: null, date: planNext(plan, now) })),
  ].sort((a, b) => a.date - b.date);
}
