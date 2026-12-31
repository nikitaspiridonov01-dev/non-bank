// Which group a split stands in, for the user.
//
// The server keeps two things: the rule each one has for a group, and what
// a hand has said of a split. Where a split stands is worked out here from
// the two (`placeOf` of core), every time the lists are made: so with
// another rule, splits come into a group and leave it by themselves, and
// nothing has to be written down for that. This is asked by the store, and
// so it imports nothing that shows anything.

import { type GroupWithRule, LEFT_GROUP, type Place, placeOf } from "@nonbank/core";
import type { Group as Sent, Split as SentSplit } from "@nonbank/server";

/** The groups as a rule counts their people: the user is in every one they see. */
export const withMe = (groups: readonly Pick<Sent, "id" | "rule" | "people" | "at">[], me: string): GroupWithRule[] =>
  groups.map(({ id, rule, people, at }) => ({ id, rule, at, people: [me, ...people] }));

/** Everyone in a split, as the rule of a group counts them: whoever paid or owes in it, and whoever made it. */
export const crowdOf = ({ members, createdBy }: Pick<SentSplit, "members" | "createdBy">): string[] => [...new Set([...members.map(({ id }) => id), createdBy])];

type Placing = Pick<SentSplit, "kind" | "members" | "createdBy"> & { group?: string | null | undefined };

/** A split as the server has it, with what a hand has said of its group, among `rules`: the user's groups (`withMe`). */
export const placeAmong = (split: Placing, rules: readonly GroupWithRule[], me: string): Place =>
  placeOf({ kind: split.kind, people: crowdOf(split), marked: split.group }, rules, me);

/**
 * A split as the screens have it. `group` is where it stands for the user:
 * the group a hand has put it into, or else the one whose rule takes it.
 * `marked` is what a hand has said, as the server keeps it. What stands for
 * a group that was left (`LEFT_GROUP`) stays as it is while no group has
 * the split: it keeps what was paid back there apart.
 */
export function placed<S extends Placing>(split: S, rules: readonly GroupWithRule[], me: string): Omit<S, "group"> & { group?: string; marked?: string } {
  const { group: marked, ...rest } = split;
  if (!marked && rules.length === 0) return rest;
  const { group = marked?.startsWith(LEFT_GROUP) ? marked : undefined } = placeAmong(split, rules, me);
  return { ...rest, ...(group !== undefined && { group }), ...(marked && { marked }) };
}

/** What a hand has said of a split's group, as a save has it: null where nothing is said. What stands for a group that was left says nothing. */
export const saidOf = ({ marked }: { marked?: string | undefined }): string | null => (marked && !marked.startsWith(LEFT_GROUP) ? marked : null);
