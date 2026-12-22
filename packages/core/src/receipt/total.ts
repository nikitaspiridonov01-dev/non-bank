// The printed total as a check on the items. The register prints it as the
// sum of its lines, so items that miss it by more than a few cents were
// misread, or one of them is missing.

import { type ParsedReceipt, itemsTotal } from "./items.ts";

/**
 * How far off the total items may be and still add up to it: rounding on the
 * receipt itself. Beyond this a receipt is read again, and the review warns.
 */
export const ROUNDING = 0.05;

/** How far off they may be for the read to be trusted as a whole: 1 %, or 0.50 on a small receipt. */
export const tolerance = (total: number): number => Math.max(total * 0.01, 0.5);

/** "high": the items match the printed total, or there is none. "medium": they don't, someone has to look. */
export type Confidence = "high" | "medium";

/** How far the items are from the printed total; infinitely far when there is none. */
export function totalGap({ items, totalAmount }: ParsedReceipt): number {
  if (totalAmount === null || totalAmount <= 0) return Infinity;
  return Math.abs(itemsTotal(items) - totalAmount);
}

/** The items match the total within `tolerance`. Without a total there is nothing to miss. */
export function totalsMatch(receipt: ParsedReceipt): boolean {
  const gap = totalGap(receipt);
  return gap === Infinity || gap <= tolerance(receipt.totalAmount!);
}

/** There is a total and the items don't add up to it. */
export function missesTotal(receipt: ParsedReceipt): boolean {
  const gap = totalGap(receipt);
  return gap !== Infinity && gap > ROUNDING;
}

/** A tie goes to `other`. */
export const closerToTotal = (candidate: ParsedReceipt, other: ParsedReceipt): boolean =>
  totalGap(candidate) < totalGap(other);
