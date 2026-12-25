// The cats of an expense on their plank, and the coins that say who paid and who owes.

import type { Minor } from "@nonbank/core";

/** The most cats that stand side by side: more of them are a number at the end. */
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
/** Under this much room there is no place for a word over a cat; from `HIGH` on the cats are large: as much as a scene drawn four pixels to a square needs, so that the cats of the people are large where the cats of a scene are. */
export const LOW = 84;
const HIGH = 120;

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
