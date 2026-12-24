import { describe, expect, it } from "vitest";
import { paidMark, shareSize, sumSize } from "../src/lib/podium.ts";

describe("the share written on a block of the podium", () => {
  it("is set at its full size while it fits", () => {
    expect(sumSize("€26.82", 3)).toBe(14);
    expect(sumSize("€9", 2)).toBe(14);
    expect(sumSize("$1,250.75", 3)).toBe(14);
  });

  it("gets smaller for a long sum, so the block doesn't cut it off", () => {
    const long = sumSize("ALL 6,238.50", 3);
    expect(long).toBeLessThan(14);
    // Twelve letters at a little over half their height each stay within the 84 pixels a block has for them.
    expect(12 * 0.58 * long).toBeLessThanOrEqual(84);
    expect(sumSize("RSD 1,234,567.89", 3)).toBeLessThan(long);
  });

  it("gets smaller on a block among many, which is narrower", () => {
    expect(sumSize("€1,250.75", 4)).toBeLessThan(sumSize("€1,250.75", 3));
    expect(sumSize("€1,250.75", 6)).toBeLessThan(sumSize("€1,250.75", 4));
    expect(sumSize("€26.82", 6)).toBe(14);
  });

  it("never gets too small to read", () => {
    expect(sumSize("RSD 123,456,789.00", 8)).toBe(9.5);
  });

  it("is a whole or a half pixel", () => {
    for (const text of ["ALL 6,238.50", "CHF 1,000", "€12,345.67"]) expect(Number.isInteger(sumSize(text, 4) * 2)).toBe(true);
  });
});

describe("the marks over the cats that paid", () => {
  it("are the word and the amount on one line while that fits over a block", () => {
    expect(paidMark(["€30"], 2)).toEqual({ size: 12, stacked: false });
    expect(paidMark(["742.99"], 3)).toEqual({ size: 12, stacked: false });
    expect(paidMark(["655", "742.99", "5,555"], 3)).toEqual({ size: 12, stacked: false });
  });

  it("get smaller letters for a long amount before they give up the line", () => {
    const long = paidMark(["12,345.67"], 3);
    expect(long.stacked).toBe(false);
    expect(long.size).toBeLessThan(12);
    expect(long.size).toBeGreaterThanOrEqual(10);
    // The word, a space and the amount stay within what a mark over a block of three has.
    expect((4 + 1 + 9) * 0.58 * long.size).toBeLessThanOrEqual(84);
  });

  it("put the amount under the word among many blocks, or when it is very long", () => {
    expect(paidMark(["742.99"], 5).stacked).toBe(true);
    expect(paidMark(["1,234,567.89"], 3).stacked).toBe(true);
    // Alone on its line a short amount is at its full size again.
    expect(paidMark(["742.99"], 5).size).toBe(12);
    expect(paidMark(["€30"], 6)).toEqual({ size: 12, stacked: false });
  });

  it("are all written the way the longest of them needs", () => {
    expect(paidMark(["5,000", "742.99", "6,757.51"], 5)).toEqual(paidMark(["6,757.51"], 5));
    expect(paidMark(["5,000", "6,757.51"], 5).stacked).toBe(true);
    expect(paidMark(["€9", "€1,250.75"], 3)).toEqual(paidMark(["€1,250.75"], 3));
  });

  it("are never too small to read", () => {
    expect(paidMark(["123,456,789.00"], 8).size).toBe(9);
  });
});

describe("the share in the head of someone's part", () => {
  it("is at its full size while it is short", () => {
    expect([shareSize("€26.82"), shareSize("€1,250.75")]).toEqual([24, 24]);
  });

  it("gets smaller as it gets longer, and leaves the name its room", () => {
    expect([shareSize("ALL 714.49"), shareSize("ALL 6,238.50"), shareSize("RSD 617,283.95")]).toEqual([22, 20, 18]);
    expect(shareSize("RSD 123,456,789.00")).toBe(18);
  });
});
