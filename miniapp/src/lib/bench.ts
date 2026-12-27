// The cats of an expense on their plank, and the coins that say who paid and who owes.

import type { Minor } from "@nonbank/core";

/** The most cats that stand side by side: more of them are a number at the end (see `standing`). */
export const MOST = 6;
/** The tallest pile of coins. */
export const PILE = 7;

/**
 * How large a cat is among so many, in tens of pixels: that keeps its
 * squares whole. Everyone may have a pile next to them, so six are smaller
 * than five. A short screen has no room to give.
 */
export function catSize(count: number, short: boolean): number {
  if (short) return count >= 5 ? 30 : 40;
  return count === 1 ? 70 : count === 2 ? 60 : count <= 4 ? 50 : count === 5 ? 40 : 30;
}

/** The room a plank has for those who stand on it, in pixels: how wide it is, and how much is above it. */
export interface Room { wide: number; tall: number }

/**
 * How large a cat is on a plank that says how much room it has: under the
 * sky of an expense there is more of it than on a card. With little above
 * the plank the cats are those of a short screen.
 */
export function catSizeIn(count: number, room: Room): number {
  const large = room.tall >= HIGH && room.wide >= 350 && count <= 3;
  let size = room.tall < LOW ? catSize(count, true) : large ? (count === 1 ? 90 : count === 2 ? 80 : 70) : catSize(count, false);
  // On a narrow plank they still stand on it whole, each with their coins: smaller, down to the smallest a cat gets.
  while (size > SMALLEST && rowWidth(count, size) > room.wide) size -= 10;
  return size;
}
/** How wide a row of cats is with a pile of coins next to each and the gaps between them. */
export function rowWidth(count: number, cat: number): number {
  return count * (cat + 3 + coinUnit(cat) * 10) + (count - 1) * 6;
}
const SMALLEST = 30;
/** How wide the number of the others is at its longest, "+46", and what keeps it from the last cat. */
const NUMBER = 40;

/** How many of so many people stand on a plank: all of them where they fit, and otherwise as many as leave room for the number of the others. */
export function standing(people: number, room?: Room): number {
  const fits = (cats: number, more: number) => !room || rowWidth(cats, SMALLEST) + more <= room.wide;
  if (people <= MOST && fits(people, 0)) return people;
  let shown = Math.min(people, MOST) - 1;
  while (shown > 1 && !fits(shown, NUMBER)) shown -= 1;
  return shown;
}
/** Under this much room there is no place for a word over a cat; from `HIGH` on the cats are large: as much as a scene drawn four pixels to a square needs, so that the cats of the people are large where the cats of a scene are. */
export const LOW = 84;
const HIGH = 120;

/** How wide the widest of the things is that say which way it is shared (Thing.tsx), and how tall the tallest, in squares of their own. */
export const THING = { wide: 13, tall: 11 } as const;
/** How near those at the ends come to the edges of the screen. */
const EDGE = 6;

/** How large a plank is filled: the cats, a square of a coin, a square of the thing, and the gaps between them all. No thing has no size. */
export interface Fit { cat: number; coin: number; thing: number; gap: number }

/**
 * Everything on a plank in its size, with a thing among the cats that says
 * which way the expense is shared. The cats stay as large as they are
 * without it as long as there is any way to: first the thing gets smaller,
 * then the coins, then the gaps, and only then the cats. A thing is a good
 * deal smaller than a cat: it is a sign, and they are who it is about. On
 * the narrowest phones a crowd leaves no room for it, and it isn't there.
 */
export function fitted(count: number, room: Room, thing: boolean): Fit {
  const most = catSizeIn(count, room);
  const alone: Fit = { cat: most, coin: coinUnit(most), thing: 0, gap: 6 };
  if (!thing) return alone;
  for (let cat = most; cat >= SMALLEST; cat -= 10) {
    for (const gap of [6, 3, 0]) {
      for (const coin of coinUnit(cat) > 2 ? [coinUnit(cat), coinUnit(cat) - 1] : [2]) {
        const left = room.wide - 2 * EDGE - count * (cat + 3 + coin * 10 + gap);
        const side = Math.min(4, Math.floor((cat * 0.8) / THING.tall), Math.floor(left / THING.wide));
        if (side >= (cat >= 50 ? 3 : 2)) return { cat, coin, thing: side, gap };
      }
    }
  }
  return alone;
}

/** A square of a coin is half a square of a cat, or as near to it as whole pixels get. */
export function coinUnit(cat: number): number {
  return cat >= 80 ? 4 : cat >= 50 ? 3 : 2;
}

export interface Pile {
  /** How many coins lie there. */
  coins: number;
  /** How many of them the person has paid themselves. The others are only outlines: owed to whoever paid. */
  whole: number;
}

/**
 * The coins on the plank. Everyone's pile is their share of the expense: as
 * high as that share is next to the largest one, and the largest as high as
 * the amount has digits, so that every key drops a coin or takes one. A coin
 * is whole where its owner has paid for it, and an outline where they owe it.
 *
 * `shares` is null while the shares are not settled yet: then only what was
 * paid is known, and it lies whole next to whoever paid it.
 */
export function piles(total: Minor, typed: string, shares: ReadonlyMap<string, Minor> | null, paid: ReadonlyMap<string, Minor>): Map<string, Pile> {
  if (total <= 0) return new Map();
  const height = Math.min(PILE, Math.max(1, typed.replace(/\D/g, "").replace(/^0+/, "").length));
  const scaled = (sums: ReadonlyMap<string, Minor>): [string, number][] => {
    const most = Math.max(...sums.values(), 0);
    return [...sums].filter(([, sum]) => sum > 0).map(([id, sum]) => [id, Math.max(1, Math.round((height * sum) / most))]);
  };
  if (!shares) return new Map(scaled(paid).map(([id, coins]) => [id, { coins, whole: coins }]));
  return new Map(scaled(shares).map(([id, coins]) => {
    const share = shares.get(id)!;
    return [id, { coins, whole: Math.round((coins * Math.min(paid.get(id) ?? 0, share)) / share) }];
  }));
}
