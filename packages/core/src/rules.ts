// Which group a split is in.
//
// A split is of a group when somebody says so. A group can take that work
// off its people with a rule: every split of exactly its people is one of
// it, or every split between people of it, with nobody from outside. The
// rule is the group's, one for everyone who sees it, so that the group is
// the same list for all of them and what two of them owe each other in it
// is the same sum for both. It holds at every moment: with another rule, or
// other people in the group, splits come into it and leave it by
// themselves. So nothing of it is written down. The server keeps the rule
// and what a hand has said (`split_people.group_id`), and where a split
// stands is worked out here, by whoever looks (`placeOf`).
//
// A split is in one group. Where the rules of several would take it, the
// one that names its people most closely has it: a group of exactly these
// people before a larger one they are part of, the smaller before the
// larger, and of two that are alike the one that was there first. A hand
// can say otherwise, and then that holds whatever the rules come to be, as
// long as someone of that group is in the split at all.

/**
 * How splits come into a group. "marked": only those that are said to be of
 * it. "exact": by itself whatever is shared by exactly its people. "inside":
 * by itself whatever is shared between people of it, with nobody else.
 */
export type GroupRule = "marked" | "exact" | "inside";

export const GROUP_RULES: readonly GroupRule[] = ["marked", "exact", "inside"];

export const isGroupRule = (value: unknown): value is GroupRule => GROUP_RULES.includes(value as GroupRule);

/** A group as its rule needs it. `people` is everyone in it, the user as well; `at` is when it was made. */
export interface GroupWithRule {
  id: string;
  rule?: GroupRule | undefined;
  people: readonly string[];
  at: number;
}

/**
 * Whether the rule of a group takes what these people share. Somebody alone
 * shares nothing, and a group that takes only what is marked takes nothing
 * by itself.
 */
export function fitsRule(people: ReadonlySet<string>, { rule, people: inside }: Pick<GroupWithRule, "rule" | "people">): boolean {
  if (rule !== "exact" && rule !== "inside") return false;
  if (people.size < 2) return false;
  const group = new Set(inside);
  for (const person of people) if (!group.has(person)) return false;
  return rule === "inside" || group.size === people.size;
}

/**
 * The group that a split of these people comes into by itself, if any of
 * the groups has a rule for it. `people` is everyone in the split, and
 * whoever made it.
 */
export function groupByRule(people: Iterable<string>, groups: readonly GroupWithRule[]): string | undefined {
  const split = new Set(people);
  let best: { id: string; exact: boolean; size: number; at: number } | undefined;
  for (const group of groups) {
    if (!fitsRule(split, group)) continue;
    const size = new Set(group.people).size;
    const one = { id: group.id, exact: size === split.size, size, at: group.at };
    if (!best || before(one, best)) best = one;
  }
  return best?.id;
}

/** The order in which groups are asked: the one that names the people most closely first. */
function before(a: { id: string; exact: boolean; size: number; at: number }, b: typeof a): boolean {
  if (a.exact !== b.exact) return a.exact;
  if (a.size !== b.size) return a.size < b.size;
  if (a.at !== b.at) return a.at < b.at;
  return a.id < b.id;
}

/**
 * A group holds what is shared with someone of it, also with someone more or
 * someone less: that much a hand may put into it. With none of its people
 * in a split, the split is not of that group, whatever was said before. A
 * group nobody else is in yet has nobody to lose: what was put into it
 * stays there.
 */
export function holdsGroup({ people: inside }: Pick<GroupWithRule, "people">, people: ReadonlySet<string>, me: string): boolean {
  let others = 0;
  for (const person of inside) {
    if (person === me) continue;
    if (people.has(person)) return true;
    others++;
  }
  return others === 0;
}

/** Where a split stands among the groups of whoever looks at it. */
export interface Place {
  /** The group it is in. */
  group: string | undefined;
  /** A hand has put it there, where the rules alone would have it elsewhere, or nowhere. */
  byHand: boolean;
  /**
   * Every group it can be in as things are: those whose rules take it, the
   * nearest first, and the one a hand has said. With more than one of them
   * there is something to choose.
   */
  among: string[];
}

/**
 * The group a split is in for `me`: the one a hand has said, as long as it
 * holds the split (`holdsGroup`), and else the one whose rule takes it.
 * `people` is everyone in the split, whoever made it among them; `marked`
 * is what a hand has said, as the server keeps it; `groups` are the ones
 * `me` sees, each with its rule. Money handed back comes
 * into no group by a rule: it pays what is open wherever that is, unless a
 * hand has said where.
 */
export function placeOf(split: { kind: string; people: Iterable<string>; marked?: string | null | undefined }, groups: readonly GroupWithRule[], me: string): Place {
  const people = new Set(split.people);
  const taking = split.kind !== "expense" ? [] : groups.filter((group) => fitsRule(people, group))
    .map(({ id, people: inside, at }) => { const size = new Set(inside).size; return { id, exact: size === people.size, size, at }; })
    .sort((a, b) => (before(a, b) ? -1 : 1)).map(({ id }) => id);
  const said = split.marked ? groups.find(({ id }) => id === split.marked) : undefined;
  const hand = said && holdsGroup(said, people, me) ? said.id : undefined;
  return {
    group: hand ?? taking[0],
    byHand: hand !== undefined && hand !== taking[0],
    among: hand === undefined || taking.includes(hand) ? taking : [...taking, hand],
  };
}
