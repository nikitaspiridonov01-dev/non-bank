// The groups the user is in. A group is kept by the server (its groups.ts),
// and everyone who has come into it sees it; what stands in it is worked
// out here, from the splits this device has, like every other balance.

import { type ByCurrency, addSums, groupBalances, groupByRule } from "@nonbank/core";
import type { Group, Split, State } from "../data/store.ts";
import { overview, useApp } from "../data/view.ts";

/** All of them, by name. */
export const useGroups = (): readonly Group[] => useApp((state) => state.groups);

/** What stands between the user and each person in a group; whoever is even with them isn't there. Positive is owed to the user. */
export type Standing = ReadonlyMap<string, ByCurrency>;

const known = new WeakMap<State["debts"], ReadonlyMap<string, Standing>>();

/** Every group's standing, by its id. Worked out when a screen first asks for it, and anew only when the debts have been. */
export function standings({ splits, me, debts }: Pick<State, "splits" | "me" | "debts">): ReadonlyMap<string, Standing> {
  let now = known.get(debts);
  if (!now) {
    now = groupBalances(splits, me.id);
    known.set(debts, now);
  }
  return now;
}

/** What a group owes the user, everyone in it together. */
export const together = (standing: Standing): ByCurrency => [...standing.values()].reduce(addSums, {});

/**
 * The same as one sum, for where there is room for one: in the currency it
 * is all in, or at today's rates in the user's main one, as at the top of
 * the first page. `owed` is what the user gets back before what they owe
 * themselves is taken off: where the two are the same, the sum is nothing,
 * and yet there is something to settle.
 */
export function atOnce(standing: Standing, { settings, rates }: Pick<State, "settings" | "rates">): { currency: string; net: number; owed: number } {
  const [only, another] = new Set([...standing.values()].flatMap((sums) => Object.keys(sums)));
  const { currency, net, open } = overview({ debts: standing, rates, settings: only === undefined || another !== undefined ? settings : { ...settings, currency: only } });
  return { currency, net, owed: open.reduce((sum, { amount }) => sum + Math.max(amount, 0), 0) };
}

/** How long ago still counts as using a group: three months. */
const LATELY = 90 * 24 * 3600;

/**
 * Those come first that are used most: by what has come into them in the
 * last three months, so that a trip of long ago doesn't stand before the
 * flat of today; then by all there ever was in them; and then by when
 * something last happened. A new one, in which nothing has, begins with
 * the day it was made: it stands before the others nothing is in.
 */
export function byUse(groups: readonly Group[], splits: readonly Split[], now: number): Group[] {
  const use = new Map(groups.map(({ id, at }) => [id, { lately: 0, ever: 0, last: at }]));
  for (const { group, date } of splits) {
    const one = group ? use.get(group) : undefined;
    if (!one || date > now) continue;
    one.ever++;
    if (date > now - LATELY) one.lately++;
    if (date > one.last) one.last = date;
  }
  return [...groups].sort((a, b) => {
    const [mine, theirs] = [use.get(a.id)!, use.get(b.id)!];
    return theirs.lately - mine.lately || theirs.ever - mine.ever || theirs.last - mine.last;
  });
}

/**
 * A group is of its people: what is shared is of it as long as someone of
 * the group is among those it is shared with, also with someone more or
 * someone less. With none of them it is no longer of that group, whatever
 * was said before. A group nobody else is in yet has nobody to lose: what
 * was put into it stays there.
 */
export const holds = (group: Pick<Group, "people">, people: readonly string[]): boolean =>
  group.people.length === 0 || group.people.some((id) => people.includes(id));

/**
 * The group whose rule takes a split of these people by itself, as the
 * server will when the split is saved: the one that names them most
 * closely (`groupByRule` of core). `people` is everyone in the split,
 * whoever made it among them; the user is in every group they see.
 */
export function ruling(groups: readonly Group[], people: Iterable<string>, me: string): Group | undefined {
  const id = groupByRule(people, withMe(groups, me));
  return id === undefined ? undefined : groups.find((group) => group.id === id);
}

/** The groups as a rule counts their people: the user is in every one they see. */
export const withMe = (groups: readonly Group[], me: string) => groups.map(({ id, rule, people, at }) => ({ id, rule, at, people: [me, ...people] }));

/** Everyone in a split, as the rule of a group counts them: whoever paid or owes in it, and whoever made it. */
export const crowdOf = ({ members, createdBy }: Pick<Split, "members" | "createdBy">): string[] => [...new Set([...members.map(({ id }) => id), createdBy])];
