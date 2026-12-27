// The field of bubbles a category is picked from. A bubble is as large as
// what it stands for is used often; the one used most is in the middle, and
// the others fill the view around it, all of them in sight at once and as
// large as there is room for. Once the field is moved it is seen through a
// lens: towards the edges the bubbles get a little smaller and move
// together, and whatever is brought to the middle grows until it can be
// read, and makes the others give way.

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
 * places off the top and bottom of a low view. In one that is `tall` times
 * as high as it is wide there are as many times more rows. Of places as
 * far out, the one nearest to the thumb comes first. `ring` is how many
 * steps along the comb a place is from the middle.
 */
export function honeycomb(count: number, tall = 1): Place[] {
  if (count <= 0) return [];
  const reach = Math.ceil(Math.sqrt(count * tall)) + 2;
  const all: { q: number; r: number; turn: number }[] = [];
  for (let r = -reach; r <= reach; r += 1) {
    for (let q = -reach; q <= reach; q += 1) {
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) > reach) continue;
      const off = Math.abs(Math.atan2((r * Math.sqrt(3)) / 2, q + r / 2) - TO_THUMB);
      all.push({ q, r, turn: Math.round((off > Math.PI ? 2 * Math.PI - off : off) * 1e6) });
    }
  }
  // How far out for a box: by its column or its row, whichever is further. Then in a straight line, counted in whole numbers.
  const box = ({ q, r }: { q: number; r: number }) => Math.max(Math.abs(q + r / 2), Math.abs(r) / tall);
  const far = ({ q, r }: { q: number; r: number }) => q * q + q * r + r * r;
  all.sort((a, b) => box(a) - box(b) || far(a) - far(b) || a.turn - b.turn);
  return all.slice(0, count).map(({ q, r }) => ({ x: q + r / 2, y: (r * Math.sqrt(3)) / 2, ring: Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) }));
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

/** The width of a bubble nobody ever needs next to that of the one needed most. */
const LEAST = 0.36;
/** And next to the width they would all have if they were used equally often: with most of them needed about as much, the few that aren't would be the only ones too small to be read. */
const EVEN = 0.8;
/** So many uses are taken for granted: with one expense written down there is hardly a difference yet, with fifty there is. */
const EARLY = 1;

/** How wide the bubble of each is, next to the widest: its surface goes by how often it is used. */
export function weigh(uses: readonly number[]): number[] {
  const most = Math.max(0, ...uses);
  for (let least = LEAST; ; least += 0.02) {
    const parts = uses.map((times) => least + (1 - least) * Math.sqrt((times + EARLY) / (most + EARLY)));
    const equal = Math.sqrt(parts.reduce((sum, part) => sum + part * part, 0) / parts.length);
    if (least > 0.9 || Math.min(...parts) >= EVEN * equal) return parts;
  }
}

export interface Lens {
  /** Half of the view, in pixels: that far from the middle a bubble is at its smallest sideways, and up or down. */
  rx: number;
  ry: number;
}

/** The size of a bubble at the rim of a field that is moved, as a part of its size in the middle. */
export const SMALLEST = 0.7;
/** As far as this from the middle, in parts of the way to the rim, a bubble is still at its full size. */
const FULL = 0.1;
/** From here on outwards it is at its smallest. */
const RIM = 1.12;

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Where a bubble is drawn and how large, for its place relative to the
 * middle of the view, both in pixels, through a lens that makes those at
 * the rim that small. In the very middle nothing changes. The way out to
 * a place is measured in bubbles: each stretch of it counts by the size
 * bubbles have there, so that one still touches the one before it on the
 * way, however small both have become.
 */
export function fisheye(x: number, y: number, { rx, ry }: Lens, smallest = SMALLEST): { x: number; y: number; scale: number } {
  // How far out it is: 0 in the middle, 1 at the rim of the view.
  const d = Math.hypot(x / rx, y / ry);
  if (d <= FULL) return { x, y, scale: 1 };
  const span = RIM - FULL;
  const t = Math.min((d - FULL) / span, 1);
  const within = FULL + smallest * span * t + (1 - smallest) * span * (t - (t ** 3 - t ** 4 / 2));
  const pull = (within + Math.max(0, d - RIM) * smallest) / d;
  return { x: x * pull, y: y * pull, scale: 1 - (1 - smallest) * smooth(t) };
}

/** A bubble of the field: where its middle is, and half of its width at full size, in pixels. */
export interface Spot {
  x: number;
  y: number;
  r: number;
}

export interface Field {
  /** How wide the widest of them is. */
  wide: number;
  spots: readonly Spot[];
  lens: Lens;
  /** There are more of them than the view holds: the lens is over them from the start. */
  over: boolean;
}

/** The air between two bubbles and between them and the sides of the view, in pixels; and how wide the way to a new one is. */
const [AIR, SIDE, NEW] = [6, 6, 48];
/** No bubble is wider than this, in pixels, however much room there is. */
const WIDEST = 128;
/** Used equally often, they are all in sight for as long as each is at least that wide, in pixels. Where there are more of them than that they are as wide as `ROOMY`, and the ones furthest out wait outside. */
const [TIGHT, ROOMY] = [44, 62];
/** The part of a view that bubbles cover when they fill it. */
const COVER = 0.55;

/**
 * Moves bubbles apart where it is tightest, round after round, and tells
 * how wide the widest can be then with none of them touching another or
 * reaching past the sides. `parts` are their widths next to that one; one
 * that is 0 has a width of its own, that of the way to a new one. The
 * first keeps the middle. What they are pushed by is a size a little
 * larger than fits, `more` of it at first and hardly any in the end. Once
 * they are as large as they may be they close up around the first.
 */
function spread(spots: Spot[], parts: readonly number[], { rx, ry }: Lens, rounds: number, more: number): number {
  const own = parts.map((part) => (part === 0 ? NEW / 2 : 0));
  let [best, wide, kept] = [0, 0, spots.map((spot) => ({ ...spot }))];
  for (let round = 0; round <= rounds; round += 1) {
    let now = WIDEST;
    spots.forEach((a, i) => {
      if (parts[i]! > 0) now = Math.min(now, (2 * Math.min(rx - Math.abs(a.x), ry - Math.abs(a.y))) / parts[i]!);
      for (let j = i + 1; j < spots.length; j += 1) {
        const b = spots[j]!;
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        now = Math.min(now, (2 * (Math.sqrt(dx * dx + dy * dy) - AIR - own[i]! - own[j]!)) / (parts[i]! + parts[j]!));
      }
    });
    if (now >= best) { best = now; kept = spots.map((spot) => ({ ...spot })); }
    const left = 1 - round / rounds;
    wide = Math.max(20, wide + (Math.max(now, best * 0.97) - wide) * (round === 0 ? 1 : 0.3));
    const pushed = Math.min(WIDEST, wide * (1 + more * left));
    const inwards = pushed === WIDEST ? 1 - 0.03 * left : 1;
    spots.forEach((spot, i) => { spot.r = (parts[i]! * pushed) / 2 + own[i]!; spot.x *= inwards; spot.y *= inwards; });
    spots.forEach((a, i) => {
      for (let j = i + 1; j < spots.length; j += 1) {
        const b = spots[j]!;
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        // A hair more than the air there has to be: what comes ever closer to it would never be there.
        const [need, far] = [a.r + b.r + AIR + 0.4, Math.sqrt(dx * dx + dy * dy) || 1e-6];
        if (far >= need) continue;
        const push = (need - far) / far / 2;
        // The lighter of the two gives way more.
        const mine = i === 0 ? 0 : b.r / (a.r + b.r);
        a.x -= dx * push * mine;
        a.y -= dy * push * mine;
        b.x += dx * push * (1 - mine);
        b.y += dy * push * (1 - mine);
      }
      const [w, h] = [rx - a.r, ry - a.r];
      a.x = Math.max(-w, Math.min(w, a.x));
      a.y = Math.max(-h, Math.min(h, a.y));
    });
  }
  kept.forEach((spot, i) => Object.assign(spots[i]!, spot, { r: (parts[i]! * best) / 2 + own[i]! }));
  return best;
}

/**
 * The field for things used that often, most first, in a view of that
 * size: the first in the middle, the others around it, and after them the
 * way to a new one, always down and to the right, where a thumb is.
 *
 * They take their places first and their sizes after that. The places
 * come from a honeycomb whose bubbles grow until they fill the view, with
 * the sizes such a field usually has: for as many bubbles they are the
 * same whatever has been used. From there they only make room for each
 * other. So one more use makes a bubble a little larger and moves the
 * others by a few pixels, and nobody has to look for theirs anew.
 */
export function arrange(uses: readonly number[], view: Lens): Field {
  // A view much taller than wide would leave the bubbles above and below as large as the one in the middle.
  const lens = { rx: view.rx, ry: Math.min(view.ry, view.rx * 1.5) };
  if (uses.length === 0) return { wide: WIDEST, spots: [{ x: 0, y: 0, r: 35 }], lens, over: false };
  const count = uses.length + 1;
  const equal = Math.sqrt((16 * (view.rx - SIDE) * (view.ry - SIDE) * COVER) / (count * Math.PI));
  const more = equal < TIGHT ? ROOMY / equal : 1;
  const box = { rx: (view.rx - SIDE) * more, ry: (view.ry - SIDE) * more };

  const comb = honeycomb(count, Math.max(1, box.ry / box.rx));
  const [across, down] = [Math.max(1, ...comb.map(({ x }) => Math.abs(x))), Math.max(1, ...comb.map(({ y }) => Math.abs(y)))];
  // The way to a new one has the place furthest down and to the right, of those in sight.
  const last = comb.reduce((far, { x, y }, i) => (x + y > comb[far]!.x + comb[far]!.y + 1e-6 && x * more < 1.01 * across && y * more < 1.01 * down ? i : far), 0);
  const places = [...comb.filter((_, i) => i !== last), comb[last]!];
  // Bubbles in a straight row would only press on each other and never give way: each begins a little off its place.
  const spots = places.map(({ x, y }, i): Spot => ({ x: (0.7 * box.rx * x) / across + (i && 3 * Math.cos(2.4 * i)), y: (0.7 * box.ry * y) / down + (i && 3 * Math.sin(2.4 * i)), r: 0 }));
  spread(spots, [...uses.map((_, i) => 0.6 + 0.4 / Math.sqrt(1 + i)), 0], box, 160, 0.25);
  const wide = spread(spots, [...weigh(uses), 0], box, 90, 0.04);
  return { wide, spots, lens, over: more > 1 };
}

/** What is in the middle is at least this wide, next to the widest and in pixels: wide enough for its name. */
const [READ, ENOUGH] = [0.84, 92];
/** Up to this far from the middle, in widths of the widest, a bubble grows for being near it. */
const NEAR = 0.62;
/** Moved this far, in pixels, the field has the whole of the lens over it. */
const BEND = 60;

/**
 * Where each bubble is drawn and how large, with that point of the field
 * in the middle of the view. A small one that comes there grows, and every
 * other one steps back from it by as much as it has grown: two that
 * didn't overlap still don't.
 */
export function look({ spots, wide, lens, over }: Field, at: { x: number; y: number }): Spot[] {
  const smallest = 1 - (1 - SMALLEST) * (over ? 1 : Math.min(1, Math.hypot(at.x, at.y) / BEND));
  const grown: { i: number; by: number }[] = [];
  spots.forEach(({ x, y, r }, i) => {
    const more = Math.min(READ * wide, ENOUGH) / 2 - r;
    const near = Math.hypot(x - at.x, y - at.y) / (NEAR * wide);
    if (more > 0 && near < 1) grown.push({ i, by: more * (1 - smooth(near)) });
  });
  return spots.map((spot, i) => {
    let { x, y, r } = spot;
    for (const { i: other, by } of grown) {
      if (other === i) { r += by; continue; }
      const [dx, dy] = [spot.x - spots[other]!.x, spot.y - spots[other]!.y];
      const far = Math.hypot(dx, dy) || 1;
      x += (dx / far) * by;
      y += (dy / far) * by;
    }
    const drawn = fisheye(x - at.x, y - at.y, lens, smallest);
    return { x: drawn.x, y: drawn.y, r: r * drawn.scale };
  });
}

/** The one nearest to a point of the field: the bubble that is, or will be, in the middle. */
export function nearest(spots: readonly { x: number; y: number }[], x: number, y: number): number {
  let best = 0;
  let least = Infinity;
  spots.forEach((spot, i) => {
    const away = (spot.x - x) ** 2 + (spot.y - y) ** 2;
    if (away < least) { least = away; best = i; }
  });
  return best;
}
