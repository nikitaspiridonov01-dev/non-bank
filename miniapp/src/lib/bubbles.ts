// The field of bubbles a category is picked from. A bubble is as large as
// what it stands for is used often; the one used most is in the middle, and
// the others close up around it. They are seen through a lens: towards the
// edges they get a little smaller and move together, so that all of them
// are in sight at once, and whatever is brought to the middle grows until
// it can be read, and makes the others give way.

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

/** The width of a bubble nobody ever needs next to that of the one needed most; and what it may become where the view has no room for such a difference. */
const [LEAST, EVENER] = [0.44, 0.62];
/** So many uses are taken for granted: with one expense written down there is hardly a difference yet, with fifty there is. */
const EARLY = 1;

/** How wide the bubble of each is, next to the widest: its surface goes by how often it is used. */
export function weigh(uses: readonly number[], least = LEAST): number[] {
  const most = Math.max(0, ...uses);
  return uses.map((times) => least + (1 - least) * Math.sqrt((times + EARLY) / (most + EARLY)));
}

export interface Lens {
  /** Half of the view, in pixels: that far from the middle a bubble is at its smallest sideways, and up or down. */
  rx: number;
  ry: number;
}

/** The size of a bubble at the rim, as a part of its size in the middle. */
export const SMALLEST = 0.66;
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

/** The way back: how far out in the field a point is that is drawn that far out. */
function unshrunk(drawn: number): number {
  let [low, high] = [0, drawn / SMALLEST];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (shrunk(middle) < drawn) low = middle; else high = middle;
  }
  return (low + high) / 2;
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
  /** How far out each stands, in rings of the honeycomb: the order they come in. */
  rings: readonly number[];
  lens: Lens;
}

/** The air between two neighbours, as a part of the widest bubble. */
const AIR = 0.08;
/** No bubble is wider than this, in pixels, however much room there is; and none is made so small that a finger misses it. */
const [WIDEST, TOUCH] = [128, 40];
/** How wide the way to a new one is where it stands, in pixels. */
const NEW = 46;
/** The air between the bubbles and the sides of the view; the way to a new one keeps a little further away from its corner, which on a phone is round. */
const [SIDE, CORNER] = [4, 14];
/** Between straight to the right and straight down: from here to here the way to a new one is under a thumb. What is off the middle of that counts as so many pixels further away. */
const [FLAT, STEEP, OFF] = [Math.PI / 7, (Math.PI * 5) / 14, 60];

/**
 * Where the way to a new one closes up to the others, down and to the
 * right of the middle: as near to it as it gets without touching any,
 * most often into the gap between two of the outer ones. No further out
 * than the corner of the view, and nowhere when it isn't clear of them
 * before that.
 */
function besides(spots: readonly Spot[], air: number, view: Lens, lens: Lens): Spot | null {
  let best: Spot | null = null;
  let least = Infinity;
  for (let turn = FLAT; turn <= STEEP; turn += Math.PI / 180) {
    const [across, down] = [Math.cos(turn), Math.sin(turn)];
    let [far, r] = [0, 0];
    // The further out, the larger it has to be to be seen at its size, and the larger it is, the further out it is clear: a few turns, and both hold.
    for (let i = 0; i < 6; i += 1) {
      r = NEW / 2 / sizeAt(out(far * across, far * down, lens));
      // Along this line it is clear of a bubble from the far side of it on.
      far = Math.max(0, ...spots.map((one) => {
        const along = one.x * across + one.y * down;
        const need = one.r + r + air;
        const rest = need * need - (one.x * one.x + one.y * one.y - along * along);
        return rest > 0 ? along + Math.sqrt(rest) : 0;
      }));
    }
    const seen = fisheye(far * across, far * down, lens);
    const cost = Math.hypot(seen.x, seen.y) + OFF * Math.abs(turn - TO_THUMB);
    if (seen.x + NEW / 2 > view.rx - CORNER || seen.y + NEW / 2 > view.ry - CORNER || cost >= least) continue;
    least = cost;
    best = { x: far * across, y: far * down, r };
  }
  return best;
}

/** Pushes apart whatever is closer than it should be. The first stays where it is, and so does the last where it is said to; the others go around them. */
function apart(spots: Spot[], air: number, strength: number, last = false): void {
  const end = last ? spots.length - 1 : -1;
  for (let i = 0; i < spots.length; i += 1) {
    const a = spots[i]!;
    for (let j = i + 1; j < spots.length; j += 1) {
      const b = spots[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const need = a.r + b.r + air;
      const square = dx * dx + dy * dy;
      if (square >= need * need || (i === 0 && j === end)) continue;
      const far = Math.sqrt(square) || 1e-6;
      const push = ((need - far) / far) * strength;
      // The lighter of the two gives way more.
      const mine = i === 0 ? 0 : j === end ? 1 : b.r / (a.r + b.r);
      a.x -= dx * push * mine;
      a.y -= dy * push * mine;
      b.x += dx * push * (1 - mine);
      b.y += dy * push * (1 - mine);
    }
  }
}

/** Bubbles of these widths, first in the middle, closed up around it: all in widths of the widest. */
function pack(parts: readonly number[], places: readonly Place[], lens: Lens): Spot[] {
  const spots: Spot[] = parts.map((part, i) => ({ x: places[i]!.x * 1.15, y: places[i]!.y * 1.15, r: part / 2 }));
  // The view is not round: the way out to its nearer side is the shorter one.
  const [acrossPull, downPull] = [Math.min(1, lens.ry / lens.rx), Math.min(1, lens.rx / lens.ry)];
  for (let turn = 0; turn < 140; turn += 1) {
    const pull = 0.03 * (1 - turn / 175);
    spots.forEach((spot, i) => {
      if (i === 0) return;
      spot.x *= 1 - pull * acrossPull;
      spot.y *= 1 - pull * downPull;
    });
    apart(spots, AIR, 0.5);
    apart(spots, AIR, 0.5);
  }
  for (let turn = 0; turn < 40; turn += 1) apart(spots, AIR, 0.6);
  return spots;
}

/**
 * The field for things used that often, most first, in a view of that
 * size. They start on the places of a honeycomb and close up around the
 * first: each is drawn to the middle and pushed off by its neighbours. A
 * little more use makes a bubble a little larger and moves the others a
 * little, so nobody has to look for theirs anew. All are as large as they
 * can be with every one of them in sight, and where some would be too
 * small for a finger then, the largest give way to them. Only where there
 * are too many for that as well the ones furthest out wait outside. After
 * them comes the way to a new one: it closes up to them like any other,
 * always on the side where a thumb is. In the corner of the view it stood
 * all by itself wherever they didn't fill it.
 */
export function arrange(uses: readonly number[], view: Lens): Field {
  // A view much taller than wide would leave the bubbles above and below as large as the one in the middle.
  const lens = { rx: view.rx, ry: Math.min(view.ry, view.rx * 1.5) };
  const places = honeycomb(uses.length, Math.max(1, lens.ry / lens.rx));
  const seen = (spot: Spot) => { const { x, y, scale } = fisheye(spot.x, spot.y, lens); return { x, y, r: spot.r * scale }; };
  /** The bubbles with that difference between them: where each is, how wide the widest can be with all of them in sight, and how wide the smallest is then. */
  const fill = (least: number) => {
    const parts = weigh(uses, least);
    const packed = pack(parts, places, lens);
    const sized = (wide: number): Spot[] => packed.map(({ x, y, r }) => ({ x: x * wide, y: y * wide, r: r * wide }));
    let [low, high] = [0, WIDEST];
    for (let i = 0; i < 12; i += 1) {
      const wide = (low + high) / 2;
      if (sized(wide).map(seen).every(({ x, y, r }) => Math.abs(x) + r <= view.rx - SIDE && Math.abs(y) + r <= view.ry - SIDE)) low = wide; else high = wide;
    }
    return { parts, sized, wide: low, smallest: Math.min(...sized(low).map((spot) => 2 * seen(spot).r)) };
  };
  let filled = fill(LEAST);
  if (filled.smallest < TOUCH) {
    // The view holds about the same surface of bubbles whatever their sizes are: that says how much less they may differ, without trying.
    const surface = (parts: readonly number[]) => Math.sqrt(parts.reduce((sum, part) => sum + part * part, 0));
    const [full, small] = [surface(filled.parts), filled.smallest / Math.min(...filled.parts)];
    const enough = (least: number) => { const parts = weigh(uses, least); return ((small * full) / surface(parts)) * Math.min(...parts) >= TOUCH * 1.03; };
    let [less, more] = [LEAST, EVENER];
    for (let i = 0; i < 12; i += 1) {
      const least = (less + more) / 2;
      if (enough(least)) more = least; else less = least;
    }
    filled = fill(more);
  }
  const { sized } = filled;
  const wide = Math.min(WIDEST, Number.isFinite(filled.smallest) ? filled.wide * Math.max(1, TOUCH / filled.smallest) : WIDEST);

  if (uses.length === 0) return { wide, spots: [{ x: 0, y: 0, r: NEW / 2 / SMALLEST }], rings: [0], lens };
  const spots = sized(wide);
  const near = besides(spots, AIR * wide, view, lens);
  if (near) spots.push(near);
  else {
    // They fill the view: it takes its corner then, and they make room. The corner is a place in the view, and so is the size of what stands there: where that is in the field is worked back from it.
    const [x, y] = [view.rx - CORNER - NEW / 2, view.ry - CORNER - NEW / 2];
    const far = unshrunk(out(x, y, lens));
    const back = far / out(x, y, lens);
    spots.push({ x: x * back, y: y * back, r: NEW / 2 / sizeAt(far) });
    for (let turn = 0; turn < 60; turn += 1) apart(spots, AIR * wide, 0.6, true);
  }
  // It comes in with the last of the others.
  const rings = places.map(({ ring }) => ring);
  return { wide, spots, rings: [...rings, Math.max(...rings)], lens };
}

/** What is in the middle is at least this wide, next to the widest: wide enough for its name. */
const READ = 0.74;
/** Up to this far from the middle, in widths of the widest, a bubble grows for being near it. */
const NEAR = 0.62;

/**
 * Where each bubble is drawn and how large, with that point of the field
 * in the middle of the view. A small one that comes there grows, and every
 * other one steps back from it by as much as it has grown: two that
 * didn't overlap still don't.
 */
export function look({ spots, wide, lens }: Field, at: { x: number; y: number }): Spot[] {
  const grown: { i: number; by: number }[] = [];
  spots.forEach(({ x, y, r }, i) => {
    const more = (READ * wide) / 2 - r;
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
    const drawn = fisheye(x - at.x, y - at.y, lens);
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
