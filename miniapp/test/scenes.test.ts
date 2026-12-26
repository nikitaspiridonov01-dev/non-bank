import { describe, expect, it } from "vitest";
import { CAT, COIN, GROUND, SCENES, WIDE, firstPlace, sceneUnit } from "../src/lib/scenes.ts";

const ways = Object.entries(SCENES);
/** How many coins lie in each pile at a moment, and how many of them are paid. One in the air lies in none. */
const piles = (scene: (typeof SCENES)["own"], moment: number) => scene.piles.map((_, pile) => {
  const coins = scene.frames[moment]!.coins.filter((coin) => coin?.pile === pile && coin.over === undefined);
  return { coins: coins.length, whole: coins.filter((coin) => coin!.whole).length };
});

describe("the scenes of the ways to share", () => {
  it.each(ways)("%s: everything stands within the scene, cats apart from each other", (_, scene) => {
    expect(scene.cats.length).toBe(scene.piles.length);
    for (const [i, cat] of scene.cats.entries()) {
      expect(cat).toBeGreaterThanOrEqual(0);
      expect(cat + CAT).toBeLessThanOrEqual(WIDE);
      const next = scene.cats[i + 1];
      if (next !== undefined) expect(next).toBeGreaterThanOrEqual(cat + CAT);
      // A pile stands at its own cat's side, before the next cat.
      const pile = scene.piles[i]!;
      expect(pile).toBeGreaterThan(cat + CAT / 2);
      expect(pile + COIN).toBeLessThanOrEqual(WIDE);
      if (next !== undefined) expect(pile + COIN).toBeLessThanOrEqual(next);
    }
  });

  it.each(ways)("%s: coins lie in piles without holes, no two in one place, and never change their number", (_, scene) => {
    const count = scene.frames[0]!.coins.length;
    for (const frame of scene.frames) {
      expect(frame.coins.length).toBe(count);
      const seen = new Set<string>();
      for (const coin of frame.coins) {
        if (!coin) continue;
        expect(scene.piles[coin.pile]).toBeDefined();
        seen.add(coin.over === undefined ? `${coin.pile}:${coin.at}` : `air:${coin.over}:${coin.at}`);
      }
      expect(seen.size).toBe(frame.coins.filter(Boolean).length);
      for (const [pile] of scene.piles.entries()) {
        const heights = frame.coins.filter((coin) => coin?.pile === pile && coin.over === undefined).map((coin) => coin!.at).sort((a, b) => a - b);
        expect(heights).toEqual(heights.map((_, i) => i));
      }
      for (const cat of frame.hops) expect(scene.cats[cat]).toBeDefined();
    }
    expect(scene.frames[scene.still]).toBeDefined();
    // Every coin has a place to come down onto.
    for (let coin = 0; coin < count; coin += 1) expect(firstPlace(scene, coin)).not.toBeNull();
  });

  it("one's own: every coin is paid by the only cat", () => {
    expect(piles(SCENES.own, SCENES.own.still)).toEqual([{ coins: 4, whole: 4 }]);
    expect(piles(SCENES.own, 0)).toEqual([{ coins: 0, whole: 0 }]);
  });

  it("evenly: one pays it all, then everyone has the same, and only the payer's is paid", () => {
    expect(piles(SCENES.equal, 0)).toEqual([{ coins: 6, whole: 6 }, { coins: 0, whole: 0 }, { coins: 0, whole: 0 }]);
    expect(piles(SCENES.equal, SCENES.equal.still)).toEqual([{ coins: 2, whole: 2 }, { coins: 2, whole: 0 }, { coins: 2, whole: 0 }]);
  });

  it("by items: a pile grows with every line its cat takes", () => {
    const scene = SCENES.items;
    for (const [moment, frame] of scene.frames.entries()) {
      const taken = scene.cats.map((_, cat) => frame.lines!.filter((line) => line === cat).length);
      expect(piles(scene, moment).map(({ coins }) => coins)).toEqual(taken);
    }
    expect(scene.frames[scene.still]!.lines).toEqual([0, 1, 1]);
    expect(scene.receipt).toBeDefined();
  });

  it("unevenly: the same coins lie more on one side, then more on the other, and the piles never rest the same", () => {
    const scene = SCENES.amounts;
    const sides = scene.frames.map((_, moment) => piles(scene, moment));
    for (const [mine, theirs] of sides) {
      expect(mine!.coins + theirs!.coins).toBe(4);
      // What lies by the one who paid is paid; what lies by the other is owed.
      expect([mine!.whole, theirs!.whole]).toEqual([mine!.coins, 0]);
    }
    // Now one has the most, now the other.
    const most = sides.map(([mine, theirs]) => Math.sign(mine!.coins - theirs!.coins));
    expect(new Set(most)).toEqual(new Set([1, 0, -1]));
    for (const [moment, side] of most.entries()) {
      const next = (moment + 1) % most.length;
      // Level is only passed through: for one moment, a coin at a time, on the way from one side to the other.
      if (side === 0) {
        expect(most[next]).not.toBe(0);
        expect(most[next]).toBe(-most[(moment + most.length - 1) % most.length]!);
      }
      const moved = scene.frames[moment]!.coins.filter((coin, i) => coin!.pile !== scene.frames[next]!.coins[i]!.pile);
      expect(moved.length).toBeLessThanOrEqual(1);
      // The cat that has the most now hops as it gets there, and only then.
      const was = most[(moment + most.length - 1) % most.length];
      expect(scene.frames[moment]!.hops).toEqual(side !== 0 && was !== side ? [side > 0 ? 0 : 1] : []);
    }
    // A coin in flight is not what the scene stands still on.
    expect(most[scene.still]).not.toBe(0);
    expect(scene.frames[scene.still]!.hops).toEqual([]);
  });

  it.each(ways)("%s: nothing is written in it, so no figure can be taken for the expense's own", (_, scene) => {
    for (const frame of scene.frames) expect(Object.keys(frame).sort()).toEqual(frame.lines ? ["coins", "hops", "lines"] : ["coins", "hops"]);
  });

  it("for someone: what one paid ends up as what the other owes, all of it", () => {
    const scene = SCENES.for;
    expect(piles(scene, 0)).toEqual([{ coins: 3, whole: 3 }, { coins: 0, whole: 0 }]);
    expect(piles(scene, scene.frames.length - 1)).toEqual([{ coins: 0, whole: 0 }, { coins: 3, whole: 0 }]);
  });

  it("for someone: a coin on its way is what says where the money goes", () => {
    const scene = SCENES.for;
    const flying = (moment: number) => scene.frames[moment]!.coins.filter((coin) => coin?.over !== undefined);
    // Standing still, one is paid, one is in the air and one is owed: all of the story at a glance.
    expect(piles(scene, scene.still)).toEqual([{ coins: 1, whole: 1 }, { coins: 1, whole: 0 }]);
    expect(flying(scene.still).length).toBe(1);
    // One at a time, and each of the three once.
    expect(scene.frames.map((_, moment) => flying(moment).length)).toEqual([0, 1, 0, 1, 0, 1, 0, 0, 0]);
    for (const frame of scene.frames) {
      for (const coin of frame.coins) {
        if (coin?.over === undefined) continue;
        // Paid money, between the two cats and over every pile.
        expect(coin.whole).toBe(true);
        expect(coin.over).toBeGreaterThanOrEqual(scene.cats[0]! + CAT);
        expect(coin.over + COIN).toBeLessThanOrEqual(scene.cats[1]!);
        expect(coin.at).toBeGreaterThan(3);
      }
    }
    // Who paid hops as they toss it, the other one as it lands.
    expect(scene.frames.map(({ hops }) => hops.join())).toEqual(["", "0", "1", "0", "1", "0", "1", "", ""]);
    // The others have no coin in the air: theirs are handed out, not tossed.
    for (const [way, other] of ways) if (way !== "for") expect(other.frames.every(({ coins }) => coins.every((coin) => coin?.over === undefined))).toBe(true);
  });

  it("a coin yet to come is found by where it first lies", () => {
    expect(firstPlace(SCENES.own, 2)).toEqual({ pile: 0, at: 2, whole: true });
    expect(firstPlace(SCENES.items, 1)).toEqual({ pile: 1, at: 0, whole: false });
    expect(firstPlace(SCENES.own, 9)).toBeNull();
  });
});

describe("the size of a scene", () => {
  it("is as many whole pixels a square as the place has room for, between two and four", () => {
    expect(sceneUnit(393, 152)).toBe(4);
    expect(sceneUnit(360, 152)).toBe(4);
    expect(sceneUnit(359, 152)).toBe(3);
    expect(sceneUnit(393, 100)).toBe(3);
    expect(sceneUnit(393, 68)).toBe(2);
    // Never smaller than a cat can be drawn, never larger than the cats of the people themselves.
    expect([sceneUnit(200, 40), sceneUnit(900, 400)]).toEqual([2, 4]);
    expect([WIDE * 4, GROUND * 4]).toEqual([360, 120]);
  });
});
