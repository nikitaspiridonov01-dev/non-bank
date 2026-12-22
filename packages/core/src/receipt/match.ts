// "Is this the same receipt line, read twice?" Asked wherever two reads that
// overlap are put together. The same printed name comes back a little
// different each time: cut short at the edge of an image, spaced differently
// ("PREMIU M"), a letter misread ("GAUDU" for "GAUDA"), even a Latin letter
// written as the Cyrillic one that looks like it.

import { type ReceiptItem, lineTotal } from "./items.ts";

/** Cyrillic letters drawn like a Latin one. */
const LOOKALIKES: Readonly<Record<string, string>> = {
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p",
  с: "c", т: "t", у: "y", х: "x", і: "i", ј: "j", ѕ: "s",
};

/** Characters as a reader counts them, each with the marks that belong to it: Thai and Hindi are full of those. */
const characters = (text: string): readonly string[] =>
  text.match(/[^][\p{M}\u0E33\u0EB3\u200C\u200D]*/gu) ?? [];

/** Without case and accents. Only letters below U+0510 (Latin, Greek, Cyrillic) have accents to drop. */
function fold(name: string): string {
  const bare = name.normalize("NFD").replace(/([\0-\u050F])\p{Grapheme_Extend}+/gu, "$1").normalize("NFC");
  // Then up and down again: ß has to meet SS, and the ς that ends a Greek word Σ. Turkish ı is not an i.
  return Array.from(bare.toLowerCase(), (ch) => (ch === "ı" ? ch : ch.toUpperCase().toLowerCase())).join("");
}

/** The letters and digits of a name, folded. Only ever compared with another key, never shown. */
export function nameKey(name: string): string {
  return characters(fold(name))
    .filter((ch) => /^[\p{Alphabetic}\p{N}]/u.test(ch))
    .map((ch) => LOOKALIKES[ch] ?? ch)
    .join("");
}

/**
 * Two keys of one line: equal; one of them cut short, with four characters
 * or more left; or, from twelve characters on, one edit apart per twelve,
 * not counting the longer one's extra tail: a misread letter on top of a
 * cut. In a shorter name one edit is too likely another product: "VODA
 * 0.5L", "VODA 1.5L".
 */
export function similarKeys(a: string, b: string): boolean {
  if (a === "" || b === "") return false;
  if (a === b) return true;
  const [x, y] = [characters(a), characters(b)];
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length >= 4 && short.every((ch, i) => ch === long[i])) return true;
  if (short.length < 12) return false;
  return prefixEditDistance(short, long, Math.floor(short.length / 12)) !== null;
}

/**
 * Edits between `short` and the closest beginning of `long` (what `long` has
 * beyond it is free), or null when there are more than `limit`. Looks only
 * at a band `limit` wide around the diagonal: a merge asks this thousands of
 * times.
 */
export function prefixEditDistance(
  short: readonly string[],
  long: readonly string[],
  limit: number,
): number | null {
  if (short.length === 0) return 0;
  const tooFar = limit + 1;
  let previous = Array.from({ length: long.length + 1 }, (_, j) => Math.min(j, tooFar));
  for (let i = 1; i <= short.length; i++) {
    const current = new Array<number>(long.length + 1).fill(tooFar);
    if (i <= limit) current[0] = i;
    for (let j = Math.max(1, i - limit); j <= Math.min(long.length, i + limit); j++) {
      const swap = previous[j - 1]! + (short[i - 1] === long[j - 1] ? 0 : 1);
      current[j] = Math.min(swap, previous[j]! + 1, current[j - 1]! + 1, tooFar);
    }
    previous = current;
  }
  const best = Math.min(...previous);
  return best <= limit ? best : null;
}

/** Joining reads compares the same lines over and over, and folding a name is the slow part of it. */
const keys = new WeakMap<ReceiptItem, string>();

export function itemKey(item: ReceiptItem): string {
  let key = keys.get(item);
  if (key === undefined) {
    key = nameKey(item.name);
    keys.set(item, key);
  }
  return key;
}

export const keyLength = (item: ReceiptItem): number => characters(itemKey(item)).length;

/** The same printed name, whatever the amounts. */
export const sameName = (x: ReceiptItem, y: ReceiptItem): boolean => similarKeys(itemKey(x), itemKey(y));

/**
 * The same line read twice. A clearly different price makes it another line:
 * one product bought at two prices stays two lines. A line cut by the edge
 * of an image may have lost its price, so a missing one says nothing.
 */
export function sameLine(x: ReceiptItem, y: ReceiptItem): boolean {
  const [a, b] = [lineTotal(x), lineTotal(y)];
  const samePrice = a === 0 || b === 0 || Math.abs(a - b) <= Math.max(0.05, Math.abs(a) * 0.01);
  return samePrice && sameName(x, y);
}
