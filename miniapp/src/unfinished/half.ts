// What is kept of something unfinished, and what is made of it when it is
// opened again. Nothing here asks for a screen or a phone.

import { categoryOf, localDay } from "@nonbank/core";
import type { Person, State } from "../data/store.ts";
import { type Draft, draftTotal } from "../lib/draft.ts";
import { standings } from "../lib/groups.ts";
import type { Half, HalfExpense, HalfPayback } from "../lib/unfinished.ts";
import { wayOf } from "../lib/ways.ts";

/** Something unfinished as the phone keeps it: `run` is one opening of a screen, `at` when it last changed, in seconds. */
export interface Unfinished<T extends Half = Half> { run: string; at: number; half: T }

/**
 * How what is kept is written. What an expense is on its way consists of
 * changes from one version of the app to the next: whatever of it changes,
 * this number does as well, and what an older app has kept is let go. The
 * sample in test/unfinished.test.ts doesn't fit the types any more then.
 */
export const VERSION = 1;

/** So many of them wait at most: someone who leaves one behind and closes the app on the next has both, and nobody has a list of them to look after. */
export const MOST = 3;

/** The expense as it stands, in its steps or outside of them. */
export const draftOf = ({ book, steps }: HalfExpense): Draft => steps?.work ?? book.draft;

/**
 * Whether there is anything to lose: an amount, typed or from a receipt, or
 * whom it is shared with. A name, a day or a kind alone is typed again
 * sooner than it is looked for.
 */
export function worth(half: Half): boolean {
  if (half.kind === "payback") return half.sum[0] > 0;
  const draft = draftOf(half);
  const { is } = half.book;
  return draftTotal(draft) > 0 || draft.lines.length > 0 || (is !== null && wayOf(is) !== "own");
}

/** The list with one of them as it is now, the last one that was changed first; without it, when there is nothing left of it. */
export function keep(list: readonly Unfinished[], run: string, half: Half | null, now: number): readonly Unfinished[] {
  const before = list.find((one) => one.run === run);
  const others = list.filter((one) => one !== before);
  if (!half || !worth(half)) return before ? others : list;
  // Looked at and not changed, it is as old as it was.
  if (before && JSON.stringify(before.half) === JSON.stringify(half)) return list;
  return [{ run, at: now, half }, ...others].slice(0, MOST);
}

export const written = (list: readonly Unfinished[]): string => (list.length > 0 ? JSON.stringify({ v: VERSION, list }) : "");

/** What the phone has kept. Nothing, if that can't be read: it is a help, and must never stand in the way. */
export function readBack(text: string | null): readonly Unfinished[] {
  if (!text) return [];
  try {
    const { v, list } = JSON.parse(text) as { v: number; list: readonly Unfinished[] };
    return v === VERSION ? list.filter(({ half }) => worth(half)) : [];
  } catch {
    return [];
  }
}

/** What the user and someone owe each other, in a group or everywhere. */
const owed = (state: State, { person, group }: HalfPayback) => (group === undefined ? state.debts : standings(state).get(group))?.get(person) ?? {};
/** The same debts, in whatever order. */
const sameDebts = (now: Readonly<Record<string, number>>, was: HalfPayback["debts"]) =>
  Object.keys(now).length === was.length && was.every(([currency, amount]) => now[currency] === amount);

/**
 * It has been finished after all: the app was closed while it was being
 * saved, and what it was saved as is here, or a later version of what it
 * was to change. Or it was a payback, and what it was to pay back isn't
 * what is owed any more.
 */
export function isOver(half: Half, state: State): boolean {
  if (half.kind === "payback") return !sameDebts(owed(state, half), half.debts);
  const { ids, of, saving } = half;
  const is = (id: string) => (one: { id: string }) => one.id === id;
  if (state.expenses.some(is(ids.own)) || state.repeats.some(is(ids.own)) || state.splits.some(is(ids.split)) || state.plans.some(is(ids.plan))) return true;
  const now = of.split ? state.splits.find(is(of.split)) : of.plan ? state.plans.find(is(of.plan)) : undefined;
  return saving && now !== undefined && now.version !== of.version;
}

/** What it is about is still there. Something new is about nothing yet. */
export function isThere(half: Half, state: State): boolean {
  if (half.kind === "payback") return state.people.some(({ id }) => id === half.person);
  const { split, expense, repeat, plan } = half.of;
  const has = (list: readonly { id: string }[], id: string | undefined) => id === undefined || list.some((one) => one.id === id);
  return has(state.splits, split) && has(state.expenses, expense) && has(state.repeats, repeat) && has(state.plans, plan);
}

/** What it is, for whoever opens it again: something new, by what it was going to be, or a change of what was there already. */
export function kindOf({ of, book, steps }: HalfExpense): "own" | "income" | "split" | "change" {
  if (of.split || of.repeat || of.plan) return "change";
  if ((steps?.as ?? wayOf(book.slide)) !== "own") return "split";
  return of.expense ? "change" : book.slide === "in" ? "income" : "own";
}

/** The picture it has on its own screen: the one of its kind, or the one a split was given. */
export function pictureOf(half: HalfExpense, state: Pick<State, "categories">): string {
  const draft = draftOf(half);
  const own = (half.steps?.as ?? wayOf(half.book.slide)) === "own";
  return (own ? categoryOf(state.categories, draft.category)?.emoji : undefined) ?? draft.emoji;
}

/** Someone who was only a name when it was kept. */
const NAMED = /"(p[0-9A-Za-z]{12})"/g;

/** With everyone in it by the id they go by now: a friend who has come into the app since has another one. */
export function renewed<T extends Half>(half: T, people: readonly Pick<Person, "id" | "aliases">[]): T {
  const ids = new Map(people.flatMap(({ id, aliases }) => aliases.map((alias) => [alias, id] as const)));
  const was = JSON.stringify(half);
  const now = was.replace(NAMED, (quoted, id: string) => (ids.has(id) ? JSON.stringify(ids.get(id)) : quoted));
  return now === was ? half : JSON.parse(now) as T;
}

/**
 * What was kept at `at`, as it is opened `now`. An expense that was to have
 * the moment it is saved at was of the day it was typed on, not of the one
 * it is found again on.
 */
export function onItsDay(half: HalfExpense, at: number, now: number): HalfExpense {
  if (localDay(at) === localDay(now)) return half;
  const dated = (draft: Draft): Draft => (draft.date === null ? { ...draft, date: at } : draft);
  const { book, steps } = half;
  return { ...half, book: { ...book, draft: dated(book.draft) }, steps: steps && { ...steps, work: dated(steps.work) } };
}
