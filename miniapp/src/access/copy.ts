// What the user's expenses are read from at their address: a copy, made of
// what the app shows. The months of it, and what they are read with, are
// texts; they are locked and sent where they are kept (copier.ts).
//
// Everything in the list of what the user spent and earned is in it, with
// what is dated ahead: the server tells of that once its day has come. What
// isn't spending isn't in it either, as in the table of the export: money
// paid back, and transfers at the addresses of wallets.

import { type Rates, categoryOf } from "@nonbank/core";
import { ABOUT, type AccessAbout, type AccessRow, monthOf, wallTime } from "@nonbank/core/access";
import type { State } from "../data/store.ts";
import { nameOf, payers } from "../data/view.ts";
import { categoryTitle } from "../lib/categories.ts";
import { feed } from "../lib/feed.ts";

/** What of the state it is made of: when none of it has changed, nor has the copy. */
export const MADE_OF = ["me", "expenses", "splits", "people", "groups", "categories", "debts", "rates", "settings"] as const satisfies readonly (keyof State)[];
export type Known = Pick<State, (typeof MADE_OF)[number]>;

/** The parts of the copy by their names, each as a text. The same things always make the same texts. */
export function copyOf(state: Known, zone: string, language: string): Map<string, string> {
  const { me, categories, rates, settings } = state;
  const debts = [...state.debts].flatMap(([person, sums]) => Object.entries(sums).map(([currency, amount]): AccessAbout["debts"][number] => [person, currency, amount]));
  const splits = new Map(state.splits.map((split) => [split.id, split]));
  const groups = new Map(state.groups.map(({ id, name }) => [id, name]));
  /** Whoever is named in it, the groups, and the currencies. */
  const met = new Set(debts.map(([person]) => person));
  const together = new Set<string>();
  const currencies = new Set([settings.currency, ...debts.map(([, currency]) => currency)]);
  const months = new Map<string, AccessRow[]>();
  for (const { id, expense, date, title, category, income, amount, currency, note, of } of feed(state.expenses, state.splits, me.id, categories, Infinity)) {
    const at = wallTime(date);
    const row: AccessRow = {
      id, at, type: expense === null ? "share" : income ? "income" : "expense", title,
      // One of a friend's own kinds is nothing here: it goes under the one it is shown under.
      category: categoryOf(categories, category).id, amount, currency,
    };
    if (note !== "") row.note = note;
    const split = expense === null ? splits.get(id) : undefined;
    if (split) {
      row.total = of ?? amount;
      row.paid = payers(split);
      row.people = split.members.map((member) => member.id).filter((one) => one !== me.id);
      for (const one of [...row.paid, ...row.people]) met.add(one);
      if (split.group && groups.has(split.group)) {
        row.group = split.group;
        together.add(split.group);
      }
    }
    currencies.add(currency);
    const month = months.get(monthOf(at));
    if (month) month.push(row);
    else months.set(monthOf(at), [row]);
  }
  met.delete(me.id);
  const about: AccessAbout = {
    zone, language, currency: settings.currency, me: me.id,
    categories: Object.fromEntries(categories.map((category) => [category.id, categoryTitle(category)])),
    people: Object.fromEntries([...met].map((id) => [id, nameOf(state, id)])),
    groups: Object.fromEntries([...together].map((id) => [id, groups.get(id)!])),
    rates: rates && only(rates, currencies),
    debts,
  };
  return new Map([[ABOUT, JSON.stringify(about)], ...[...months].map(([month, rows]): [string, string] => [month, JSON.stringify(rows)])]);
}

/** The rates of these currencies and no others: nobody needs to read two hundred. */
const only = ({ base, updatedAt, rates }: Rates, currencies: ReadonlySet<string>): Rates => (
  { base, updatedAt, rates: Object.fromEntries([...currencies].flatMap((code) => (rates[code] === undefined ? [] : [[code, rates[code]]]))) });
