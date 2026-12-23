// Names of categories, and what is kept when the user names one.

import { type Category, DEFAULT_CATEGORIES, ownCategoryId } from "@nonbank/core";
import { t } from "../i18n/index.ts";

/** Category titles in the user's language; their own ones stay as typed. */
export function categoryTitle(category: Category): string {
  const known = DEFAULT_CATEGORIES.find(({ id, title }) => id === category.id && title === category.title);
  return known ? (t.categories[known.id as keyof typeof t.categories] ?? known.title) : category.title;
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

/** Rows of three and of two in turn: every bubble of the field sits in the gap between two of the row above. */
export function staggered<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let from = 0; from < items.length; from += rows[rows.length - 1]!.length) rows.push(items.slice(from, from + (rows.length % 2 === 0 ? 3 : 2)));
  return rows;
}

/** The color of a bubble by its place: from red at the first to violet at the last, whatever their number. */
export const bubbleHue = (order: number, count: number): number => Math.round(12 + (order * 318) / Math.max(count - 1, 1));
