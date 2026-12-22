// What another read of the same receipt is good for when the first one's items
// don't add up: it may replace it, give it the right total, or have the line
// it lacks.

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
 * `receipt` with the lines it missed put back from another read of it, or
 * null when that doesn't make it add up. A model now and then skips a line,
 * most readily the second of two identical ones; another read usually has it
 * but is off somewhere else, so neither can replace the other.
 *
 * A wrong line that happens to fit would hide a misread, so this is narrow:
 * both reads agree on the total, a line only counts if this read has nothing
 * for it (not even the same name at another price), at most three go in, and
 * no other choice fits as well.
 */
export function repaired(
  receipt: ParsedReceipt,
  other: ParsedReceipt,
  newId: NewId = newItemId,
): ParsedReceipt | null {
  const { items, totalAmount: total } = receipt;
  if (total === null || total <= 0 || items.length === 0) return null;
  const otherTotal = other.totalAmount ?? 0;
  if (otherTotal > 0 && Math.abs(otherTotal - total) > ROUNDING) return null;
  const gap = total - itemsTotal(items);
  if (Math.abs(gap) <= ROUNDING) return null;

  const extras = missingLines(items, other.items).filter(({ item }) => {
    const amount = lineTotal(item);
    if (amount === 0 || (amount > 0) !== (gap > 0) || Math.abs(amount) > Math.abs(gap) + ROUNDING) return false;
    return !items.some((own) => sameName(own, item) && !sameLine(own, item));
  });
  if (extras.length > 12) return null;
  const chosen = onlyFit(extras, gap);
  if (chosen === null) return null;

  const after = (index: number) => chosen
    .filter((extra) => extra.after === index)
    // The repeat of a line this read has is written the way this read wrote it.
    .map(({ item }) => ({ ...(items.find((own) => sameLine(own, item)) ?? item), id: newId() }));
  return { ...receipt, items: [...after(-1), ...items.flatMap((item, i) => [item, ...after(i)])] };
}

export interface MissingLine {
  readonly item: ReceiptItem;
  /** Index of the line it comes after; -1 when it is above them all. */
  readonly after: number;
}

/** The smallest group of up to three lines that closes `gap`; null when none does, or different ones do. */
function onlyFit(extras: readonly MissingLine[], gap: number): readonly MissingLine[] | null {
  // Identical lines are the same answer, whichever of them is picked.
  const signature = (lines: readonly MissingLine[]) =>
    lines.map(({ item }) => `${itemKey(item)}|${lineTotal(item)}`).sort().join("\n");
  for (let size = 1; size <= Math.min(3, extras.length); size++) {
    const fits = combinations(extras, size).filter((lines) =>
      Math.abs(itemsTotal(lines.map(({ item }) => item)) - gap) <= ROUNDING);
    const [first] = fits;
    if (first) return fits.every((lines) => signature(lines) === signature(first)) ? first : null;
  }
  return null;
}

/** Every way to pick `size` of `list`, keeping their order. */
function combinations<T>(list: readonly T[], size: number): T[][] {
  if (size === 0) return [[]];
  return list.flatMap((first, i) => combinations(list.slice(i + 1), size - 1).map((rest) => [first, ...rest]));
}

/**
 * Lines of `other` that `items` has nothing for, when the two lists are lined
 * up in order. Two models agree on amounts far more than on names ("dm papir.
 * kesa" for "dm pap. kesa"), so lines pair up by amount. Among the ways to
 * make the most pairs, the one where more names agree wins: that tells which
 * of two equal amounts in a row is the one missing.
 */
export function missingLines(items: Lines, other: Lines): MissingLine[] {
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
  const missing: MissingLine[] = [];
  let i = 0;
  let j = 0;
  while (j < other.length) {
    if (paired(i, j) > 0 && best[i]![j] === paired(i, j)) {
      i += 1;
      j += 1;
    } else if (i < items.length && best[i + 1]![j]! >= best[i]![j + 1]!) {
      i += 1;
    } else {
      missing.push({ item: other[j]!, after: i - 1 });
      j += 1;
    }
  }
  return missing;
}
