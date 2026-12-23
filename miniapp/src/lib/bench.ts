// The cats of an expense on their plank, and the coins next to whoever pays.

import type { Minor } from "@nonbank/core";

/** The most cats that stand side by side: more of them are a number at the end. */
export const MOST = 6;
/** The tallest pile of coins. */
export const PILE = 8;

/**
 * How large a cat is among so many, in tens of pixels: that keeps its
 * squares whole. A short screen has no room to give.
 */
export function catSize(count: number, short: boolean): number {
  if (short) return count >= 5 ? 30 : 40;
  return count === 1 ? 70 : count === 2 ? 60 : count <= 4 ? 50 : 40;
}

/**
 * How many coins lie next to whom. With one payer it is a coin for every
 * digit typed, so each key drops one or takes one away. Several payers get
 * as many as their own sum has digits before the point. Without an amount
 * there are none.
 */
export function piles(total: Minor, typed: string, paid: ReadonlyMap<string, Minor>, decimals: number): Map<string, number> {
  if (total <= 0) return new Map();
  const digits = typed.replace(/\D/g, "").replace(/^0+/, "").length;
  const payers = [...paid].filter(([, sum]) => sum > 0);
  return new Map(payers.map(([id, sum]) => [id, Math.min(PILE, Math.max(1, payers.length === 1 ? digits : String(sum).length - decimals))]));
}
