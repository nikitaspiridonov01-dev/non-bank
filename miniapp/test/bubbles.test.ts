import { describe, expect, it } from "vitest";
import { type Spot, SMALLEST, arrange, fisheye, honeycomb, look, nearest, weigh } from "../src/lib/bubbles.ts";
import { byUse } from "../src/lib/categories.ts";

/** The view of a phone: 376 pixels wide, and taller than that. */
const lens = { rx: 188, ry: 254 };
/** The room for the field in place of the keys of an expense, in pixels: on phones of a usual size, on a large one, on small ones. */
const USUAL = [[393, 333], [393, 363], [393, 384], [430, 380], [430, 413]] as const;
const SMALL = [[393, 310], [375, 294], [375, 249], [320, 250], [320, 197]] as const;
/** A page of its own, which has more of it. */
const PAGE = [376, 508] as const;
const VIEWS = [...USUAL, ...SMALL, PAGE] as const;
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
    // One that is never used takes half the room of the one used most, among as many as there are.
    expect(weigh(YEAR)[18]! ** 2).toBeCloseTo(0.5, 1);
  });

  it("is never much less than what all of them would be if they were used equally often", () => {
    const equal = (parts: readonly number[]) => Math.sqrt(parts.reduce((sum, part) => sum + part * part, 0) / parts.length);
    for (const uses of [NEVER, BEGUN, YEAR, [500, ...NEVER], [...Array<number>(15).fill(80), 0, 0, 0, 0]]) {
      const parts = weigh(uses);
      expect(Math.min(...parts)).toBeGreaterThanOrEqual(0.88 * equal(parts));
      expect(Math.max(...parts)).toBeCloseTo(1, 9);
    }
  });

  it("is the same for all while none has been used, and differs a little with the first expense", () => {
    expect(weigh([0, 0, 0])).toEqual([1, 1, 1]);
    const [, other] = weigh([1, 0]) as [number, number];
    expect(other).toBeGreaterThan(0.75);
    expect(weigh([])).toEqual([]);
  });
});

describe("the field", () => {
  const drawn = (uses: readonly number[], size: readonly [number, number], ways = 1) => look(arrange(uses, view(size), ways), { x: 0, y: 0 });

  it("has what is used most whole in sight, and lets the others go on above and below: nobody is cut at the sides", () => {
    for (const size of VIEWS) {
      const { rx, ry } = view(size);
      for (const uses of [NEVER, BEGUN, YEAR]) {
        for (const ways of [1, 2]) {
          const told = `${uses[0]} in ${size}, ${ways}`;
          const field = arrange(uses, view(size), ways);
          expect(field.spots).toHaveLength(uses.length + ways);
          const seen = look(field, { x: 0, y: 0 });
          for (const { x, r } of seen) expect(Math.abs(x) + r, told).toBeLessThanOrEqual(rx - 4.9);
          // They touch nobody: not as they stand, and not through the lens.
          expect(closest(field.spots), told).toBeGreaterThan(4.9);
          expect(closest(seen), told).toBeGreaterThan(2.5);
          const [inside, past] = [seen.map(({ y, r }) => ry - Math.abs(y) - r), seen.map(({ y, r }) => Math.abs(y) - r - ry)];
          // On a page of its own there is room for all of them. In place of the keys there is for those that are picked daily; on most phones at least a part of every other one is there as well, and says that there is more.
          expect(Math.min(...inside.slice(0, size === PAGE ? uses.length : 3)), told).toBeGreaterThan(-0.5);
          if ((USUAL as readonly unknown[]).includes(size)) {
            expect(Math.min(...inside.slice(0, 7)), told).toBeGreaterThan(0);
            expect(Math.max(...past), told).toBeLessThan(0);
          }
        }
      }
    }
  });

  it("has them all large enough for a finger, and for a name", () => {
    const least = (size: readonly [number, number]) => Math.min(...[NEVER, BEGUN, YEAR].flatMap((uses) => [1, 2].flatMap((ways) => drawn(uses, size, ways).slice(0, uses.length).map(({ r }) => 2 * r))));
    for (const size of [...USUAL, SMALL[0]]) expect(least(size), `${size}`).toBeGreaterThan(65);
    expect(least(PAGE)).toBeGreaterThan(74);
    for (const size of SMALL.slice(1)) expect(least(size), `${size}`).toBeGreaterThan(50);
  });

  it("has what is used most in the middle, as the largest, and the others by their use", () => {
    const { spots, wide } = arrange(YEAR, view([393, 363]), 2);
    expect(spots[0]).toEqual({ x: 0, y: 0, r: wide / 2 });
    expect(wide).toBeGreaterThan(108);
    YEAR.forEach((times, i) => {
      const next = YEAR[i + 1];
      if (next === undefined) return;
      if (times === next) expect(spots[i]!.r).toBeCloseTo(spots[i + 1]!.r, 9);
      else expect(spots[i]!.r).toBeGreaterThan(spots[i + 1]!.r);
    });
    // Seen, not only measured: the first is more than half as wide again as one that is never used, which is two and a half times the surface.
    const seen = drawn(YEAR, [393, 363], 2);
    expect(seen[0]!.r / seen[18]!.r).toBeGreaterThan(1.58);
    // The nearer to the middle, the more it is used: the first five are nearer than the last five.
    const away = seen.slice(0, 19).map(({ x, y }) => Math.hypot(x, y));
    expect(Math.max(...away.slice(0, 5))).toBeLessThan(Math.min(...away.slice(14)));
  });

  it("lets the way to a new one stand next to the others, on the side of a thumb and at its size, whatever they do", () => {
    // The field has no keys to share a wide window with, on a computer: there the corner of it is far from the bubbles.
    for (const size of [...VIEWS, [393, 230], [600, 380], [740, 420]] as const) {
      const { rx, ry } = view(size);
      for (const uses of [[], [4], [5, 1], [30, 12, 5, 2, 1], NEVER, BEGUN, YEAR, [...YEAR, ...Array<number>(9).fill(0)], [...YEAR, ...Array<number>(41).fill(0)]]) {
        const all = drawn(uses, size);
        const plus = all.at(-1)!;
        // With nothing else it is what the view is about, in the middle of it, and as large as a name needs.
        if (uses.length === 0) { expect(plus).toEqual({ x: 0, y: 0, r: 46 }); continue; }
        const told = `${uses.length} kinds in ${size}`;
        // Where there are more than the view holds, the lens is over it as well.
        if (arrange(uses, view(size)).over) expect(2 * plus.r, told).toBeGreaterThan(45);
        else expect(2 * plus.r, told).toBe(54);
        const steep = (Math.atan2(plus.y, plus.x) * 180) / Math.PI;
        expect(steep > 18 && steep < 84, `${told}: at ${steep}`).toBe(true);
        expect(Math.min(rx - plus.x - plus.r, ry - plus.y - plus.r), told).toBeGreaterThan(4.9);
        const gap = Math.min(...all.slice(0, -1).map((one) => Math.hypot(one.x - plus.x, one.y - plus.y) - one.r - plus.r));
        expect(gap, told).toBeGreaterThan(2.5);
        expect(gap, told).toBeLessThan(30);
      }
    }
  });

  it("has the way to one looked up on the other side, whole in sight as well", () => {
    for (const size of [...VIEWS, [393, 230]] as const) {
      const { rx, ry } = view(size);
      for (const uses of [NEVER, BEGUN, YEAR, [...YEAR, ...Array<number>(14).fill(1)], [...YEAR, ...Array<number>(41).fill(0)]]) {
        const [glass, plus] = drawn(uses, size, 2).slice(uses.length) as [Spot, Spot];
        const told = `${uses.length} kinds in ${size}`;
        for (const { x, y, r } of [glass, plus]) {
          expect(2 * r, told).toBeGreaterThan(45);
          expect(Math.min(rx - Math.abs(x), ry - Math.abs(y)) - r, told).toBeGreaterThan(4.9);
        }
        // On either side of the middle, and under it, however low the view is.
        expect(glass.x < 0 && plus.x > 0, told).toBe(true);
        expect(Math.min(glass.y, plus.y), told).toBeGreaterThan(50);
      }
    }
    // The bubbles don't care which of the two comes first, and never cover one another where there is nothing else.
    expect(closest(drawn([], [393, 363], 2))).toBeGreaterThan(4.9);
  });

  it("keeps a few close to each other, not spread over the view", () => {
    for (const uses of [[4], [5, 1], [30, 12, 5, 2, 1]]) {
      const all = drawn(uses, [393, 384]);
      expect(all[0]!.r).toBe(64);
      all.forEach((one, i) => {
        const gap = Math.min(...all.filter((_, j) => j !== i).map((other) => Math.hypot(one.x - other.x, one.y - other.y) - one.r - other.r));
        expect(gap, `${i} of ${uses.length}`).toBeLessThan(10);
      });
    }
  });

  it("doesn't shrink them without end: where there are too many for the view, some wait outside", () => {
    const uses = [...YEAR.slice(0, 16), ...Array<number>(44).fill(1)];
    const field = arrange(uses, view([393, 363]), 2);
    expect(field.over).toBe(true);
    const seen = look(field, { x: 0, y: 0 });
    // With sixty of them they are hardly smaller than with nineteen.
    expect(2 * Math.min(...seen.slice(0, 60).map(({ r }) => r))).toBeGreaterThan(60);
    expect(seen.some(({ y, r }) => Math.abs(y) - r > 182)).toBe(true);
    // Brought to the middle, any of them is as large as a name needs.
    expect(2 * look(field, field.spots[40]!)[40]!.r).toBeGreaterThan(80);
    expect(arrange(YEAR, view(PAGE), 2).over).toBe(false);
  });

  it("keeps everybody's place where less of the field is seen: only the lens is another", () => {
    const [whole, low] = [arrange(YEAR, view([393, 363]), 2), arrange(YEAR, view([393, 363]), 2, view([393, 273]))];
    expect([low.spots, low.wide]).toEqual([whole.spots, whole.wide]);
    expect(low.lens).toEqual({ rx: 196.5, ry: 136.5 });
    // Nobody waits outside of a page of its own; through a lower window somebody does.
    expect([arrange(YEAR, view(PAGE), 2).over, arrange(YEAR, view(PAGE), 2, view([376, 290])).over]).toEqual([false, true]);
    // What is in the middle is as large as it was, and still nobody is over anybody.
    const [before, after] = [whole, low].map((field) => look(field, { x: 0, y: 0 }));
    expect(after![0]).toEqual(before![0]);
    expect(closest(after!)).toBeGreaterThan(-0.1);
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
    const far: number[] = [];
    for (const size of [[393, 333], [393, 363], [375, 294], PAGE] as const) {
      for (const uses of [BEGUN, YEAR]) {
        const before = arrange(uses, view(size), 2).spots;
        uses.forEach((times, i) => {
          // One that overtakes another takes its place.
          if (i > 0 && times + 1 > uses[i - 1]!) return;
          const after = arrange(uses.map((each, j) => (j === i ? each + 1 : each)), view(size), 2).spots;
          far.push(Math.max(...before.map((spot, j) => Math.hypot(spot.x - after[j]!.x, spot.y - after[j]!.y))));
        });
      }
    }
    far.sort((a, b) => a - b);
    expect(far[Math.floor(far.length / 2)]!).toBeLessThan(2);
    expect(far[Math.floor(far.length * 0.9)]!).toBeLessThan(8);
    expect(far.at(-1)!).toBeLessThan(20);
  });

  it("makes a small one that is brought to the middle large enough to be read whole", () => {
    const field = arrange(YEAR, view([393, 363]), 2);
    const last = field.spots[18]!;
    const [rest, brought] = [look(field, { x: 0, y: 0 })[18]!, look(field, last)[18]!];
    expect(Math.hypot(brought.x, brought.y)).toBeLessThan(1);
    expect(brought.r).toBeGreaterThan(rest.r * 1.3);
    expect(2 * brought.r).toBeCloseTo(Math.min(0.84 * field.wide, 92), 6);
  });

  it("is seen as it is until it is moved, and through the lens then: from the start, where some wait outside", () => {
    const field = arrange(YEAR, view(PAGE));
    const whole = (spots: readonly Spot[]) => spots.map(({ x, y, r }) => [x, y, r].map((value) => Math.round(value * 1e6)));
    expect(whole(look(field, { x: 0, y: 0 }))).toEqual(whole(field.spots));
    // Moved away from, what was in the middle gets smaller, and the more so the further it goes.
    const [a, b, c] = [20, 90, 190].map((x) => look(field, { x, y: 0 })[0]!.r);
    expect([a! > b!, b! > c!]).toEqual([true, true]);
    const more = arrange(YEAR, view([393, 363]));
    expect(look(more, { x: 0, y: 0 })[0]).toEqual(more.spots[0]);
    expect(look(more, { x: 0, y: 0 })[18]!.r).toBeLessThan(more.spots[18]!.r);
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
