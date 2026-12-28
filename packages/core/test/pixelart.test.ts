import { describe, expect, it } from "vitest";
import { ownPicture } from "../src/drawn.ts";
import { CELLS, PIXEL_ART_SCRIPT, type PixelArt, handDrawn, pixelArt } from "../src/pixelart.ts";

/** A square picture painted by a function: a color for a pixel, or nothing there. */
function picture(side: number, paint: (x: number, y: number) => [number, number, number] | null): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const color = paint(x, y);
      if (color) rgba.set([...color, 255], (y * side + x) * 4);
    }
  }
  return rgba;
}
/** The squares of the art as a grid of colors. */
function squares(art: NonNullable<ReturnType<typeof pixelArt>>): (string | null)[][] {
  const grid = Array.from({ length: art.size }, () => new Array<string | null>(art.size).fill(null));
  for (const [color, path] of art.shapes) {
    for (const [, x, y, run] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      for (let i = 0; i < Number(run); i += 1) {
        expect(grid[Number(y)]![Number(x) + i]).toBeNull();
        grid[Number(y)]![Number(x) + i] = color;
      }
    }
  }
  return grid;
}

describe("a picture turned into pixel art", () => {
  it("is nothing when the picture is empty, or only black letters", () => {
    expect(pixelArt(picture(64, () => null), 64)).toBeNull();
    // A phone that can't draw a flag writes its two letters, in black.
    expect(pixelArt(picture(64, (x, y) => (x > 10 && x < 30 && y > 20 && y < 44 ? [0, 0, 0] : null)), 64)).toBeNull();
    expect(pixelArt(picture(64, (x, y) => (x > 10 && x < 30 && y > 20 && y < 44 ? [40, 40, 44] : null)), 64)).toBeNull();
  });

  it("fits what is in the picture into its squares, wherever it was and however small", () => {
    // A red square in a corner of a large canvas fills all of the art.
    const art = pixelArt(picture(96, (x, y) => (x >= 60 && x < 88 && y >= 4 && y < 32 ? [220, 40, 40] : null)), 96)!;
    expect(art.size).toBe(CELLS + 2);
    const grid = squares(art);
    const inside = grid.slice(1, -1).map((line) => line.slice(1, -1));
    expect(new Set(inside.flat())).toEqual(new Set([inside[0]![0]]));
    expect(inside[0]![0]).toMatch(/^rgb\(2\d\d,\d+,\d+\)$/);
  });

  it("puts a dark rim around it, of the color it lies against, and none at the corners", () => {
    const art = pixelArt(picture(56, (x, y) => (x >= 0 && y >= 0 ? [220, 40, 40] : null)), 56)!;
    const grid = squares(art);
    const [fill, rim] = [grid[1]![1]!, grid[0]![1]!];
    expect(rim).not.toBe(fill);
    const part = (color: string) => color.match(/\d+/g)!.map(Number);
    // The same red, a good deal darker.
    expect(part(rim)[0]!).toBeLessThan(part(fill)[0]! * 0.5);
    expect(part(rim)[0]!).toBeGreaterThan(part(rim)[1]!);
    expect([grid[0]![0], grid[0]![art.size - 1], grid[art.size - 1]![0]]).toEqual([null, null, null]);
    expect(grid[0]!.slice(1, -1).every((color) => color === rim)).toBe(true);
    expect(grid.slice(1, -1).every((line) => line[0] === rim && line[art.size - 1] === rim)).toBe(true);
  });

  it("keeps something round round, and leaves what is see-through empty", () => {
    const art = pixelArt(picture(70, (x, y) => (Math.hypot(x - 35, y - 35) <= 34 ? [250, 200, 40] : null)), 70)!;
    const grid = squares(art);
    // The corners of a circle are not in it, and neither is their rim.
    expect([grid[1]![1], grid[1]![art.size - 2]]).toEqual([null, null]);
    expect(grid[Math.floor(art.size / 2)]![Math.floor(art.size / 2)]).toMatch(/^rgb\(/);
    // As wide as the art at its middle, the rim included.
    expect(grid[Math.floor(art.size / 2)]!.every((color) => color !== null)).toBe(true);
  });

  it("paints with a handful of colors however many the picture has", () => {
    // Every pixel a color of its own.
    const rainbow = picture(64, (x, y) => [x * 4, y * 4, (x + y) * 2]);
    const art = pixelArt(rainbow, 64, CELLS, 6)!;
    const grid = squares(art);
    const inside = new Set(grid.slice(1, -1).flatMap((line) => line.slice(1, -1)));
    expect(inside.size).toBeLessThanOrEqual(6);
    expect(inside.size).toBeGreaterThanOrEqual(4);
    // Two colors stay two: a flag of two stripes.
    const flag = pixelArt(picture(60, (_, y) => (y < 30 ? [255, 255, 255] : [220, 20, 60])), 60)!;
    const stripes = squares(flag).slice(1, -1).map((line) => line[5]);
    expect(new Set(stripes).size).toBe(2);
    expect(stripes.slice(0, 7).every((color) => color === stripes[0]) && stripes.slice(7).every((color) => color === stripes[13])).toBe(true);
  });

  it("makes the same art of the same picture every time", () => {
    const rainbow = picture(64, (x, y) => (Math.hypot(x - 30, y - 34) < 28 ? [x * 4, 255 - y * 3, 120] : null));
    expect(pixelArt(rainbow, 64)).toEqual(pixelArt(rainbow, 64));
  });
});

describe("a picture drawn by hand", () => {
  it("is its letters as squares of their colors, one square in from every edge", () => {
    const art = handDrawn(["AB", ".A"], { A: "#ff0000", B: "#0000ff" });
    expect(art.size).toBe(4);
    const grid = squares(art);
    expect([grid[1]![1], grid[1]![2], grid[2]![2]]).toEqual(["rgb(255,0,0)", "rgb(0,0,255)", "rgb(255,0,0)"]);
  });

  it("gets the same dark rim as a picture made of an emoji, and none at the corners", () => {
    const grid = squares(handDrawn(["A"], { A: "#c86432" }));
    expect(grid).toEqual([
      [null, "rgb(84,42,21)", null],
      ["rgb(84,42,21)", "rgb(200,100,50)", "rgb(84,42,21)"],
      [null, "rgb(84,42,21)", null],
    ]);
  });

  it("stands for the cart, written with the mark that asks for a picture or without, and is as large as the others", () => {
    const cart = ownPicture("🛒");
    expect(cart?.size).toBe(CELLS + 2);
    expect(ownPicture("🛒\uFE0F")).toEqual(cart);
    expect(ownPicture("🍕")).toBeNull();
    // Every square is painted once: no stroke lies over another.
    expect(squares(cart!).flat().filter(Boolean).length).toBeGreaterThan(80);
  });
});

describe("the same as a script, for a page sent without the app", () => {
  // The page runs it as it is written: so does the test.
  const script = new Function(`${PIXEL_ART_SCRIPT};return nbPixelArt;`)() as (rgba: ArrayLike<number>, side: number) => PixelArt | null;
  /** A picture with soft edges and many colors, as a phone draws an emoji: the same every time. */
  const drawn = (side: number, seed: number) => {
    const rgba = new Uint8ClampedArray(side * side * 4);
    for (let y = 0; y < side; y += 1) {
      for (let x = 0; x < side; x += 1) {
        const far = Math.hypot(x - side * 0.52, y - side * 0.47) / (side * 0.4);
        const wave = Math.sin((x * (3 + seed) + y * 7) / 9) * 0.5 + 0.5;
        const alpha = Math.max(0, Math.min(1, (1 - far) * 6)) * (Math.hypot(x - side * 0.4, y - side * 0.4) < side * 0.08 ? 0 : 1);
        rgba.set([255 * wave, (x * 5 + seed * 40) % 256, (y * 9) % 256, alpha * 255], (y * side + x) * 4);
      }
    }
    return rgba;
  };

  it("makes the art the app makes, square for square", () => {
    const pictures: [Uint8ClampedArray, number][] = [
      [drawn(96, 1), 96], [drawn(96, 2), 96], [drawn(64, 5), 64], [drawn(31, 3), 31],
      [picture(96, (x, y) => (x >= 60 && x < 88 && y >= 4 && y < 32 ? [220, 40, 40] : null)), 96],
      [picture(70, (x, y) => (Math.hypot(x - 35, y - 35) <= 34 ? [250, 200, 40] : null)), 70],
      [picture(64, (x, y) => [x * 4, y * 4, (x + y) * 2]), 64],
      [picture(64, (_, y) => (y < 20 ? [255, 255, 255] : y < 40 ? [0, 60, 200] : y < 60 ? [220, 30, 30] : null)), 64],
    ];
    for (const [rgba, side] of pictures) {
      const art = pixelArt(rgba, side);
      expect(art).not.toBeNull();
      expect(script(rgba, side)).toEqual(art);
    }
  });

  it("makes nothing of what the app makes nothing of", () => {
    expect(script(picture(64, () => null), 64)).toBeNull();
    expect(script(picture(64, (x, y) => (x > 10 && x < 30 && y > 20 && y < 44 ? [0, 0, 0] : null)), 64)).toBeNull();
    expect(script(picture(64, (x, y) => (x > 10 && x < 30 && y > 20 && y < 44 ? [40, 40, 44] : null)), 64)).toBeNull();
  });
});
