import { describe, expect, it } from "vitest";
import { type Picture, SWEEPS, begun, spots, turned } from "../src/lib/morph.ts";

const BAR: Picture = ["....", "aaaa", "....", "...."];
const DOT: Picture = ["....", ".bb.", ".bb.", "...."];
const FULL: Picture = ["cccc", "cccc", "cccc", "cccc"];

/** The places that are seen, as "x,y,ink", sorted. */
const seen = (squares: readonly { x: number; y: number; ink: string; shown: boolean }[]) =>
  squares.filter(({ shown }) => shown).map(({ x, y, ink }) => `${x},${y},${ink}`).sort();
const drawn = (picture: Picture) => spots(picture).map(({ x, y, ink }) => `${x},${y},${ink}`).sort();

describe("the places of a picture", () => {
  it("are the letters, each where it stands", () => {
    expect(spots(DOT)).toEqual([{ x: 1, y: 1, ink: "b" }, { x: 2, y: 1, ink: "b" }, { x: 1, y: 2, ink: "b" }, { x: 2, y: 2, ink: "b" }]);
    expect(spots(["..", ".."])).toEqual([]);
  });
});

describe("squares that turn into another picture", () => {
  it("begin as the first picture, with the ones it has no place for hidden", () => {
    const squares = begun(DOT, 16);
    expect(squares).toHaveLength(16);
    expect(seen(squares)).toEqual(drawn(DOT));
    expect(squares.filter(({ shown }) => !shown)).toHaveLength(12);
  });

  it("show every place of the new picture once, whichever way they are counted", () => {
    for (const sweep of SWEEPS) {
      let squares = begun(BAR, 16);
      for (const picture of [DOT, FULL, BAR, FULL, DOT]) {
        squares = turned(squares, picture, sweep);
        expect(squares).toHaveLength(16);
        expect(seen(squares)).toEqual(drawn(picture));
      }
    }
  });

  it("hide the ones left over on a place that is seen, not somewhere of their own", () => {
    const squares = turned(begun(FULL, 16), DOT, SWEEPS[0]!);
    const places = new Set(drawn(DOT));
    for (const { x, y, ink } of squares) expect(places.has(`${x},${y},${ink}`)).toBe(true);
    // Spread evenly: each of the four places has four squares on it.
    const heaps = new Map<string, number>();
    for (const { x, y } of squares) heaps.set(`${x},${y}`, (heaps.get(`${x},${y}`) ?? 0) + 1);
    expect([...heaps.values()]).toEqual([4, 4, 4, 4]);
  });

  it("go to a place near their own: what is on the left stays on the left", () => {
    const squares = turned(begun(FULL, 16), BAR, SWEEPS[0]!);
    const full = begun(FULL, 16);
    // Counted from the left, a square of the first column ends in the first column of the bar.
    full.forEach((square, index) => {
      if (square.x === 0) expect(squares[index]!.x).toBe(0);
      if (square.x === 3) expect(squares[index]!.x).toBe(3);
    });
  });

  it("set off one after another along the way they are counted", () => {
    const squares = turned(begun(FULL, 16), FULL, SWEEPS[0]!);
    const turns = squares.map(({ turn }) => turn);
    expect(Math.min(...turns)).toBe(0);
    expect(Math.max(...turns)).toBe(1);
    // The leftmost column sets off before the rightmost.
    const of = (x: number) => squares.filter((square) => square.x === x).map(({ turn }) => turn);
    expect(Math.max(...of(0))).toBeLessThan(Math.min(...of(3)));
  });

  it("refuse a picture with more places than there are squares, or with none", () => {
    expect(() => turned(begun(DOT, 4), FULL, SWEEPS[0]!)).toThrow();
    expect(() => turned(begun(DOT, 4), ["..", ".."], SWEEPS[0]!)).toThrow();
  });
});
