/**
 * Pictures made of squares that turn into one another. The squares are the
 * same ones all along: when the picture changes, each goes to a place in
 * the new one, and those the new picture has no place for hide on a
 * neighbour until a larger picture needs them again.
 */

/** A picture: rows of letters, one letter for a colour, and a dot where nothing is. */
export type Picture = readonly string[];

/** A place in a picture and what is painted there. */
export interface Spot { x: number; y: number; ink: string }

/**
 * A square: where it stands, whether it is seen there or hides under
 * another one, and when it sets off, from 0 for the first to 1 for the last.
 */
export interface Square extends Spot { shown: boolean; turn: number }

/** The painted places of a picture, row by row. */
export function spots(picture: Picture): Spot[] {
  const found: Spot[] = [];
  picture.forEach((row, y) => [...row].forEach((ink, x) => {
    if (ink !== ".") found.push({ x, y, ink });
  }));
  return found;
}

/**
 * A way to count the places of a picture. The squares of the old picture
 * and the places of the new one are both counted along it and matched, so
 * the picture seems to flow that way: no square crosses the whole of it.
 */
export type Sweep = (spot: { x: number; y: number }, size: number) => number;

export const SWEEPS: readonly Sweep[] = [
  // From the left to the right.
  ({ x, y }, size) => x * size + y,
  // Around the middle, like the hand of a clock.
  ({ x, y }, size) => Math.atan2(y - (size - 1) / 2, x - (size - 1) / 2),
  // From the top down.
  ({ x, y }, size) => y * size + x,
  // Corner to corner.
  ({ x, y }, size) => (x + y) * size + x,
];

/**
 * Where each square goes when the picture becomes `next`. There have to be
 * at least as many squares as the picture has places; the ones left over
 * are spread evenly, each hiding on the place of a square that is seen.
 */
export function turned(now: readonly Square[], next: Picture, sweep: Sweep): Square[] {
  const size = next.length;
  const places = spots(next).sort((a, b) => sweep(a, size) - sweep(b, size));
  if (places.length === 0 || now.length < places.length) throw new Error("fewer squares than the picture has places");
  const order = now.map((_, index) => index).sort((a, b) => sweep(now[a]!, size) - sweep(now[b]!, size) || a - b);
  const placed = new Array<Square>(now.length);
  let last = -1;
  order.forEach((index, count) => {
    const place = Math.floor((count * places.length) / order.length);
    placed[index] = { ...places[place]!, shown: place !== last, turn: order.length > 1 ? count / (order.length - 1) : 0 };
    last = place;
  });
  return placed;
}

/** `count` squares, standing as the first picture. */
export function begun(first: Picture, count: number): Square[] {
  const middle = (first.length - 1) / 2;
  const heap = Array.from({ length: count }, (): Square => ({ x: middle, y: middle, ink: ".", shown: false, turn: 0 }));
  return turned(heap, first, SWEEPS[0]!);
}
