// What a split comes to for one of its people.

import type { Minor } from "@nonbank/core";

export interface Transfer {
  from: string;
  to: string;
  amount: Minor;
}

export interface Upshot {
  /** Whom they pay, and how much. */
  gives: { to: string; amount: Minor }[];
  /** What comes back to them, from everyone together. */
  back: Minor;
  /** Whether it is the money of the one who looks: coming to them, going from them, or neither. */
  tone: "plus" | "minus" | "";
}

/** `transfers` are the payments that settle the split, see `transfers` of the core. */
export function upshot(transfers: readonly Transfer[], person: string, me: string): Upshot {
  const gives = transfers.filter(({ from }) => from === person).map(({ to, amount }) => ({ to, amount }));
  const gets = transfers.filter(({ to }) => to === person);
  const back = gets.reduce((sum, { amount }) => sum + amount, 0);
  if (gives.length > 0) return { gives, back: 0, tone: person === me ? "minus" : gives.some(({ to }) => to === me) ? "plus" : "" };
  if (back > 0) return { gives: [], back, tone: person === me ? "plus" : gets.some(({ from }) => from === me) ? "minus" : "" };
  return { gives: [], back: 0, tone: "" };
}
