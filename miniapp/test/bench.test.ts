import { describe, expect, it } from "vitest";
import { PILE, THING, catSize, catSizeIn, coinUnit, fitted, piles, rowWidth, standing } from "../src/lib/bench.ts";

const map = (entries: Record<string, number>) => new Map(Object.entries(entries));
const pile = (coins: number, whole = coins) => ({ coins, whole });

describe("the cats of an expense on their plank", () => {
  it("draws them in tens of pixels, smaller the more of them there are", () => {
    expect([1, 2, 3, 4, 5, 6].map((count) => catSize(count, false))).toEqual([70, 60, 50, 50, 40, 30]);
    // A short screen has no room to give.
    expect([1, 2, 4, 5, 6].map((count) => catSize(count, true))).toEqual([40, 40, 40, 30, 30]);
    for (let count = 1; count <= 6; count += 1) expect(catSize(count, false) % 10 + catSize(count, true) % 10).toBe(0);
  });

  it("draws them larger under the sky of an expense, where the plank has the room", () => {
    const sizes = (wide: number, tall: number) => [1, 2, 3, 4, 5, 6].map((count) => catSizeIn(count, { wide, tall }));
    expect(sizes(393, 152)).toEqual([90, 80, 70, 50, 40, 30]);
    // Less above the plank, or a narrow phone: as on a card.
    expect(sizes(393, 100)).toEqual([70, 60, 50, 50, 40, 30]);
    expect(sizes(340, 152)).toEqual([70, 60, 50, 40, 40, 30]);
    // A short screen leaves 110 pixels over the plank: the scenes there are three pixels to a square, and the people's cats are no larger than theirs.
    expect(sizes(375, 110)).toEqual([70, 60, 50, 50, 40, 30]);
    expect(sizes(393, 134)).toEqual([90, 80, 70, 50, 40, 30]);
    // Hardly any: as on a short screen.
    expect(sizes(393, 70)).toEqual([40, 40, 40, 40, 30, 30]);
    // With their coins and the gaps between them, the cats of any number fit a phone of 360 pixels.
    for (const count of [1, 2, 3, 4, 5, 6]) {
      const cat = catSizeIn(count, { wide: 360, tall: 152 });
      expect(count * (cat + 3 + coinUnit(cat) * 10) + (count - 1) * 6).toBeLessThanOrEqual(360);
      expect(rowWidth(count, cat)).toBe(count * (cat + 3 + coinUnit(cat) * 10) + (count - 1) * 6);
    }
  });

  it("makes them smaller on a narrow plank, so that all of them stand on it whole", () => {
    const sizes = (wide: number, tall: number) => [1, 2, 3, 4, 5, 6].map((count) => catSizeIn(count, { wide, tall }));
    // Four of 50 pixels with their coins are 350 wide: on a phone of 320 they are a size smaller, and five likewise.
    expect(sizes(320, 152)).toEqual([70, 60, 50, 40, 30, 30]);
    expect(sizes(320, 100)).toEqual([70, 60, 50, 40, 30, 30]);
    for (const count of [1, 2, 3, 4, 5]) expect(rowWidth(count, catSizeIn(count, { wide: 320, tall: 108 }))).toBeLessThanOrEqual(320);
    // Where they fit, nothing changes.
    expect(sizes(360, 152)).toEqual([90, 80, 70, 50, 40, 30]);
    expect(sizes(393, 70)).toEqual([40, 40, 40, 40, 30, 30]);
    // A cat is never smaller than the smallest one, however many there are.
    expect(catSizeIn(6, { wide: 280, tall: 152 })).toBe(30);
  });

  it("gives a coin squares half as large as the cat's", () => {
    expect([30, 40, 50, 60, 70, 80, 90].map(coinUnit)).toEqual([2, 2, 3, 3, 3, 4, 4]);
  });
});

describe("a crowd on the plank", () => {
  it("is six at the most, or five and the number of the others", () => {
    expect([1, 5, 6, 7, 19].map((people) => standing(people))).toEqual([1, 5, 6, 5, 5]);
    expect([1, 5, 6, 7, 19].map((people) => standing(people, { wide: 393, tall: 152 }))).toEqual([1, 5, 6, 5, 5]);
  });

  it("is as many as fit a narrow phone whole, with their coins and that number", () => {
    // Six with their coins are 348 pixels wide.
    expect([5, 6, 7, 19].map((people) => standing(people, { wide: 320, tall: 108 }))).toEqual([5, 4, 4, 4]);
    for (const wide of [300, 320, 340, 344, 360, 375, 393, 430]) {
      for (const people of [2, 3, 4, 5, 6, 7, 15, 50]) {
        const shown = standing(people, { wide, tall: 152 });
        expect(rowWidth(shown, 30) + (shown < people ? 40 : 0), `${people} in ${wide}`).toBeLessThanOrEqual(wide);
      }
    }
  });
});

describe("what says which way an expense is shared, on the plank with its cats", () => {
  const ROOMS = [[393, 152], [430, 160], [375, 110], [360, 152], [320, 108], [393, 70]] as const;

  it("takes nothing from the cats as long as there is any way to", () => {
    for (const [wide, tall] of ROOMS) {
      for (const count of [2, 3, 4, 5, 6]) {
        const { cat, coin, thing, gap } = fitted(count, { wide, tall }, true);
        const told = `${count} in ${wide} by ${tall}`;
        const alone = catSizeIn(count, { wide, tall });
        // A size smaller at the most, and only in a crowd: two or three have room for it.
        expect(alone - cat, told).toBeLessThanOrEqual(count > 3 ? 10 : 0);
        if (thing === 0) { expect(cat, told).toBe(alone); continue; }
        // All of it is on the plank, with air to the edges of the screen.
        expect(count * (cat + 3 + coin * 10 + gap) + thing * THING.wide, told).toBeLessThanOrEqual(wide - 12);
        // It is a sign: seen well, and clearly smaller than those it is about.
        expect(thing, told).toBeGreaterThanOrEqual(2);
        expect(thing * THING.tall, told).toBeLessThanOrEqual(cat * 0.8);
      }
    }
  });

  it("is there on any phone of a usual size, whoever shares the expense", () => {
    for (const [wide, tall] of [[393, 152], [430, 160], [375, 110], [360, 152]] as const) {
      for (const count of [2, 3, 4, 5, 6]) expect(fitted(count, { wide, tall }, true).thing, `${count} in ${wide}`).toBeGreaterThan(0);
    }
  });

  it("changes nothing where there is none: an expense of one's own", () => {
    for (const [wide, tall] of ROOMS) {
      const cat = catSizeIn(1, { wide, tall });
      expect(fitted(1, { wide, tall }, false)).toEqual({ cat, coin: coinUnit(cat), thing: 0, gap: 6 });
    }
  });
});

describe("the coins on the plank", () => {
  it("drops a coin for every digit typed next to someone who pays for themselves", () => {
    const own = (total: number, typed: string) => piles(total, typed, map({ me: total }), map({ me: total }));
    expect(own(0, "")).toEqual(new Map());
    expect(own(100, "1")).toEqual(map({ me: pile(1) } as never));
    expect(own(1250, "12.5")).toEqual(new Map([["me", pile(3)]]));
    expect(own(125_075, "1250.75")).toEqual(new Map([["me", pile(6)]]));
    // Zeros in front are no coins, and neither is the point: half a euro is one coin.
    expect(own(50, "0.5")).toEqual(new Map([["me", pile(1)]]));
    expect(own(5, "0.05")).toEqual(new Map([["me", pile(1)]]));
  });

  it("never piles them higher than the pile goes", () => {
    expect(piles(123_456_789_012, "1234567890.12", map({ me: 123_456_789_012 }), map({ me: 123_456_789_012 })).get("me")).toEqual(pile(PILE));
  });

  it("gives everyone their share: whole coins to the one who paid, outlines to those who owe", () => {
    // Mila paid 60 for three, evenly: three piles of one height, hers alone is paid for.
    expect(piles(6000, "60", map({ me: 2000, mila: 2000, boris: 2000 }), map({ mila: 6000 }))).toEqual(
      new Map([["me", pile(2, 0)], ["mila", pile(2, 2)], ["boris", pile(2, 0)]]));
    // An odd cent makes no pile higher.
    expect(piles(1000, "10", map({ me: 334, mila: 333, boris: 333 }), map({ me: 1000 }))).toEqual(
      new Map([["me", pile(2, 2)], ["mila", pile(2, 0)], ["boris", pile(2, 0)]]));
  });

  it("makes a larger share a higher pile, and the smallest still a coin", () => {
    const coins = piles(120_000, "1200", map({ me: 60_000, mila: 40_000, boris: 20_000, dan: 100 }), map({ me: 120_000 }));
    expect(coins).toEqual(new Map([["me", pile(4, 4)], ["mila", pile(3, 0)], ["boris", pile(1, 0)], ["dan", pile(1, 0)]]));
  });

  it("leaves someone without a share without a pile, also the one who paid for another", () => {
    // Paid for Mila: all of it is hers to give back.
    expect(piles(3000, "30", map({ mila: 3000 }), map({ me: 3000 }))).toEqual(new Map([["mila", pile(2, 0)]]));
    expect(piles(3000, "30", map({ me: 3000, mila: 0 }), map({ me: 3000 }))).toEqual(new Map([["me", pile(2, 2)]]));
  });

  it("fills a pile as far as its owner paid for it when two paid", () => {
    // 90 shared by two: one paid 60 and is covered, the other paid 30 of their 45.
    const coins = piles(9000, "9000", map({ me: 4500, mila: 4500 }), map({ me: 6000, mila: 3000 }));
    expect(coins).toEqual(new Map([["me", pile(4, 4)], ["mila", pile(4, 3)]]));
    // Paid more than a share: the pile is still the share, all of it whole.
    expect(piles(9000, "90", map({ me: 1000, mila: 8000 }), map({ me: 9000 })).get("me")).toEqual(pile(1, 1));
  });

  it("shows only what was paid while the shares are not settled", () => {
    expect(piles(1250, "12.5", null, map({ mila: 1250 }))).toEqual(new Map([["mila", pile(3)]]));
    // Two paid: the larger sum is the higher pile.
    expect(piles(9000, "9000", null, map({ me: 6000, mila: 3000, boris: 0 }))).toEqual(new Map([["me", pile(4)], ["mila", pile(2)]]));
    expect(piles(1250, "12.5", null, new Map())).toEqual(new Map());
  });
});
