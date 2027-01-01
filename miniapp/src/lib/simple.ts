// The debts of a group in fewer transfers, on this device.
//
// A group whose debts are simplified has a plan: the server makes it of
// what the apps of its people say (simplify.ts of core, groups.ts of the
// server). Here is the part of one app in that. It says what stands between
// the user and the others there (`booksOf`), and it adds what the plan
// changes for the user to what it works out itself (`standingsOf` by group,
// `debtsOf` in all). The two are added anew whenever either is another one,
// so whatever the plan doesn't know yet is still owed as it was: a payment
// counts the moment it is made, before anyone has heard of it.
//
// This is asked by the store, and so it imports nothing that shows anything.

import {
  type Books, type ByCurrency, type Move, type Shift, type Simplified, type SplitOfGroup,
  addSums, balances, compareIds, groupBalances, takingPart, tidyBooks, transfers,
} from "@nonbank/core";
import type { Group as Sent } from "@nonbank/server";

/** A group as far as its plan goes. One without a plan is not simplified: it is turned off there, or fewer than three take part. */
export type Planned = Pick<Sent, "id" | "people" | "joined"> & { plan?: Sent["plan"] | undefined };
/** A split as the screens have it: `group` is where it stands for the user. */
export type Counted = SplitOfGroup & { createdBy: string };

/** The groups whose debts are simplified, each with who takes part besides the user. */
export const simplifiedOf = (groups: readonly Planned[]): Simplified =>
  new Map(groups.filter(({ plan }) => plan).map(({ id, people, joined }) => [id, new Set(takingPart(people, joined))]));

/** By group, what stands between the user and each person there before any plan: the sums the plans are made of. */
export const closedBooks = (splits: Iterable<SplitOfGroup>, me: string, groups: readonly Planned[], now?: number): Map<string, Map<string, ByCurrency>> =>
  groupBalances(splits, me, now, simplifiedOf(groups));

/** What is shown, as far as this goes: the debts are made anew whenever the splits or the groups are. */
interface Shown { splits: readonly SplitOfGroup[]; me: { id: string }; groups: readonly Planned[]; debts: object }
const known = new WeakMap<object, Map<string, Map<string, ByCurrency>>>();

/** `closedBooks` of what is shown. Worked out when first asked for, and anew only when the debts have been. */
export function closedOf({ splits, me, groups, debts }: Shown): Map<string, Map<string, ByCurrency>> {
  let now = known.get(debts);
  if (!now) {
    now = closedBooks(splits, me.id, groups);
    known.set(debts, now);
  }
  return now;
}

/** Sums with what a plan changes in them. Whoever is even with the user by it is not among them. */
function shifted(sums: ReadonlyMap<string, ByCurrency> | undefined, shifts: readonly Shift[]): Map<string, ByCurrency> {
  const result = new Map(sums);
  for (const [person, currency, amount] of shifts) {
    const next = addSums(result.get(person) ?? {}, { [currency]: amount });
    if (Object.keys(next).length > 0) result.set(person, next);
    else result.delete(person);
  }
  return result;
}

/**
 * By group, what stands between the user and each person there as the
 * screens say it: with a plan, what the plan has them pay or get.
 * `closed` are the sums before that (`closedBooks`).
 */
export function standingsOf(closed: ReadonlyMap<string, ReadonlyMap<string, ByCurrency>>, groups: readonly Planned[]): Map<string, ReadonlyMap<string, ByCurrency>> {
  const all = new Map(closed);
  for (const { id, plan } of groups) {
    if (!plan || plan.shifts.length === 0) continue;
    const next = shifted(all.get(id), plan.shifts);
    if (next.size > 0) all.set(id, next);
    else all.delete(id);
  }
  return all;
}

/**
 * What stands between the user and each person in all: what their splits
 * come to (`balances` of core), and what the plans of their groups change
 * in that. By a plan the user may owe someone they never shared anything
 * with, and nothing to someone they did.
 */
export function debtsOf(splits: Iterable<SplitOfGroup>, me: string, groups: readonly Planned[], now?: number): Map<string, ByCurrency> {
  const all = balances(splits, me, now);
  for (const { plan } of groups) {
    for (const [person, currency, amount] of plan?.shifts ?? []) all.set(person, addSums(all.get(person) ?? {}, { [currency]: amount }));
  }
  return all;
}

/** Two people and a currency as one word, the one with the smaller id first; `owed`: what the second of them owes the first, given that `from` owes `to` so much. */
const pairOf = (from: string, to: string, currency: string) => `${compareIds(from, to) < 0 ? `${from} ${to}` : `${to} ${from}`} ${currency}`;
const owed = (pair: string, to: string, amount: number) => (pair.startsWith(`${to} `) ? amount : -amount);

/**
 * What friends without Telegram owe each other in a group by the splits of
 * it that the user has made: nobody else can say it for them. By `pairOf`:
 * above zero the second of the two owes the first.
 */
function betweenOf(group: Planned, splits: Iterable<Counted>, me: string, now: number): Map<string, number> {
  const takers = new Set(takingPart(group.people, group.joined));
  const between = new Map<string, number>();
  for (const split of splits) {
    if (split.group !== group.id || split.createdBy !== me || split.date > now) continue;
    for (const { from, to, amount } of transfers(split.members)) {
      if (from.startsWith("u") || to.startsWith("u") || !takers.has(from) || !takers.has(to)) continue;
      const pair = pairOf(from, to, split.currency);
      between.set(pair, (between.get(pair) ?? 0) + owed(pair, to, amount));
    }
  }
  return between;
}

/**
 * What the app says of a group whose debts are simplified (`Books` of
 * core): what stands between the user and each of the others who take part,
 * before any plan (`closed`, of that group), and what friends without
 * Telegram owe each other by the splits of that group the user has made.
 * Written one way, so that it can be told from what was said before.
 */
export function booksOf(group: Planned, splits: Iterable<Counted>, me: string, closed: ReadonlyMap<string, ByCurrency> | undefined, now: number = Math.floor(Date.now() / 1000)): Books {
  const takers = new Set(takingPart(group.people, group.joined));
  const mine: Books["mine"] = [];
  for (const [person, sums] of closed ?? []) {
    if (takers.has(person)) for (const [currency, amount] of Object.entries(sums)) mine.push([person, currency, amount]);
  }
  const others = [...betweenOf(group, splits, me, now)].map(([pair, amount]): Books["others"][number] => {
    const [first, second, currency] = pair.split(" ") as [string, string, string];
    return amount > 0 ? [second, first, currency, amount] : [first, second, currency, -amount];
  });
  return tidyBooks({ mine, others });
}

/**
 * What the plan of a group has its other people pay each other: the
 * transfers the user is no part of. Their own are what stands between them
 * and the others (`standingsOf`).
 *
 * Between two friends without Telegram it is the user who writes down that
 * one has paid the other. That counts here the moment it is written: what
 * the user has put down since the server last heard of it is taken off the
 * transfer it pays, and a transfer that is paid is gone.
 */
export function movesOf(group: Planned, splits: Iterable<Counted>, me: string, now: number = Math.floor(Date.now() / 1000)): Move[] {
  const moves = (group.plan?.moves ?? []).filter(([from, to]) => from !== me && to !== me);
  if (!moves.some(([from, to]) => !from.startsWith("u") && !to.startsWith("u"))) return moves;
  const since = betweenOf(group, splits, me, now);
  for (const [from, to, currency, amount] of group.plan?.books?.others ?? []) {
    const pair = pairOf(from, to, currency);
    since.set(pair, (since.get(pair) ?? 0) - owed(pair, to, amount));
  }
  return moves.flatMap(([from, to, currency, amount]): Move[] => {
    const pair = pairOf(from, to, currency);
    const left = amount + owed(pair, to, since.get(pair) ?? 0);
    return left > 0 ? [[from, to, currency, left]] : [];
  });
}
