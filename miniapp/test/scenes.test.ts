import { describe, expect, it } from "vitest";
import { CAT, COIN, GROUND, SCENES, WIDE, firstPlace, sceneUnit } from "../src/lib/scenes.ts";

const ways = Object.entries(SCENES);
/** How many coins lie in each pile at a moment, and how many of them are paid. */
const piles = (scene: (typeof SCENES)["own"], moment: number) => scene.piles.map((_, pile) => {
  const coins = scene.frames[moment]!.coins.filter((coin) => coin?.pile === pile);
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
        seen.add(`${coin.pile}:${coin.at}`);
      }
      expect(seen.size).toBe(frame.coins.filter(Boolean).length);
      for (const [pile] of scene.piles.entries()) {
        const heights = frame.coins.filter((coin) => coin?.pile === pile).map((coin) => coin!.at).sort((a, b) => a - b);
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

  it("unevenly: the piles say what part each is, and the parts are the whole", () => {
    const scene = SCENES.amounts;
    for (const [moment, frame] of scene.frames.entries()) {
      const [mine, theirs] = piles(scene, moment);
      expect(mine!.coins + theirs!.coins).toBe(4);
      expect(frame.says).toEqual([`${mine!.coins * 25}%`, `${theirs!.coins * 25}%`]);
      expect([mine!.whole, theirs!.whole]).toEqual([mine!.coins, 0]);
    }
    const [mine, theirs] = piles(scene, scene.still);
    expect(mine!.coins).not.toBe(theirs!.coins);
  });

  it("for someone: what one paid ends up as what the other owes, all of it", () => {
    const scene = SCENES.for;
    expect(piles(scene, 0)).toEqual([{ coins: 3, whole: 3 }, { coins: 0, whole: 0 }]);
    expect(piles(scene, scene.still)).toEqual([{ coins: 0, whole: 0 }, { coins: 3, whole: 0 }]);
    expect(scene.arrow).toBeDefined();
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
