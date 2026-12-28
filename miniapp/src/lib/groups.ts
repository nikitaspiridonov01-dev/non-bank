// The groups the user is in. A group is kept by the server (its groups.ts),
// and everyone who has come into it sees it; what stands in it is worked
// out here, from the splits this device has, like every other balance.

import { type ByCurrency, LEFT_GROUP, addSums, groupBalances } from "@nonbank/core";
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

/** Those come first in which something has happened lately. A new one, in which nothing has, begins with the day it was made. */
export function byUse(groups: readonly Group[], splits: readonly Split[], now: number): Group[] {
  const last = new Map(groups.map(({ id, at }) => [id, at]));
  for (const { group, date } of splits) if (group && date <= now && date > (last.get(group) ?? Infinity)) last.set(group, date);
  return [...groups].sort((a, b) => last.get(b.id)! - last.get(a.id)!);
}

/** What was shared only between people who are in the group, and is in none: it can be brought into this one. */
export function fitting(splits: readonly Split[], { people }: Pick<Group, "people">, me: string): Split[] {
  const inside = new Set([me, ...people]);
  return splits.filter(({ group, members }) => (!group || group.startsWith(LEFT_GROUP)) && members.length > 1 && members.every(({ id }) => inside.has(id)));
}
