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
