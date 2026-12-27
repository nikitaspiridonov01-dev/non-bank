// The ways of sharing an expense, each as a short scene that plays in a
// loop: cats on a plank, and coins that go where the money goes. A whole
// coin is paid, an outline of one is owed. Everything is counted in the
// squares the pictures are made of.

import type { Way } from "./draft.ts";

/**
 * Where a coin lies: in which pile, how high in it, and whether it is paid
 * or owed. One that is on its way from a pile to another is in the air:
 * `over` is how far from the left it flies, and `at` how high.
 */
export interface SceneCoin { pile: number; at: number; whole: boolean; over?: number }

/** One moment of a scene. */
export interface Frame {
  /** The coins by their number. One that isn't in the picture yet is null. */
  coins: readonly (SceneCoin | null)[];
  /** The cats that hop as this moment begins. */
  hops: readonly number[];
  /** The lines of the receipt, by the cat that takes each; null is nobody yet. */
  lines?: readonly (number | null)[];
}

export interface Scene {
  /** The cats, by how far from the left they stand. The first is the one who pays. */
  cats: readonly number[];
  /** The piles of coins, by how far from the left. */
  piles: readonly number[];
  /** Where the receipt stands, in the scene that has one. */
  receipt?: number;
  /** Where the post of a pair of scales stands, in the scene that has one: its two piles lie on the pans, and the scales lean to the heavier. */
  scales?: number;
  /** How long a moment lasts, in milliseconds. */
  beat: number;
  frames: readonly Frame[];
  /** The moment that says it best: what the scene shows when it stands still. */
  still: number;
}

/** How wide a scene is, a cat in it, and a coin. A pile stands close by its cat, a little in front of its side. */
export const WIDE = 90;
export const CAT = 20;
export const COIN = 10;
/** How high the ground of a scene lies, in squares from its top. */
export const GROUND = 30;

/**
 * How many pixels a square of a scene gets where there is so much room:
 * as many as fit, whole, and between two and four. Smaller, a cat is a
 * smudge; larger, it is bigger than the cats of the people themselves.
 */
export function sceneUnit(wide: number, tall: number): number {
  return Math.max(2, Math.min(4, Math.floor(wide / WIDE), Math.floor(tall / GROUND)));
}

/** A pair of scales: how wide a pan is, how high over the ground it hangs when both weigh the same, and how far it goes down under the heavier pile while the other goes up. */
export const PAN = 14;
export const LEVEL = 7;
export const TILT = 2;
/** How long the strings are that a pan hangs by, and how far the beam reaches to either side of the post, which is two squares wide. */
export const STRINGS = 9;
export const ARM = 12;

/** Which way the scales lean at a moment: -1 to the first pile, 1 to the second, 0 when both hold the same. A coin in the air weighs nothing. */
export function lean(frame: Frame): -1 | 0 | 1 {
  const lying = (pile: number) => frame.coins.filter((coin) => coin?.pile === pile && coin.over === undefined).length;
  return Math.sign(lying(1) - lying(0)) as -1 | 0 | 1;
}

/** How high over the ground a pile lies at a moment: on the ground, or on its pan where the scene has scales. */
export function lift(scene: Scene, frame: Frame, pile: number): number {
  if (scene.scales === undefined) return 0;
  return LEVEL + (pile === 0 ? 1 : -1) * lean(frame) * TILT;
}

const whole = (pile: number, at: number): SceneCoin => ({ pile, at, whole: true });
const owed = (pile: number, at: number): SceneCoin => ({ pile, at, whole: false });

/** The user's own expense: the coins are theirs, one after another. */
const own: Scene = {
  cats: [30], piles: [48], beat: 620, still: 5,
  frames: [0, 1, 2, 3, 4, 4, 4].map((count, moment) => ({
    coins: [0, 1, 2, 3].map((coin) => (coin < count ? whole(0, coin) : null)),
    hops: moment > 0 && moment <= 4 ? [0] : [],
  })),
};

/** Evenly: one has paid it all, then the pile comes apart into shares of the same height. */
const equal: Scene = (() => {
  const paid = [0, 1, 2, 3, 4, 5].map((coin) => whole(0, coin));
  const shared = [whole(0, 0), whole(0, 1), owed(1, 0), owed(1, 1), owed(2, 0), owed(2, 1)];
  return {
    cats: [2, 32, 62], piles: [19, 49, 79], beat: 850, still: 3,
    frames: [{ coins: paid, hops: [0] }, { coins: paid, hops: [] }, { coins: shared, hops: [1, 2] }, { coins: shared, hops: [] }, { coins: shared, hops: [] }],
  };
})();

/** By the items of a receipt: line by line it is said whose each is, and the piles grow by what they took. */
const items: Scene = (() => {
  const taken: readonly (readonly [coins: number, lines: readonly (number | null)[], hops: readonly number[]])[] = [
    [0, [null, null, null], []],
    [1, [0, null, null], [0]],
    [2, [0, 1, null], [1]],
    [3, [0, 1, 1], [1]],
    [3, [0, 1, 1], []],
    [3, [0, 1, 1], []],
  ];
  const all = [whole(0, 0), owed(1, 0), owed(1, 1)];
  return {
    receipt: 4, cats: [28, 60], piles: [45, 77], beat: 800, still: 4,
    frames: taken.map(([count, lines, hops]) => ({ coins: all.map((coin, i) => (i < count ? coin : null)), lines, hops })),
  };
})();

/**
 * Unevenly: the same coins lie now more on one side, now more on the other.
 * How much more is not written over them. A figure there was read as the
 * share of the expense that is being typed under it, which nobody has set
 * yet; the piles alone say that one is larger. So they never rest the same:
 * the coins go over one at a time, and the middle is only passed through.
 *
 * The piles lie on a pair of scales between the two cats, which lean to the
 * heavier: that is what this way has and no other, and it says "not the
 * same" before a single coin is counted.
 */
const amounts: Scene = (() => {
  const split = (mine: number) => [0, 1, 2, 3].map((coin) => (coin < mine ? whole(0, coin) : owed(1, 3 - coin)));
  /** A side has the most for four moments, and its cat hops as the last coin comes to it. */
  const most = (mine: number, cat: number): Frame[] => [0, 1, 2, 3].map((moment) => ({ coins: split(mine), hops: moment === 0 ? [cat] : [] }));
  const passing: Frame = { coins: split(2), hops: [] };
  return {
    cats: [4, 66], piles: [28, 52], scales: 44, beat: 475, still: 1,
    frames: [...most(3, 0), passing, ...most(1, 1), passing],
  };
})();

/**
 * For someone: what one has paid goes over to the other, coin by coin, as
 * what that one owes. Each is tossed: for a moment it is in the air between
 * the two, and that moment is the one the scene stands still at. A coin on
 * its way says where the money goes, and nothing has to point there.
 */
const forSomeone: Scene = (() => {
  /** Where a tossed coin is at the top of its way: between the cats, at the height of their chests. */
  const tossed: SceneCoin = { pile: 0, at: 5, whole: true, over: 41 };
  // The top one goes first, and lands at the bottom of the other pile.
  const coins = (landed: number, flying: boolean) => [0, 1, 2].map((coin) => {
    const turn = 2 - coin;
    return turn < landed ? owed(1, turn) : turn === landed && flying ? tossed : whole(0, coin);
  });
  /** Who paid hops as they toss one, the other as it lands. */
  const toss = (landed: number): Frame[] => [{ coins: coins(landed, true), hops: [0] }, { coins: coins(landed + 1, false), hops: [1] }];
  const rest = (landed: number): Frame => ({ coins: coins(landed, false), hops: [] });
  return {
    cats: [8, 56], piles: [25, 73], beat: 430, still: 3,
    frames: [rest(0), ...toss(0), ...toss(1), ...toss(2), rest(3), rest(3)],
  };
})();

export const SCENES: Readonly<Record<Way, Scene>> = { own, equal, items, amounts, for: forSomeone };

/**
 * Every scene has a sky of its own colour, and the skies lie over one
 * another in the order of the scenes. How much of the sky of the scene
 * `at` shows while the row stands at `turn`, which is a scene's number or
 * anything between two while it is turned: all of it from its own scene on,
 * and before that as much as the row has turned to it. So the one under the
 * scene in the middle is always whole, and the next comes over it.
 */
export const skyShows = (turn: number, at: number): number => Math.max(0, Math.min(1, turn - at + 1));

/** Where a coin that isn't in the picture yet will first lie: it comes down onto that place. */
export function firstPlace(scene: Scene, coin: number): SceneCoin | null {
  for (const frame of scene.frames) {
    const place = frame.coins[coin];
    // In the air is no place to come down onto.
    if (place && place.over === undefined) return place;
  }
  return null;
}
