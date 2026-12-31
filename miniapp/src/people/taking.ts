// What a rule of a group does to the splits there are: asked on the page of
// a group, so it comes with those pages and not with the first screen
// (lib/place.ts has what that one needs).

import { type GroupRule, LEFT_GROUP } from "@nonbank/core";
import type { Group, Split } from "../data/store.ts";
import { placeAmong, withMe } from "../lib/place.ts";

/**
 * With `rule` for a group in place of the one the user has for it: how many
 * of the splits there are come into the group, and how many leave it. A
 * rule holds at every moment, so both happen the moment it is another one.
 * What a hand has put somewhere stays there, and money handed back comes
 * into no group by itself.
 */
export function moving(splits: readonly Split[], groups: readonly Group[], group: Pick<Group, "id" | "people" | "at">, rule: GroupRule, me: string): { coming: number; going: number } {
  const asked = withMe([...groups.filter((one) => one.id !== group.id), { ...group, rule }], me);
  let [coming, going] = [0, 0];
  for (const split of splits) {
    const [now, then] = [split.group === group.id, placeAmong({ ...split, group: split.marked }, asked, me).group === group.id];
    if (then && !now) coming++;
    if (now && !then) going++;
  }
  return { coming, going };
}

/** What was shared only between people who are in the group, and is in none: it can be brought into this one by hand. */
export function fitting(splits: readonly Split[], { people }: Pick<Group, "people">, me: string): Split[] {
  const inside = new Set([me, ...people]);
  return splits.filter(({ group, members }) => (!group || group.startsWith(LEFT_GROUP)) && members.length > 1 && members.every(({ id }) => inside.has(id)));
}
