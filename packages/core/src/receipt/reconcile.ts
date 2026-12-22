// What to do when the items of a read don't add up to the printed total: a
// line may contradict its own quantity, and another read of the same receipt
// may replace the first, give it the right total, or have the line it lacks or
// got wrong.

import {
  type Lines, type NewId, type ParsedReceipt, type ReceiptItem, itemsTotal, lineTotal, newItemId,
} from "./items.ts";
import { itemKey, sameLine, sameName } from "./match.ts";
import { ROUNDING, missesTotal } from "./total.ts";

/**
 * Whether a second model's read replaces the first: it reads the same total,
 * and its items add up to it. Adding up isn't enough alone. Where sales tax
 * is added under the subtotal, a model can take the subtotal for the total.
 */
export function secondReadSettles(second: ParsedReceipt, first: ParsedReceipt): boolean {
  if (first.totalAmount === null || first.totalAmount <= 0 || second.totalAmount === null) return false;
  return Math.abs(second.totalAmount - first.totalAmount) <= ROUNDING
    && second.items.length > 0
    && !missesTotal(second);
}

/** Here receipts add sales tax under the subtotal, so the total is above the items by design. */
const TAX_ON_TOP = new Set(["USD", "CAD"]);

/**
 * The right total when the first read has every line but misread the total;
 * null otherwise. Its items, the second read's items and the second read's
 * total all agree, and only the first total stands against them.
 *
 * A total below the items is always wrong. One above them may be right: tax
 * comes on top in some countries, and when the gap is the price of a line in
 * the list, both reads missed that the line was there twice.
 */
export function correctedTotal(first: ParsedReceipt, second: ParsedReceipt): number | null {
  const [wrong, right] = [first.totalAmount, second.totalAmount];
  if (wrong === null || wrong <= 0 || right === null || right <= 0) return null;
  if (first.items.length === 0 || second.items.length === 0 || missesTotal(second)) return null;
  const sum = itemsTotal(first.items);
  if (Math.abs(sum - right) > ROUNDING || Math.abs(wrong - right) <= ROUNDING) return null;
  if (wrong > sum) {
    const currency = (first.currency ?? second.currency)?.toUpperCase();
    if (currency === undefined || TAX_ON_TOP.has(currency)) return null;
    const gap = wrong - sum;
    if (first.items.some((item) => Math.abs(lineTotal(item) - gap) <= ROUNDING)) return null;
  }
  return right;
}

/**
 * `receipt` with a unit price that was taken for a line's total put right from
 * the quantity on the same line, or null when that doesn't make it add up:
 * "329,99  2  659,98" read as two for 329.99. No other read is needed: the
 * quantity, the amount and the gap to the total all say the same.
 */
export function fixedByQuantity(receipt: ParsedReceipt): ParsedReceipt | null {
  const gap = openGap(receipt);
  if (gap === null) return null;
  const changes = receipt.items.flatMap((item, at): Change[] => {
    const { quantity, price } = item;
    if (quantity === null || quantity <= 0 || quantity === 1 || lineTotal(item) === 0) return [];
    const total = Math.round(quantity * (price || lineTotal(item)) * 100) / 100;
    const delta = total - lineTotal(item);
    return Math.abs(delta) > ROUNDING ? [{ delta, at, line: { ...item, price: price || lineTotal(item), total }, from: at, added: false }] : [];
  });
  const chosen = onlyFit(changes, gap, 2);
  return chosen && withChanges(receipt, chosen, newItemId);
}

/**
 * `receipt` with what it got wrong taken from another read of it, or null when
 * that doesn't make it add up. A model now and then skips a line, most readily
 * the second of two identical ones, or takes a wrong number from a line.
 * Another read usually has that right but is off somewhere else, so neither
 * can replace the other.
 *
 * A wrong line that happens to fit would hide a misread, so this is narrow:
 * both reads agree on the total, at most three lines change, and no other
 * choice fits as well. A line only goes in as a new one if this read has
 * nothing for it; its own line under the same name, or in the same place, gets
 * the other amount instead.
 */
export function repaired(
  receipt: ParsedReceipt,
  other: ParsedReceipt,
  newId: NewId = newItemId,
): ParsedReceipt | null {
  const gap = openGap(receipt);
  if (gap === null || other.items.length === 0) return null;
  const otherTotal = other.totalAmount ?? 0;
  if (otherTotal > 0 && Math.abs(otherTotal - receipt.totalAmount!) > ROUNDING) return null;
  const chosen = onlyFit(differences(receipt.items, other.items, gap), gap, 3);
  return chosen && withChanges(receipt, chosen, newId);
}

/** What the items lack to the total, when they do miss it. */
function openGap({ items, totalAmount }: ParsedReceipt): number | null {
  if (totalAmount === null || totalAmount <= 0 || items.length === 0) return null;
  const gap = totalAmount - itemsTotal(items);
  return Math.abs(gap) > ROUNDING ? gap : null;
}

/** One line of the other read used in place of this read's. */
interface Change {
  /** What it adds to the sum. */
  readonly delta: number;
  readonly line: ReceiptItem;
  /** Its index in the other read: a line is used once. */
  readonly from: number;
  /** A line of its own, after line `at` (-1: before them all). Otherwise line `at` gets its numbers. */
  readonly added: boolean;
  readonly at: number;
}

/**
 * Everything the other read has different. The two are lined up in order;
 * between two lines they share, each may have some that the other doesn't.
 */
function differences(items: Lines, other: Lines, gap: number): Change[] {
  const changes: Change[] = [];
  const replace = (at: number, from: number) => {
    const line = other[from]!;
    const delta = lineTotal(line) - lineTotal(items[at]!);
    if (lineTotal(line) !== 0 && Math.abs(delta) > 0.005) changes.push({ delta, line, from, added: false, at });
  };
  let [own, theirs] = [0, 0];
  for (const [nextOwn, nextTheirs] of [...align(items, other), [items.length, other.length]] as const) {
    const [mine, extra] = [range(own, nextOwn), range(theirs, nextTheirs)];
    for (const at of mine) {
      // The same line with another amount: the one in its place, when both have as many here, or one of its name.
      const twin = mine.length === extra.length ? theirs + at - own : null;
      const inPlace = twin !== null && sameName(items[at]!, other[twin]!);
      extra.filter((from) => from === twin || (!inPlace && sameName(items[at]!, other[from]!)))
        .forEach((from) => replace(at, from));
    }
    for (const from of extra) {
      const line = other[from]!;
      const amount = lineTotal(line);
      if (amount === 0 || (amount > 0) !== (gap > 0) || Math.abs(amount) > Math.abs(gap) + ROUNDING) continue;
      if (items.some((item) => sameName(item, line) && !sameLine(item, line))) continue;
      changes.push({ delta: amount, line, from, added: true, at: nextOwn - 1 });
    }
    // The shared line itself: a digit read differently leaves it the same line.
    if (nextOwn < items.length) replace(nextOwn, nextTheirs);
    [own, theirs] = [nextOwn + 1, nextTheirs + 1];
  }
  return changes;
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/**
 * The smallest group of up to `most` changes that closes `gap`; null when none
 * does, or different ones do. Out of many changes some pair or three always
 * come close to any gap, so then only a single one counts.
 */
function onlyFit(changes: readonly Change[], gap: number, most: number): readonly Change[] | null {
  const largest = changes.length > 16 ? 1 : most;
  // Adding one of several identical lines is the same answer, whichever is picked.
  const signature = (group: readonly Change[]) => group
    .map(({ added, at, line }) => `${added ? itemKey(line) : at}|${lineTotal(line)}`).sort().join("\n");
  for (let size = 1; size <= Math.min(largest, changes.length); size++) {
    const fits = combinations(changes, size).filter((group) =>
      Math.abs(group.reduce((sum, { delta }) => sum + delta, 0) - gap) <= ROUNDING
      && new Set(group.map(({ from }) => from)).size === size
      && new Set(group.filter(({ added }) => !added).map(({ at }) => at)).size === group.filter(({ added }) => !added).length);
    const [first] = fits;
    if (first) return fits.every((group) => signature(group) === signature(first)) ? first : null;
  }
  return null;
}

/** Every way to pick `size` of `list`, keeping their order. */
function combinations<T>(list: readonly T[], size: number): T[][] {
  if (size === 0) return [[]];
  return list.flatMap((first, i) => combinations(list.slice(i + 1), size - 1).map((rest) => [first, ...rest]));
}

function withChanges(receipt: ParsedReceipt, changes: readonly Change[], newId: NewId): ParsedReceipt {
  const { items } = receipt;
  const addedAfter = (index: number) => changes
    .filter(({ added, at }) => added && at === index)
    // The repeat of a line this read has is called what this read calls it.
    .map(({ line }) => ({ ...line, name: items.find((own) => sameLine(own, line))?.name ?? line.name, id: newId() }));
  const corrected = (item: ReceiptItem, index: number) => {
    const change = changes.find(({ added, at }) => !added && at === index);
    if (!change) return item;
    const { quantity, price, total } = change.line;
    return { ...item, quantity, price, total };
  };
  return { ...receipt, items: [...addedAfter(-1), ...items.flatMap((item, i) => [corrected(item, i), ...addedAfter(i)])] };
}

/**
 * Which line is which when the two lists are lined up in order: pairs of
 * indexes. Two models agree on amounts far more than on names ("dm papir.
 * kesa" for "dm pap. kesa"), so lines pair up by amount. Among the ways to
 * make the most pairs, the one where more names agree wins: that tells which
 * of two equal amounts in a row is the one missing.
 */
function align(items: Lines, other: Lines): (readonly [own: number, theirs: number])[] {
  const worth = items.map((item) => other.map((candidate) => {
    if (sameLine(item, candidate)) return 1001;
    const [x, y] = [lineTotal(item), lineTotal(candidate)];
    return x !== 0 && y !== 0 && Math.abs(x - y) <= 0.005 ? 1000 : 0;
  }));
  // best[i][j]: what items[i…] and other[j…] can pair up for at most.
  const best = Array.from({ length: items.length + 1 }, () => new Array<number>(other.length + 1).fill(0));
  const paired = (i: number, j: number) => {
    const pair = worth[i]?.[j] ?? 0;
    return pair > 0 ? pair + best[i + 1]![j + 1]! : 0;
  };
  for (let i = items.length - 1; i >= 0; i--) {
    for (let j = other.length - 1; j >= 0; j--) {
      best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, paired(i, j));
    }
  }
  const pairs: (readonly [number, number])[] = [];
  let [i, j] = [0, 0];
  while (i < items.length && j < other.length) {
    if (paired(i, j) > 0 && best[i]![j] === paired(i, j)) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}
