import { describe, expect, it } from "vitest";
import { PILE, catSize, piles } from "../src/lib/bench.ts";

describe("the cats of an expense on their plank", () => {
  it("draws them in tens of pixels, smaller the more of them there are", () => {
    expect([1, 2, 3, 4, 5, 6].map((count) => catSize(count, false))).toEqual([70, 60, 50, 50, 40, 40]);
    // A short screen has no room to give.
    expect([1, 2, 4, 5, 6].map((count) => catSize(count, true))).toEqual([40, 40, 40, 30, 30]);
    for (let count = 1; count <= 6; count += 1) expect(catSize(count, false) % 10 + catSize(count, true) % 10).toBe(0);
  });

  it("puts a coin for every digit typed next to the one who pays", () => {
    const paid = (sum: number) => new Map([["me", sum]]);
    expect(piles(0, "", paid(0), 2)).toEqual(new Map());
    expect(piles(100, "1", paid(100), 2)).toEqual(new Map([["me", 1]]));
    expect(piles(1250, "12.5", paid(1250), 2)).toEqual(new Map([["me", 3]]));
    expect(piles(125_075, "1250.75", paid(125_075), 2)).toEqual(new Map([["me", 6]]));
    // Zeros in front are no coins, and neither is the point: half a euro is one coin.
    expect(piles(50, "0.5", paid(50), 2)).toEqual(new Map([["me", 1]]));
    expect(piles(5, "0.05", paid(5), 2)).toEqual(new Map([["me", 1]]));
  });

  it("never piles them higher than the pile goes", () => {
    expect(piles(123_456_789_012, "1234567890.12", new Map([["me", 123_456_789_012]]), 2).get("me")).toBe(PILE);
  });

  it("gives several payers a pile each, as high as their own sum has digits before the point", () => {
    const coins = piles(9000, "90", new Map([["me", 6000], ["mila", 3000], ["boris", 0]]), 2);
    expect(coins).toEqual(new Map([["me", 2], ["mila", 2]]));
    expect(piles(100_450, "1004.5", new Map([["me", 100_000], ["mila", 450]]), 2)).toEqual(new Map([["me", 4], ["mila", 1]]));
    // Less than one of the currency is still a coin.
    expect(piles(1050, "10.5", new Map([["me", 1000], ["mila", 50]]), 2)).toEqual(new Map([["me", 2], ["mila", 1]]));
    // A currency without cents: every digit of the sum is before the point.
    expect(piles(3000, "3000", new Map([["me", 2400], ["mila", 600]]), 0)).toEqual(new Map([["me", 4], ["mila", 3]]));
  });

  it("counts one payer among people who paid nothing as one payer", () => {
    expect(piles(1250, "12.5", new Map([["me", 0], ["mila", 1250]]), 2)).toEqual(new Map([["mila", 3]]));
  });
});
