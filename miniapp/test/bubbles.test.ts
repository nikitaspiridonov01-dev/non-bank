import { describe, expect, it } from "vitest";
import { SMALLEST, bubbleSize, byUse, fisheye, honeycomb, nearest, withSpare } from "../src/lib/bubbles.ts";

/** The view of a phone: 376 pixels wide inside the sheet, and taller than that. */
const lens = { rx: 188, ry: 254 };
const { wide: WIDE, step: STEP } = bubbleSize(376);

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

describe("the place kept for what is not a kind yet", () => {
  it("is one more place of the comb, the last, and the others are as they would be without it", () => {
    expect(withSpare(0).map(at)).toEqual([[0, 0]]);
    for (let count = 1; count <= 60; count += 1) {
      const [places, comb] = [withSpare(count), honeycomb(count + 1)];
      expect(places).toHaveLength(count + 1);
      const spare = places[count]!;
      expect(comb).toContainEqual(spare);
      expect(places.slice(0, count)).toEqual(comb.filter((place) => place !== comb.find((one) => one.x === spare.x && one.y === spare.y)));
      // Next to the others, not out on its own.
      expect(Math.min(...places.slice(0, count).map((place) => Math.hypot(place.x - spare.x, place.y - spare.y)))).toBeCloseTo(1, 9);
    }
  });

  it("is the corner under a thumb: none of the others is further down and to the right", () => {
    for (let count = 1; count <= 60; count += 1) {
      const places = withSpare(count);
      const spare = places[count]!;
      for (const place of places.slice(0, count)) expect(place.x + place.y).toBeLessThanOrEqual(spare.x + spare.y + 1e-9);
    }
    const spare = (count: number) => at(withSpare(count)[count]!);
    expect([1, 6].map(spare)).toEqual([[0.5, 0.866], [0.5, 0.866]]);
    expect([7, 12].map(spare)).toEqual([[1.5, 0.866], [1.5, 0.866]]);
    expect([13, 18].map(spare)).toEqual([[1, 1.732], [1, 1.732]]);
    // With the kinds an account begins with, and eleven more of the user's own, it is the corner of the rows in sight.
    expect([19, 30].map(spare)).toEqual([[2, 1.732], [2, 1.732]]);
  });

  it("is whole in the view of an expense, where the field stands in place of the keys", () => {
    // A phone of 393 pixels with the keys of an expense: 333 pixels of field. A small one: 375 by 294.
    for (const [width, height] of [[393, 333], [393, 384], [375, 294], [430, 380]] as const) {
      const [view, { wide, step }] = [{ rx: width / 2, ry: height / 2 }, bubbleSize(width)];
      const places = withSpare(19);
      const { x, y, scale } = fisheye(places[19]!.x * step, places[19]!.y * step, view);
      expect(Math.abs(x) + (scale * wide) / 2, `${width}×${height} across`).toBeLessThanOrEqual(view.rx);
      expect(Math.abs(y) + (scale * wide) / 2, `${width}×${height} down`).toBeLessThanOrEqual(view.ry);
    }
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

  it("keeps the whole field of twenty within the view when it is centred", () => {
    for (const place of honeycomb(20)) {
      const { x, y, scale } = fisheye(place.x * STEP, place.y * STEP, lens);
      expect(Math.abs(x) + (scale * WIDE) / 2).toBeLessThanOrEqual(lens.rx + 4);
      expect(Math.abs(y) + (scale * WIDE) / 2).toBeLessThanOrEqual(lens.ry + 4);
    }
  });

  it("never lets two bubbles overlap, wherever the field has been moved to and whatever the shape of the view", () => {
    const places = honeycomb(37);
    for (const [width, height] of [[376, 508], [376, 376], [296, 400], [296, 296], [488, 560]] as const) {
      const [view, { wide, step }] = [{ rx: width / 2, ry: height / 2 }, bubbleSize(width)];
      let closest = Infinity;
      for (let ox = -300; ox <= 300; ox += 23) {
        for (let oy = -300; oy <= 300; oy += 29) {
          const drawn = places.map((place) => fisheye(place.x * step - ox, place.y * step - oy, view));
          for (let i = 0; i < drawn.length; i += 1) {
            for (let j = i + 1; j < drawn.length; j += 1) {
              const [a, b] = [drawn[i]!, drawn[j]!];
              // The gap between the two, in pixels: what is left of the way between their middles after both radii.
              closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y) - ((a.scale + b.scale) * wide) / 2);
            }
          }
        }
      }
      expect(closest, `${width}×${height}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("sizes the bubbles by the width of the view, within what a finger and an eye can take", () => {
    expect(bubbleSize(376)).toEqual({ wide: 105, step: 105 * 1.15 });
    expect([bubbleSize(200).wide, bubbleSize(296).wide, bubbleSize(600).wide]).toEqual([84, 84, 118]);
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
