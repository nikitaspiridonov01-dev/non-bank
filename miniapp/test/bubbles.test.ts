import { describe, expect, it } from "vitest";
import { type Spot, SMALLEST, arrange, byUse, fisheye, honeycomb, look, nearest, weigh } from "../src/lib/bubbles.ts";

/** The view of a phone: 376 pixels wide, and taller than that. */
const lens = { rx: 188, ry: 254 };
/** The room for the field on phones, in pixels: where the keys of an expense are, on a large phone, on small ones, and on a page of its own. */
const VIEWS = [[393, 333], [393, 384], [375, 294], [430, 380], [320, 250], [376, 508]] as const;
const view = ([width, height]: readonly [number, number]) => ({ rx: width / 2, ry: height / 2 });
/** How often the kinds an account begins with are used: not at all, by one who has just begun, and by one who has used it for a year. */
const NEVER = Array<number>(19).fill(0);
const BEGUN = [3, 2, 1, 1, ...Array<number>(15).fill(0)];
const YEAR = [212, 148, 96, 71, 44, 40, 28, 19, 12, 12, 9, 5, 4, 2, 1, 1, 0, 0, 0];
/** Room between the edges of the two bubbles that are closest to each other, in pixels: less than nothing where they overlap. */
function closest(drawn: readonly Spot[]): number {
  let least = Infinity;
  drawn.forEach((a, i) => drawn.slice(i + 1).forEach((b) => { least = Math.min(least, Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r); }));
  return least;
}

/** Where a place is, to a thousandth of a step. */
const at = ({ x, y }: { x: number; y: number }) => [x, Math.round(y * 1000) / 1000];

describe("the honeycomb of bubbles", () => {
  it("fills up from the middle, ring by ring", () => {
    const places = honeycomb(20);
    expect(places.map(({ ring }) => ring)).toEqual([0, ...Array(6).fill(1), ...Array(12).fill(2), 3]);
    expect(places[0]).toEqual({ x: 0, y: 0, ring: 0 });
    // Of those as far out, the first is the one nearest a thumb: down and to the right. Then the others, each as near to it as is left.
    expect(places.slice(1, 7).map(at)).toEqual([[0.5, 0.866], [1, 0], [-0.5, 0.866], [0.5, -0.866], [-1, 0], [-0.5, -0.866]]);
    expect(honeycomb(0)).toEqual([]);
    expect(honeycomb(1)).toHaveLength(1);
  });

  it("grows as a box, the shape of the view: after the rings in sight come the corners next to them, not a row above or below", () => {
    // Five across and three rows: the two rings. What comes next stands in the corners of those rows.
    expect(honeycomb(23).slice(19).map(at)).toEqual([[2, 1.732], [2, -1.732], [-2, 1.732], [-2, -1.732]]);
    // Whatever the number, each place is taken once, and one more bubble never moves those already there.
    for (let count = 1; count <= 60; count += 1) {
      const [now, before] = [honeycomb(count), honeycomb(count - 1)];
      expect(new Set(now.map((place) => at(place).join())).size).toBe(count);
      expect(now.slice(0, count - 1)).toEqual(before);
    }
  });

  it("puts every bubble one step from its neighbours, and no two in one place", () => {
    const places = honeycomb(61);
    for (const [i, a] of places.entries()) {
      const others = places.filter((_, j) => j !== i).map((b) => Math.hypot(a.x - b.x, a.y - b.y));
      expect(Math.min(...others)).toBeCloseTo(1, 9);
      // Of a ring, every place is that many steps from the middle along the comb, and no further in a straight line.
      expect(Math.hypot(a.x, a.y)).toBeLessThanOrEqual(a.ring + 1e-9);
    }
  });
});

describe("a honeycomb for a view taller than wide", () => {
  it("has as many more rows as the view is higher", () => {
    const rows = (tall: number) => new Set(honeycomb(45, tall).map(({ y }) => Math.round(y * 1000))).size;
    const columns = (tall: number) => Math.max(...honeycomb(45, tall).map(({ x }) => x));
    expect(rows(1.5)).toBeGreaterThan(rows(1));
    expect(columns(1.5)).toBeLessThan(columns(1));
    expect(honeycomb(30, 1)).toEqual(honeycomb(30));
  });
});

describe("how large a bubble is", () => {
  it("goes by how often it is used: the surface, not the width", () => {
    const [most, half, never] = weigh([199, 99, 0]) as [number, number, number];
    expect(most).toBe(1);
    expect(half).toBeGreaterThan(never);
    // Half as often is not half as wide: that would look like a quarter.
    expect(half).toBeGreaterThan(0.8);
    expect(never).toBeLessThan(0.5);
  });

  it("is the same for all while none has been used, and hardly differs with the first expense", () => {
    expect(weigh([0, 0, 0])).toEqual([1, 1, 1]);
    const [, other] = weigh([1, 0]) as [number, number];
    expect(other).toBeGreaterThan(0.8);
    expect(weigh([])).toEqual([]);
  });
});

describe("the field", () => {
  it("lets the largest give way where some would be too small for a finger, and only then", () => {
    const [tall, low] = [arrange(YEAR, view([393, 384])), arrange(YEAR, view([375, 294]))];
    const part = ({ spots, wide }: typeof tall) => (2 * spots[18]!.r) / wide;
    expect(part(tall)).toBeCloseTo(weigh(YEAR)[18]!, 6);
    expect(part(low)).toBeGreaterThan(part(tall));
    // They still differ as much as anyone can see.
    expect(part(low)).toBeLessThan(0.66);
  });

  it("shows every one of the kinds an account begins with, whatever they are used for and on any phone", () => {
    for (const size of VIEWS) {
      const { rx, ry } = view(size);
      for (const uses of [NEVER, BEGUN, YEAR]) {
        const field = arrange(uses, view(size));
        expect(field.spots).toHaveLength(uses.length + 1);
        // On the smallest phone, some that are hardly used may stand at the edge, in sight with about half of them.
        const cut = size[0] < 340 ? 1 : 0;
        for (const { x, y, r } of look(field, { x: 0, y: 0 })) {
          expect(Math.abs(x) + r * (1 - cut), `${size} across`).toBeLessThanOrEqual(rx + 3 * cut);
          expect(Math.abs(y) + r * (1 - cut), `${size} down`).toBeLessThanOrEqual(ry + 3 * cut);
          // Large enough for a finger, all of them.
          expect(2 * r, `${size} wide`).toBeGreaterThanOrEqual(39);
        }
      }
    }
  });

  it("has what is used most in the middle, as the largest, and the others by their use", () => {
    const { spots, wide } = arrange(YEAR, view([393, 333]));
    expect(spots[0]).toEqual({ x: 0, y: 0, r: wide / 2 });
    YEAR.forEach((times, i) => {
      const next = YEAR[i + 1];
      if (next === undefined) return;
      if (times === next) expect(spots[i]!.r).toBeCloseTo(spots[i + 1]!.r, 9);
      else expect(spots[i]!.r).toBeGreaterThan(spots[i + 1]!.r);
    });
    // Seen, not only measured: the first is more than twice as wide as one that is never used.
    const seen = look(arrange(YEAR, view([393, 333])), { x: 0, y: 0 });
    expect(seen[0]!.r / seen[18]!.r).toBeGreaterThan(2);
  });

  it("lets the way to a new one close up to the others, on the side of a thumb and at its size, whatever they do", () => {
    // The field has no keys to share a wide window with, on a computer: there the corner of it is far from the bubbles.
    for (const size of [...VIEWS, [600, 380], [740, 420]] as const) {
      const { rx, ry } = view(size);
      for (const uses of [[], [4], NEVER, BEGUN, YEAR, [...YEAR, ...NEVER]]) {
        const drawn = look(arrange(uses, view(size)), { x: 0, y: 0 });
        const plus = drawn.at(-1)!;
        // With nothing else it is what the view is about, in the middle of it, and as large as a name needs.
        if (uses.length === 0) { expect([plus.x, plus.y]).toEqual([0, 0]); continue; }
        const told = `${uses.length} kinds in ${size}`;
        expect(2 * plus.r, told).toBeCloseTo(46, 0);
        // Down and to the right, in sight, and no further from its corner than from the ones next to it.
        const steep = (Math.atan2(plus.y, plus.x) * 180) / Math.PI;
        expect(steep > 24 && steep < 66, `${told}: at ${steep}`).toBe(true);
        expect(Math.min(rx - plus.x - plus.r, ry - plus.y - plus.r), told).toBeGreaterThan(13.9);
        const gap = Math.min(...drawn.slice(0, -1).map((one) => Math.hypot(one.x - plus.x, one.y - plus.y) - one.r - plus.r));
        expect(gap, told).toBeGreaterThan(0);
        expect(gap, told).toBeLessThan(24);
      }
    }
  });

  it("never lets two of them overlap, wherever it has been moved to", () => {
    for (const size of VIEWS) {
      for (const uses of [NEVER, BEGUN, YEAR, [...YEAR, ...YEAR].sort((a, b) => b - a)]) {
        const field = arrange(uses, view(size));
        let least = Infinity;
        for (let x = -200; x <= 200; x += 37) for (let y = -200; y <= 200; y += 41) least = Math.min(least, closest(look(field, { x, y })));
        // A tenth of a pixel is nothing an eye can see.
        expect(least, `${size}`).toBeGreaterThan(-0.1);
      }
    }
  });

  it("moves nobody far for one more expense: what is found by its place is still there", () => {
    const [before, after] = [YEAR, YEAR.map((times, i) => (i === 4 ? times + 1 : times))].map((uses) => arrange(uses, view([393, 333])).spots) as [readonly Spot[], readonly Spot[]];
    before.forEach((spot, i) => expect(Math.hypot(spot.x - after[i]!.x, spot.y - after[i]!.y)).toBeLessThan(8));
  });

  it("makes a small one that is brought to the middle large enough to be read", () => {
    const field = arrange(YEAR, view([393, 333]));
    const last = field.spots[18]!;
    const [rest, brought] = [look(field, { x: 0, y: 0 })[18]!, look(field, last)[18]!];
    expect(Math.hypot(brought.x, brought.y)).toBeLessThan(1);
    expect(brought.r).toBeGreaterThan(rest.r * 1.5);
    expect(2 * brought.r).toBeCloseTo(0.74 * field.wide, 6);
  });
});

describe("what is used most is in the middle", () => {
  const items = ["groceries", "food", "transport", "rent"].map((id) => ({ id }));
  it("keeps the order things came in while nothing has been used", () => {
    expect(byUse(items, new Map()).map(({ id }) => id)).toEqual(["groceries", "food", "transport", "rent"]);
  });
  it("orders them by use, and those used equally often as they came", () => {
    expect(byUse(items, new Map([["rent", 3], ["food", 9], ["transport", 3]])).map(({ id }) => id)).toEqual(["food", "transport", "rent", "groceries"]);
  });
});

describe("the lens over the field", () => {
  it("leaves the middle as it is, and makes bubbles smaller the further out they are", () => {
    expect(fisheye(0, 0, lens)).toEqual({ x: 0, y: 0, scale: 1 });
    const sizes = [0, 40, 80, 120, 160, 200, 260, 400].map((x) => fisheye(x, 0, lens).scale);
    expect(sizes[0]).toBe(1);
    expect(sizes.every((size, i) => i === 0 || size <= sizes[i - 1]!)).toBe(true);
    expect(sizes[sizes.length - 1]).toBe(SMALLEST);
    // The view is taller than wide: as far up as sideways, a bubble is still larger.
    expect(fisheye(0, 150, lens).scale).toBeGreaterThan(fisheye(150, 0, lens).scale);
  });

  it("moves them towards the middle, never past it, and never changes their direction", () => {
    for (const [x, y] of [[120, 0], [-240, 0], [60, 104], [-180, -208], [0, 300], [500, -500]] as const) {
      const drawn = fisheye(x, y, lens);
      expect(Math.hypot(drawn.x, drawn.y)).toBeLessThanOrEqual(Math.hypot(x, y) + 1e-9);
      expect(Math.sign(drawn.x)).toBe(Math.sign(x));
      expect(Math.sign(drawn.y)).toBe(Math.sign(y));
      expect(Math.atan2(drawn.y, drawn.x)).toBeCloseTo(Math.atan2(y, x), 9);
    }
    // Further out is still further out once drawn.
    const along = [0, 60, 120, 180, 240, 300, 360].map((x) => fisheye(x, 0, lens).x);
    expect(along.every((x, i) => i === 0 || x > along[i - 1]!)).toBe(true);
  });
});

describe("the bubble in the middle", () => {
  it("is the one nearest to where the view is", () => {
    const places = honeycomb(19);
    expect(nearest(places, 0, 0)).toBe(0);
    expect(at(places[nearest(places, 0.9, 0.1)]!)).toEqual([1, 0]);
    expect(at(places[nearest(places, -0.4, -0.8)]!)).toEqual([-0.5, -0.866]);
    // Far outside the field it is still one of the field.
    expect(places[nearest(places, 30, 0)]!.ring).toBe(2);
  });
});
