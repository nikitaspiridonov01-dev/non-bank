import type { Minor } from "@nonbank/core";

/** A friend with an open debt, as the seesaw of the first page takes them. */
export interface Rider {
  id: string;
  name: string;
  /** In the main currency; positive is owed to the user. */
  amount: Minor;
  /** Some of it was turned into the main currency at a rate: it is about that much. */
  about?: boolean;
}

/** A seat of the beam: a friend, or everyone of a side there was no seat for. */
export type Seated = { rider: Rider; rest?: undefined } | { rest: Rider[]; rider?: undefined };

/** Seats on a half of the beam. */
export const SEATS = 3;

/**
 * One side of the beam, from its end: the heaviest sits there. With more
 * friends than seats the lightest share the last one, so nobody who weighs
 * on the beam is missing from it.
 */
export function seated(riders: readonly Rider[], seats = SEATS): Seated[] {
  const sorted = [...riders].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  if (sorted.length <= seats) return sorted.map((rider) => ({ rider }));
  return [...sorted.slice(0, seats - 1).map((rider) => ({ rider })), { rest: sorted.slice(seats - 1) }];
}

export interface Side { amount: Minor; about: boolean }

/**
 * What each side of the beam comes to. Only when there are both: with one
 * of them it is the total the page begins with, and saying it twice tells
 * nothing.
 */
export function sides(riders: readonly Rider[]): { owed: Side; owe: Side } | null {
  const sum = (side: Rider[]): Side => ({
    amount: side.reduce((all, { amount }) => all + Math.abs(amount), 0),
    about: side.some(({ about }) => about === true),
  });
  const owed = riders.filter(({ amount }) => amount > 0);
  const owe = riders.filter(({ amount }) => amount < 0);
  return owed.length > 0 && owe.length > 0 ? { owed: sum(owed), owe: sum(owe) } : null;
}

/** A name for the tag over a cat: whole while it is short, the first word of a longer one. */
export function tag(name: string): string {
  const words = name.trim().split(/\s+/);
  const whole = words.join(" ");
  return whole.length <= 8 ? whole : words[0]!;
}
