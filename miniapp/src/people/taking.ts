// What a group would take of the splits there are: asked on the page of a
// group and where one is made, so it comes with those pages and not with the
// first screen (lib/groups.ts has what that one needs).

import { LEFT_GROUP, groupByRule } from "@nonbank/core";
import type { Group, Split } from "../data/store.ts";
import { crowdOf, withMe } from "../lib/groups.ts";

/**
 * The splits that a group would take by itself under `rule`, of those that
 * are in none: what comes into it the moment the rule is this one. Money
 * handed back comes into no group by itself, and neither does a split that
 * was taken out of its group by hand.
 */
export function taken(splits: readonly Split[], groups: readonly Group[], group: Group, rule: Group["rule"], me: string): Split[] {
  if (rule === "marked") return [];
  const asked = withMe(groups.map((one) => (one.id === group.id ? { ...one, rule } : one)), me);
  return splits.filter((split) => split.kind === "expense" && !split.group && !split.apart && groupByRule(crowdOf(split), asked) === group.id);
}

/** What was shared only between people who are in the group, and is in none: it can be brought into this one. */
export function fitting(splits: readonly Split[], { people }: Pick<Group, "people">, me: string): Split[] {
  const inside = new Set([me, ...people]);
  return splits.filter(({ group, members }) => (!group || group.startsWith(LEFT_GROUP)) && members.length > 1 && members.every(({ id }) => inside.has(id)));
}
