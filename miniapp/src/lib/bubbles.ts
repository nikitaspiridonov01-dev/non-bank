// The field of bubbles a category is picked from: a honeycomb seen through
// a lens. What is in the middle of the view is large; towards the edges
// the bubbles get smaller and move together, so that all of them are in
// sight at once and any of them can be brought to the middle.

export interface Place {
  /** In units of the distance between two neighbours. */
  x: number;
  y: number;
  /** How far from the middle, in rings: the middle is ring 0, the six around it ring 1. */
  ring: number;
}

/** Down and to the right of the middle: where a thumb is, and where a place is taken first among those as far out. */
const TO_THUMB = Math.PI / 4;

/**
 * Places on a honeycomb from its middle outwards. A view is a box and not
 * a hexagon, so they are taken the way a box fills up: first the middle,
 * then the six around it, then row by row and column by column what a
 * view as wide as it is tall still shows, corners last. A hexagon of
 * three rings would leave those corners empty and send its outermost
 * places off the top and bottom of a low view. Of places as far out, the
 * one nearest to the thumb comes first. `ring` is how many steps along
 * the comb a place is from the middle.
 */
export function honeycomb(count: number): Place[] {
  if (count <= 0) return [];
  const reach = Math.ceil(Math.sqrt(count)) + 2;
  const all: { q: number; r: number; turn: number }[] = [];
  for (let r = -reach; r <= reach; r += 1) {
    for (let q = -reach; q <= reach; q += 1) {
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) > reach) continue;
      const off = Math.abs(Math.atan2((r * Math.sqrt(3)) / 2, q + r / 2) - TO_THUMB);
      all.push({ q, r, turn: Math.round((off > Math.PI ? 2 * Math.PI - off : off) * 1e6) });
    }
  }
  // How far out for a box: by its column or its row, whichever is further. Then in a straight line, counted in whole numbers.
  const box = ({ q, r }: { q: number; r: number }) => Math.max(Math.abs(q + r / 2), Math.abs(r));
  const far = ({ q, r }: { q: number; r: number }) => q * q + q * r + r * r;
  all.sort((a, b) => box(a) - box(b) || far(a) - far(b) || a.turn - b.turn);
  return all.slice(0, count).map(({ q, r }) => ({ x: q + r / 2, y: (r * Math.sqrt(3)) / 2, ring: Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) }));
}

/**
 * The places for `count` things and for one more that is not one of them:
 * the way to a new one, which is the last of what is returned. It stands
 * at the end of the field that is furthest down and to the right, where it
 * is found without looking for it; the things themselves take the other
 * places in their order.
 */
export function withSpare(count: number): Place[] {
  const all = honeycomb(count + 1);
  const corner = all.reduce((best, place, i) => (place.x + place.y > all[best]!.x + all[best]!.y + 1e-9 ? i : best), 0);
  return [...all.filter((_, i) => i !== corner), all[corner]!];
}

/**
 * The order in which things take their places: what is used most is in
 * the middle, what is used least at the rim. Things used equally often
 * keep the order they came in, and so does everything while nothing has
 * been used yet.
 */
export function byUse<T extends { id: string }>(items: readonly T[], used: ReadonlyMap<string, number>): T[] {
  return items.map((item, at) => ({ item, at })).sort((a, b) => (used.get(b.item.id) ?? 0) - (used.get(a.item.id) ?? 0) || a.at - b.at).map(({ item }) => item);
}

/**
 * How wide a bubble is at its full size in a view that wide, and how far
 * neighbours are apart. The gap between two is what keeps them from
 * touching where one is much smaller than the other; the width is what
 * lets twenty of them be in sight at once.
 */
export function bubbleSize(width: number): { wide: number; step: number } {
  const wide = Math.round(Math.min(118, Math.max(84, width * 0.28)));
  return { wide, step: wide * 1.15 };
}

export interface Lens {
  /** Half of the view, in pixels: that far from the middle a bubble is at its smallest sideways, and up or down. */
  rx: number;
  ry: number;
}

/** The size of a bubble at the rim, as a part of its size in the middle. */
export const SMALLEST = 0.4;
/** As far as this from the middle, in parts of the way to the rim, a bubble is still at its full size. */
const FULL = 0.1;
/** From here on outwards it is at its smallest. */
const RIM = 1.12;

const smooth = (t: number) => t * t * (3 - 2 * t);
/** How far out a point is: 0 in the middle, 1 at the rim of the view. */
const out = (x: number, y: number, { rx, ry }: Lens) => Math.hypot(x / rx, y / ry);

/** How large a bubble is that far out, as a part of its full size. */
function sizeAt(d: number): number {
  if (d <= FULL) return 1;
  if (d >= RIM) return SMALLEST;
  return SMALLEST + (1 - SMALLEST) * (1 - smooth((d - FULL) / (RIM - FULL)));
}

/**
 * The way from the middle out to `d`, measured in bubbles: each stretch of
 * it counts by the size bubbles have there. Drawn at that distance, a
 * bubble still touches the one before it on the way, however small both
 * have become.
 */
function shrunk(d: number): number {
  if (d <= FULL) return d;
  const span = RIM - FULL;
  const t = Math.min((d - FULL) / span, 1);
  const within = FULL + SMALLEST * span * t + (1 - SMALLEST) * span * (t - (t ** 3 - t ** 4 / 2));
  return d <= RIM ? within : within + (d - RIM) * SMALLEST;
}

/**
 * Where a bubble is drawn and how large, for its place relative to the
 * middle of the view, both in pixels. In the very middle nothing changes.
 */
export function fisheye(x: number, y: number, lens: Lens): { x: number; y: number; scale: number } {
  const d = out(x, y, lens);
  if (d === 0) return { x: 0, y: 0, scale: 1 };
  const pull = shrunk(d) / d;
  return { x: x * pull, y: y * pull, scale: sizeAt(d) };
}

/** The place nearest to a point of the field, both in units of the honeycomb: the bubble that is, or will be, in the middle. */
export function nearest(places: readonly Place[], x: number, y: number): number {
  let best = 0;
  let least = Infinity;
  places.forEach((place, i) => {
    const away = (place.x - x) ** 2 + (place.y - y) ** 2;
    if (away < least) { least = away; best = i; }
  });
  return best;
}
