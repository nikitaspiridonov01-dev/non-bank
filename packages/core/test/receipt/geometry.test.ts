import { describe, expect, it } from "vitest";
import {
  BAND_ENLARGEMENT, BAND_MAX_SIDE, ENLARGED_BAND_MAX_SIDE, bandRects, fitWithin,
} from "../../src/receipt/index.ts";

describe("bands", () => {
  it("are only for tall photos", () => {
    expect(bandRects({ width: 1500, height: 2000 })).toBeNull();
    expect(bandRects({ width: 1000, height: 2400 })).toBeNull();
    expect(bandRects({ width: 1000, height: 2401 })).toHaveLength(2);
    expect(bandRects({ width: 0, height: 100 })).toBeNull();
  });

  it("overlap, so that a line cut by one is whole in the next", () => {
    // 6:1 makes 4 bands of 1500 that reach 240 into each other.
    expect(bandRects({ width: 1000, height: 6000 })).toEqual([
      { x: 0, y: 0, width: 1000, height: 1740 },
      { x: 0, y: 1260, width: 1000, height: 1980 },
      { x: 0, y: 2760, width: 1000, height: 1980 },
      { x: 0, y: 4260, width: 1000, height: 1740 },
    ]);
  });

  it("cover the whole photo in whole pixels, whatever its size", () => {
    for (const height of [2500, 3333, 7919, 12345]) {
      const bands = bandRects({ width: 997, height })!;
      expect(bands[0]!.y).toBe(0);
      expect(bands.at(-1)!.y + bands.at(-1)!.height).toBe(height);
      bands.slice(1).forEach((band, i) => expect(band.y).toBeLessThan(bands[i]!.y + bands[i]!.height));
      for (const { y, height: h } of bands) expect([y, h].every(Number.isInteger)).toBe(true);
    }
  });

  it("are not shrunk back once enlarged", () => {
    expect(BAND_MAX_SIDE * BAND_ENLARGEMENT).toBeLessThanOrEqual(ENLARGED_BAND_MAX_SIDE);
  });
});

describe("fitting a photo", () => {
  it("shrinks its longest side and keeps its shape", () => {
    expect(fitWithin({ width: 3024, height: 4032 })).toEqual({ width: 1920, height: 2560 });
    expect(fitWithin({ width: 4032, height: 3024 }, 1000)).toEqual({ width: 1000, height: 750 });
    expect(fitWithin({ width: 1, height: 10000 }, 100)).toEqual({ width: 1, height: 100 });
  });

  it("never enlarges it", () => {
    expect(fitWithin({ width: 640, height: 480 })).toEqual({ width: 640, height: 480 });
  });
});
