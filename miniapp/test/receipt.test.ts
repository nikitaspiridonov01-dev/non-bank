import { DEFAULT_CATEGORIES, localDay } from "@nonbank/core";
import { type ParsedReceipt, makeItem } from "@nonbank/core/receipt";
import { describe, expect, it } from "vitest";
import { tallBands } from "../src/receipt/picture.ts";
import { toLines } from "../src/receipt/scanner.ts";
import { sharpen } from "../src/receipt/sharpen.ts";

const grey = (values: number[]) => Uint8ClampedArray.from(values.flatMap((v) => [v, v, v, 255]));
const light = (pixels: Uint8ClampedArray) => [...pixels].filter((_, i) => i % 4 === 0);

describe("sharpening", () => {
  it("leaves an even area even, with more contrast", () => {
    const paper = grey(Array(30 * 30).fill(228));
    sharpen(paper, 30, 30);
    expect(new Set(light(paper))).toEqual(new Set([236]));
    expect(paper[3]).toBe(255);
  });

  it("makes a thin stroke darker and the paper next to it lighter, the same in both directions", () => {
    const size = 21;
    const page = (dark: (x: number, y: number) => boolean) => grey(Array.from({ length: size * size }, (_, i) => (dark(i % size, Math.floor(i / size)) ? 120 : 200)));
    const across = page((_, y) => y === 10);
    const down = page((x) => x === 10);
    sharpen(across, size, size);
    sharpen(down, size, size);
    const [a, d] = [light(across), light(down)];
    const at = (pixels: number[], x: number, y: number) => pixels[y * size + x]!;
    expect(at(a, 10, 10)).toBeLessThan(80);
    expect(at(a, 10, 8)).toBeGreaterThan(206);
    expect(at(a, 10, 1)).toBeLessThan(207);
    for (let i = 0; i < size; i++) expect(Math.abs(at(a, 3, i) - at(d, i, 3))).toBeLessThanOrEqual(1);
    // Edges of the picture are not edges of the print.
    expect(at(a, 0, 8)).toBe(at(a, 10, 8));
  });
});

it("cuts a tall photo into wide bands and leaves others whole", () => {
  const photo = (width: number, height: number) => ({ image: {} as ImageBitmap, area: { x: 0, y: 0, width, height }, size: { width, height }, sharp: false });
  expect(tallBands(photo(3000, 4000), 1)).toBeNull();
  const bands = tallBands(photo(1000, 5000), 1)!;
  expect(bands).toHaveLength(4);
  expect(bands.every(({ sharp, size }) => sharp && size.width === 1000)).toBe(true);
  expect(tallBands(photo(1000, 5000), 1.6)![0]!.size.width).toBe(1600);
});

it("turns what was read into lines of a split", () => {
  const receipt: ParsedReceipt = {
    storeName: " Maxi ", date: null, totalAmount: 1200.5, currency: "rsd", suggestedCategory: "groceries", language: "sr",
    items: [
      makeItem({ name: "Mleko", quantity: 2, price: 150, total: 300 }), makeItem({ name: "Hleb", quantity: 1, total: 100.5 }),
      makeItem({ name: "Popust", total: -50 }), makeItem({ name: "Service charge", total: 80 }),
    ],
  };
  const hints = { currency: "EUR", categories: DEFAULT_CATEGORIES };
  const { lines, ...rest } = toLines(receipt, hints);
  expect(rest).toEqual({ store: "Maxi", currency: "RSD", category: DEFAULT_CATEGORIES[0], total: 120_050, bought: null });
  expect(lines.map(({ name, amount, kind, quantity }) => [name, amount, kind, quantity])).toEqual([
    ["Mleko", 30_000, "item", 2], ["Hleb", 10_050, "item", undefined], ["Popust", -5_000, "discount", undefined], ["Service charge", 8_000, "fee", undefined],
  ]);
  expect(toLines({ ...receipt, currency: "???" }, { ...hints, currency: "JPY" })).toMatchObject({ currency: "JPY", total: 1201 });
  // When it was bought is read against the day it is on this phone: what is still to come is misread.
  const day = (days: number) => localDay(Date.now() / 1000 + days * 86_400);
  expect(toLines({ ...receipt, date: `${day(-2)} 19:42` }, hints).bought).toBe(`${day(-2)}T19:42`);
  expect(toLines({ ...receipt, date: `${day(400)} 19:42` }, hints).bought).toBeNull();
});
