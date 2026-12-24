// The blocks people stand on in the card of a split.

/**
 * How large a share is written on its block, in pixels: as large as the
 * block is wide enough for. A long sum, or a block among many, gets
 * smaller letters instead of being cut off at the block's edges.
 */
export function sumSize(text: string, count: number): number {
  // Up to three blocks are 92 wide, four share the width of a phone, more are as narrow as a block gets.
  const room = count > 4 ? 60 : count > 3 ? 72 : 84;
  // A letter of the sum is a little over half as wide as it is tall.
  return Math.max(9.5, Math.min(14, Math.floor((room / (text.length * 0.58)) * 2) / 2));
}

/**
 * How the marks over the cats that paid are written: "paid" and the amount
 * on one line while the longest of them fits over its block that way, the
 * amount under the word where it doesn't. All the marks of a split are
 * written the same way and at one size, that of the amount, in pixels.
 */
export function paidMark(sums: readonly string[], count: number): { size: number; stacked: boolean } {
  // A mark may be as wide as its block and the gap beside it, less its own edges.
  const room = count > 4 ? 58 : count > 3 ? 76 : 84;
  const longest = Math.max(1, ...sums.map((sum) => sum.length));
  const fit = (letters: number) => Math.min(12, Math.floor((room / (letters * 0.58)) * 2) / 2);
  // The word, a space, the amount.
  const line = fit(PAID_LETTERS + 1 + longest);
  if (line >= 10) return { size: line, stacked: false };
  return { size: Math.max(9, fit(longest)), stacked: true };
}
/** How many letters the word before the amount has: "paid". */
const PAID_LETTERS = 4;

/**
 * How large someone's share is written in the head of their part, in
 * pixels: at its full size while it is short, smaller for a long one, so
 * that the name beside it keeps its room on a phone.
 */
export function shareSize(text: string): number {
  return text.length > 13 ? 18 : text.length > 11 ? 20 : text.length > 9 ? 22 : 24;
}
