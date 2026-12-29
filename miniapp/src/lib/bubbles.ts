// The field of bubbles a category is picked from. A bubble is as large as
// what it stands for is used often; the one used most is in the middle, and
// the others are around it, the nearer the more they are used. All of them
// are large enough for a finger and a name: where there are more than the
// view has room for, those used least wait past its upper and lower edge.
// The field is moved with a finger, and is seen through a lens then:
// towards the edges the bubbles get a little smaller and move together, and
// whatever is brought to the middle grows until it can be read, and makes
// the others give way.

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

/** The width of a bubble nobody ever needs next to that of the one needed most. */
const LEAST = 0.5;
/** And next to the width they would all have if they were used equally often: what is needed often is larger, and what isn't is not small for it. */
const EVEN = 0.88;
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
export const SMALLEST = 0.86;
/** As far as this from the middle, in parts of the way to the rim, a bubble is still at its full size. */
const FULL = 0.4;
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

/** With more kinds than that one of the bubbles is a way to look one up by its name. */
export const MANY = 12;
/** The air between two bubbles and between them and the sides of the view, in pixels; and how wide those are that are no kind but lead somewhere else: to a new one, to one looked up. */
const [AIR, SIDE, WAY] = [5, 5, 54];
/** No bubble is wider than this, in pixels, however much room there is. */
export const WIDEST = 128;
/** Used equally often, so many of them would stand side by side in the view, but none would be narrower or wider than that, in pixels. */
const [ABREAST, NARROW, BROAD] = [4.4, 72, 98];
/** The part of a field that bubbles cover when they fill it. */
const COVER = 0.67;
/** Two that have more than the air between them, but no more than so many pixels of it, still push each other a little, by such a part of what is missing: all of them come to stand about as far from each other. */
const [SOFT, EASE] = [24, 0.2];

/**
 * Moves bubbles apart where it is tightest, round after round, and tells
 * how wide the widest can be then with none of them touching another or
 * reaching past the sides of the field. `parts` are their widths next to
 * that one; one that is 0 leads somewhere else: it has a width of its own,
 * and stays in the `view`, however far the field goes on. The first keeps
 * the middle. What they are pushed by is a size a little larger than fits,
 * `more` of it at first and hardly any in the end. Once they are as large
 * as they may be they close up around the first.
 */
function spread(spots: Spot[], parts: readonly number[], { rx, ry }: Lens, view: Lens, rounds: number, more: number): number {
  const own = parts.map((part) => (part === 0 ? WAY / 2 : 0));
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
        if (far >= need + SOFT) continue;
        const push = (Math.max(0, need - far) + EASE * left * (need + SOFT - far)) / far / 2;
        // The lighter of the two gives way more.
        const mine = i === 0 ? 0 : b.r / (a.r + b.r);
        a.x -= dx * push * mine;
        a.y -= dy * push * mine;
        b.x += dx * push * (1 - mine);
        b.y += dy * push * (1 - mine);
      }
      const [w, h] = parts[i] === 0 ? [Math.min(rx, view.rx - SIDE) - a.r, Math.min(ry, view.ry - SIDE) - a.r] : [rx - a.r, ry - a.r];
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
 * `ways` that lead somewhere else. The last of these is always down and to
 * the right, where a thumb is, and one before it down and to the left.
 *
 * They take their places first and their sizes after that. The places
 * come from a honeycomb whose bubbles grow until they fill the field, with
 * the sizes such a field usually has: for as many bubbles they are the
 * same whatever has been used. From there they only make room for each
 * other. So one more use makes a bubble a little larger and moves the
 * others by a few pixels, and nobody has to look for theirs anew.
 *
 * What doesn't fit goes on up and down, never sideways: no name is cut at
 * the sides, and a finger knows which way there is more.
 *
 * `seen` is what is seen of it, where that is another view than the one
 * they take their places for: they keep them, and only the lens is another.
 */
export function arrange(uses: readonly number[], view: Lens, ways = 1, seen = view): Field {
  const lens = { rx: seen.rx, ry: Math.min(seen.ry, seen.rx * 1.5) };
  const told = [view.rx, view.ry, ways, ...uses].join();
  if (last?.told !== told) last = { told, ...pack(uses, view, ways) };
  const { wide, spots, ry } = last;
  return { wide, spots, lens, over: ry > seen.ry - SIDE };
}

/** The field that was asked for last. It is asked for again as soon as less of it is seen, or all of it is back: it isn't put together a second time for that. */
let last: ({ told: string } & Packed) | null = null;
/** A field put together: how wide the widest is, where all of them are, and half of how tall all of it is. */
interface Packed { wide: number; spots: readonly Spot[]; ry: number }
function pack(uses: readonly number[], view: Lens, ways: number): Packed {
  if (uses.length === 0) return { wide: WIDEST, spots: Array.from({ length: ways }, (_, i) => ({ x: 0, y: i * (ENOUGH + AIR), r: ENOUGH / 2 })), ry: 0 };
  const count = uses.length + ways;
  const usual = Math.max(NARROW, Math.min(BROAD, (2 * view.rx) / ABREAST));
  const room = ((uses.length * usual * usual + ways * WAY * WAY) * Math.PI) / 4 / COVER;
  const more = Math.max(1, room / (4 * (view.rx - SIDE) * (view.ry - SIDE)));
  const box = { rx: view.rx - SIDE, ry: (view.ry - SIDE) * more };
  const comb = honeycomb(count, Math.max(1, box.ry / box.rx));
  const [across, down] = [Math.max(1, ...comb.map(({ x }) => Math.abs(x))), Math.max(1, ...comb.map(({ y }) => Math.abs(y)))];
  /** How far out in the view a place is going to be, about: 1 is at its very edge. */
  const out = ({ x, y }: Place) => Math.max((Math.abs(x) / across) * (box.rx / view.rx), (Math.abs(y) / down) * (box.ry / view.ry));
  // The places are given out from the middle of the view, not of the field: what is used more is in sight.
  const near = comb.map((place, i) => ({ place, i })).sort((a, b) => out(a.place) - out(b.place) || a.i - b.i).map(({ place }) => place);
  // The ways are in sight as well, furthest down on their side. A low view has no whole row under the middle one: there they take their places from the row that is half out of it, and are kept in.
  const taken: number[] = [];
  for (let way = 0; way < ways; way += 1) {
    const side = way === ways - 1 ? 1 : -1;
    let far = -1;
    for (const within of [1.01, 1.4]) {
      if (far >= 0 && near[far]!.y > 0) break;
      near.forEach((place, i) => {
        if (i === 0 || taken.includes(i) || out(place) > within) return;
        if (far < 0 || side * place.x + place.y > side * near[far]!.x + near[far]!.y + 1e-6) far = i;
      });
    }
    taken.push(far < 0 ? count - 1 - way : far);
  }
  const places = [...near.filter((_, i) => !taken.includes(i)), ...taken.map((i) => near[i]!)];
  // Bubbles in a straight row would only press on each other and never give way: each begins a little off its place.
  const spots = places.map(({ x, y }, i): Spot => ({ x: (0.7 * box.rx * x) / across + (i && 3 * Math.cos(2.4 * i)), y: (0.7 * box.ry * y) / down + (i && 3 * Math.sin(2.4 * i)), r: 0 }));
  const own = Array<number>(ways).fill(0);
  spread(spots, [...uses.map((_, i) => 0.6 + 0.4 / Math.sqrt(1 + i)), ...own], box, view, 160, 0.4);
  const wide = spread(spots, [...weigh(uses), ...own], box, view, 90, 0.1);
  return { wide, spots, ry: box.ry };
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
