import { type Confidence, ROUNDING } from "./total.ts";

export type ReceiptWarning = "pricesDontAddUp" | "doubleCheck";

/**
 * What the review screen has to warn about. `itemsTotal` is the sum of the
 * items as they are now, after any edits.
 *
 * The gap comes before the confidence: a line of 22.50 missing from a receipt
 * of 10 071.00 is well inside the 1 % that still counts as a confident read.
 */
export function receiptWarning(
  confidence: Confidence,
  itemsTotal: number,
  totalAmount: number | null,
): ReceiptWarning | null {
  const total = totalAmount ?? 0;
  if (total > 0 && Math.abs(itemsTotal - total) > ROUNDING) return "pricesDontAddUp";
  return confidence === "high" ? null : "doubleCheck";
}
