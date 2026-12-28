// Names of categories, what is kept when the user names one, and their order in the field they are picked from.

import { type Category, DEFAULT_CATEGORIES, GENERAL, ownCategoryId } from "@nonbank/core";
import { t } from "../i18n/index.ts";

/** Category titles in the user's language; their own ones stay as typed. */
export function categoryTitle(category: Category): string {
  const known = DEFAULT_CATEGORIES.find(({ id, title }) => id === category.id && title === category.title);
  return known ? (t.categories[known.id as keyof typeof t.categories] ?? known.title) : category.title;
}

/**
 * What an expense of one's own is called while it has no name of its own:
 * "My Groceries", after what it is filed under, and "My expense" or "My
 * income" where that is nothing in particular. A name to show, not one
 * that is kept: the expense stays unnamed, and is called after another
 * kind as soon as it is filed under one.
 */
export function unnamedTitle(category: Category, income: boolean): string {
  if (category.id === GENERAL) return income ? t.expense.mine.income : t.expense.mine.expense;
  return t.expense.mine.of(categoryTitle(category));
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Whether another category on the screen is called `name` already. By the
 * names as shown: those are the ones the user tells apart.
 */
export function nameTaken(shown: readonly Category[], editing: Category | null, name: string): boolean {
  return name.trim() !== "" && shown.some((other) => other.id !== editing?.id && same(categoryTitle(other), name));
}

/**
 * The category to keep when the user calls `editing` (or a new one) `name`.
 * - A built-in one that keeps its name keeps it in every language.
 * - A built-in one that was removed and is named again comes back as itself.
 * - Any other new one gets its id from the name.
 */
export function namedCategory(shown: readonly Category[], editing: Category | null, name: string, emoji: string): Category {
  const title = name.trim();
  const original = (id: string) => DEFAULT_CATEGORIES.find((category) => category.id === id);
  if (editing) {
    const builtIn = original(editing.id);
    return { id: editing.id, emoji, title: builtIn && same(categoryTitle(builtIn), title) ? builtIn.title : title };
  }
  const gone = DEFAULT_CATEGORIES.find((category) =>
    !shown.some(({ id }) => id === category.id) && (same(category.title, title) || same(categoryTitle(category), title)));
  return gone ? { id: gone.id, emoji, title: gone.title } : { id: ownCategoryId(title), emoji, title };
}

/**
 * The order in which things take their places in the field of categories:
 * what is used most is in the middle, what is used least at the rim. Things
 * used equally often keep the order they came in, and so does everything
 * while nothing has been used yet.
 */
export function byUse<T extends { id: string }>(items: readonly T[], used: ReadonlyMap<string, number>): T[] {
  return items.map((item, at) => ({ item, at })).sort((a, b) => (used.get(b.item.id) ?? 0) - (used.get(a.item.id) ?? 0) || a.at - b.at).map(({ item }) => item);
}
