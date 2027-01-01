// Fewer transfers in a group.
//
// Debts are between two people: what stands between Ann and Bob is the sum
// of what moved between the two of them (debts.ts). So when Ann owes Bob 10
// and Bob owes Cy 10, two transfers are asked for where one would do: Ann
// pays Cy, and Bob is out of it. A group can be asked to see to that, and is
// unless someone says otherwise: its debts are then put another way, such
// that everyone pays or gets as much as before, in fewer transfers, and to
// or from other people than they shared things with.
//
// What stands between two people is worked out by the app of each of them,
// from the splits it has, and nobody's app has them all: what Bob and Cy
// share without Ann is none of Ann's business, and her app never sees it.
// So each app says what stands between its user and everyone else in the
// group (`Books`), the server puts what they say together and makes one
// plan of it (`planOf`), and each app gets the plan back with what it
// changes for its user: so much more owed by this one, so much less by that
// one. Those are added to what the app works out itself. They come to
// nothing in sum for every person, so whatever an app has not said yet, or
// the plan does not know yet, is still owed as it was, and nobody's total is
// ever wrong.

import type { Transfer } from "./debts.ts";
import type { Minor } from "./money.ts";
import { compareIds } from "./split.ts";

/** Between two there is nothing to shorten: it takes three who take part. */
export const SIMPLE_FROM = 3;

/**
 * Who of a group takes part when its debts are simplified: those who see
 * the group, and friends without Telegram, whose debts are kept by the ones
 * who do. Not someone on Telegram who was put into it and has not come yet:
 * their own app knows nothing of the group, and would go on showing what
 * they owe the way it was.
 */
export const takingPart = (people: readonly string[], joined: readonly string[]): string[] =>
  people.filter((id) => !id.startsWith("u") || joined.includes(id));

/** What one person's app says stands in a group whose debts are simplified. */
export interface Books {
  /** Between them and each of the others, by currency: positive is owed to the one who says it. */
  mine: [person: string, currency: string, amount: Minor][];
  /**
   * What friends without Telegram owe each other by the splits this one
   * made: who owes, whom, and how much. Nobody's app counts these as a debt
   * of its user, and each split has one maker, so each is said once.
   */
  others: [from: string, to: string, currency: string, amount: Minor][];
}

/** Someone who takes part. */
export interface Taker {
  id: string;
  /** What their app has said. Null: nothing yet. Undefined: they have no app, being a friend without Telegram. */
  books?: Books | null | undefined;
}

/** `from` pays `to`. */
export type Move = [from: string, to: string, currency: string, amount: Minor];
/** What a plan changes between someone and this person: so much more is owed to them by the person, or, below zero, so much more by them. */
export type Shift = [person: string, currency: string, amount: Minor];

/**
 * The same debts in fewer transfers. Nobody pays or gets more or less than
 * before in sum.
 *
 * What is there is kept as far as it can be, so that nobody is sent to pay
 * a stranger for no reason. First everyone who both owes and is owed is
 * taken out of the middle: who owes them pays whom they owe, the largest to
 * the largest. Then, where two who owe each pay the same two people, money
 * is moved round that circle until one of the four transfers is gone. What
 * is left are at most as many transfers as people, less one.
 *
 * Everyone who asks gets the same answer: ties are broken by id.
 */
export function simplify(debts: Iterable<readonly [from: string, to: string, amount: Minor]>): Transfer[] {
  /** `owes.get(a).get(b)`: what `a` owes `b`. Between two people it goes one way only. */
  const owes = new Map<string, Map<string, Minor>>();
  const sum = (from: string, to: string): Minor => owes.get(from)?.get(to) ?? 0;
  const set = (from: string, to: string, amount: Minor) => {
    if (!owes.has(from)) owes.set(from, new Map());
    if (amount === 0) owes.get(from)!.delete(to);
    else owes.get(from)!.set(to, amount);
  };
  const put = (from: string, to: string, amount: Minor): void => {
    if (amount === 0 || from === to) return;
    if (amount < 0) return put(to, from, -amount);
    const back = sum(to, from);
    set(to, from, Math.max(back - amount, 0));
    set(from, to, sum(from, to) + Math.max(amount - back, 0));
  };
  const people = new Set<string>();
  for (const [from, to, amount] of debts) {
    people.add(from).add(to);
    put(from, to, amount);
  }
  const all = [...people].sort(compareIds);
  const largest = (sums: [string, Minor][]) => sums.sort((a, b) => b[1] - a[1] || compareIds(a[0], b[0]))[0];

  // Out of the middle. Whoever is done with owes only or is owed only, and stays so: what is added later never turns them round.
  for (const middle of all) {
    for (;;) {
      const to = largest([...(owes.get(middle) ?? [])]);
      const from = largest(all.flatMap((one): [string, Minor][] => (sum(one, middle) > 0 ? [[one, sum(one, middle)]] : [])));
      if (!to || !from) break;
      const amount = Math.min(from[1], to[1]);
      set(from[0], middle, from[1] - amount);
      set(middle, to[0], to[1] - amount);
      put(from[0], to[0], amount);
    }
  }

  // Round the circles. Each turn takes one transfer away, so it ends.
  for (;;) {
    const next = new Map<string, string[]>();
    for (const [from, sums] of owes) {
      for (const to of sums.keys()) {
        next.set(from, [...(next.get(from) ?? []), to]);
        next.set(to, [...(next.get(to) ?? []), from]);
      }
    }
    const circle = circleIn(next);
    if (!circle) break;
    // One by one round it, each transfer is between the two who stand next to each other.
    const sides = circle.map((one, i) => {
      const other = circle[(i + 1) % circle.length]!;
      return sum(one, other) > 0 ? { from: one, to: other, amount: sum(one, other) } : { from: other, to: one, amount: sum(other, one) };
    });
    // Every second one gets less, the others as much more: the smallest of all is among those that get less, and is gone.
    const least = sides.reduce((at, side, i) => (side.amount < sides[at]!.amount ? i : at), 0);
    const by = sides[least]!.amount;
    sides.forEach(({ from, to, amount }, i) => set(from, to, amount + (i % 2 === least % 2 ? -by : by)));
  }

  return [...owes].flatMap(([from, sums]) => [...sums].map(([to, amount]) => ({ from, to, amount })))
    .sort((a, b) => compareIds(a.from, b.from) || compareIds(a.to, b.to));
}

/** People who stand in a circle, each next to the following one and the last next to the first, if there are such. */
function circleIn(next: ReadonlyMap<string, readonly string[]>): string[] | null {
  const seen = new Set<string>();
  const path: string[] = [];
  const walk = (one: string, cameFrom: string | null): string[] | null => {
    seen.add(one);
    path.push(one);
    for (const other of [...(next.get(one) ?? [])].sort(compareIds)) {
      if (other === cameFrom) continue;
      const at = path.indexOf(other);
      if (at >= 0) return path.slice(at);
      if (seen.has(other)) continue;
      const found = walk(other, one);
      if (found) return found;
    }
    path.pop();
    return null;
  };
  for (const one of [...next.keys()].sort(compareIds)) {
    if (seen.has(one)) continue;
    const found = walk(one, null);
    if (found) return found;
  }
  return null;
}

/** What went into a plan and what came of it. */
export interface Plan {
  /** Who pays whom, for everyone who takes part. */
  moves: Move[];
  /** What it changes for one of them: added to what stands between them and each of the others, it gives what the plan says. */
  shifts: (me: string) => Shift[];
}

/**
 * One plan for a group, from what the apps of its people say.
 *
 * Two apps speak of what stands between their two users, and may not agree:
 * one of them has not looked for news yet. Then only what both of them say
 * goes into the plan, which is the smaller sum, or nothing where they name
 * different directions. An app that has said nothing at all is taken to
 * agree. The rest is not lost: it stays owed between the two as it was,
 * because every app adds its own shifts to its own sums.
 */
export function planOf(takers: readonly Taker[]): Plan {
  const here = new Set(takers.map(({ id }) => id));
  /** What `a` says `b` owes them. Undefined: `a` says nothing, or has no app. */
  const said = new Map<string, Map<string, Minor> | null>();
  /** Between two without an app, in the order of their ids: positive, the second owes the first. */
  const apart = new Map<string, Minor>();
  const key = (...parts: string[]) => parts.join(" ");
  const currencies = new Set<string>();
  for (const { id, books } of takers) {
    if (books === undefined) continue;
    const sums = new Map<string, Minor>();
    said.set(id, books === null ? null : sums);
    for (const [person, currency, amount] of books?.mine ?? []) {
      if (person === id || !here.has(person)) continue;
      currencies.add(currency);
      sums.set(key(person, currency), (sums.get(key(person, currency)) ?? 0) + amount);
    }
    for (const [from, to, currency, amount] of books?.others ?? []) {
      if (from === to || !here.has(from) || !here.has(to)) continue;
      currencies.add(currency);
      const [first, second] = compareIds(from, to) < 0 ? [from, to] : [to, from];
      apart.set(key(first, second, currency), (apart.get(key(first, second, currency)) ?? 0) + (from === second ? amount : -amount));
    }
  }
  const ids = [...here].sort(compareIds);
  /** What `b` owes `a` as far as it goes into the plan, for `a` before `b`. */
  const agreed = (a: string, b: string, currency: string): Minor => {
    const [mine, theirs] = [said.get(a), said.get(b)];
    if (mine === undefined && theirs === undefined) return apart.get(key(a, b, currency)) ?? 0;
    const x = mine ? mine.get(key(b, currency)) ?? 0 : null;
    const y = theirs ? 0 - (theirs.get(key(a, currency)) ?? 0) : null;
    // Who has no app, or has said nothing yet, is spoken for by the other one.
    if (x === null || y === null) return x ?? y ?? 0;
    return x !== 0 && y !== 0 && x > 0 === y > 0 ? Math.sign(x) * Math.min(Math.abs(x), Math.abs(y)) : 0;
  };
  const moves: Move[] = [];
  /** By currency: what the plan changes between two people, for the first before the second. */
  const changed = new Map<string, Minor>();
  for (const currency of [...currencies].sort()) {
    const debts: [string, string, Minor][] = [];
    ids.forEach((a, i) => {
      for (const b of ids.slice(i + 1)) {
        const amount = agreed(a, b, currency);
        if (amount === 0) continue;
        debts.push([b, a, amount]);
        changed.set(key(a, b, currency), -amount);
      }
    });
    for (const { from, to, amount } of simplify(debts)) {
      moves.push([from, to, currency, amount]);
      const [a, b] = compareIds(from, to) < 0 ? [from, to] : [to, from];
      changed.set(key(a, b, currency), (changed.get(key(a, b, currency)) ?? 0) + (to === a ? amount : -amount));
    }
  }
  return {
    moves,
    shifts: (me) => [...changed].flatMap(([pair, amount]): Shift[] => {
      const [a, b, currency] = pair.split(" ") as [string, string, string];
      return amount === 0 || (a !== me && b !== me) ? [] : [[a === me ? b : a, currency, a === me ? amount : -amount]];
    }).sort((a, b) => compareIds(a[0], b[0]) || compareIds(a[1], b[1])),
  };
}

/**
 * What an app says, written one way: what is the same is then seen to be,
 * whatever order it was put together in. Nothing that comes to nothing is
 * in it.
 */
export function tidyBooks({ mine, others }: Books): Books {
  const ordered = <Row extends (string | number)[]>(rows: readonly Row[], keys: number): Row[] =>
    rows.filter((row) => row[keys] !== 0).sort((a, b) => compareIds(a.slice(0, keys).join(" "), b.slice(0, keys).join(" ")));
  return { mine: ordered(mine, 2), others: ordered(others, 3) };
}

/** Two apps, or one at two moments, say the same. Null: nothing was said. */
export const sameBooks = (a: Books | null, b: Books | null): boolean =>
  a === null || b === null ? a === b : JSON.stringify(tidyBooks(a)) === JSON.stringify(tidyBooks(b));
