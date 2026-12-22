// What the three numbers of a receipt line say about each other.

import type { ParsedReceipt, ParsedReceiptItem } from "./types.ts";

/**
 * Whether a line's quantity × unit price isn't its total. A model that copied
 * all three from the paper is then wrong about one of them, most often the
 * total: "329,99  2  659,98" read as 329.99.
 */
export function contradictsItself({ quantity, price, total }: ParsedReceiptItem): boolean {
  if (quantity === null || price === null || total === null || quantity <= 0 || price === 0 || total === 0) return false;
  // Half a cent per piece in a price that was worked out by dividing, and half
  // a gram in a weight.
  const rounding = 0.02 + quantity * 0.006 + (Number.isInteger(quantity) ? 0 : Math.abs(price) * 0.0006);
  return Math.abs(quantity * price - total) > rounding;
}

/**
 * The receipt with its contradictory lines taken from another model's read of
 * the same photo, where that read has the line and is clear about it: the
 * same unit price, or the same total, and three numbers that agree.
 */
export function settledBy(receipt: ParsedReceipt, other: ParsedReceipt): ParsedReceipt {
  const clear = other.items.filter((item) => item.quantity !== null && item.price !== null && item.total !== null && !contradictsItself(item));
  const items = receipt.items.map((line) => {
    if (!contradictsItself(line)) return line;
    const same = clear.filter((item) => near(item.price!, line.price!) || near(item.total!, line.total!));
    const named = same.filter((item) => nameKey(item.name) === nameKey(line.name));
    const [found, ...more] = named.length > 0 ? named : same;
    // Two lines that differ are no answer.
    if (!found || more.some((item) => item.quantity !== found.quantity || item.total !== found.total)) return line;
    return { ...line, quantity: found.quantity, price: found.price, total: found.total };
  });
  return { ...receipt, items };
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.005;
const nameKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
