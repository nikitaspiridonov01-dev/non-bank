// Which splits come into a group by themselves.
//
// A split is of a group when somebody says so. A group can take that work
// off its people with a rule: every split of exactly its people is one of
// it, or every split between people of it, with nobody from outside. The
// server puts such splits into the group as they are saved (its groups.ts),
// and the app shows that before it is saved, by the same reckoning: the one
// here.
//
// A split is in one group. Where the rules of several would take it, the
// one that names its people most closely has it: a group of exactly these
// people before a larger one they are part of, the smaller before the
// larger, and of two that are alike the one that was there first.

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

/** The order in which groups are asked: as the server asks them. */
function before(a: { id: string; exact: boolean; size: number; at: number }, b: typeof a): boolean {
  if (a.exact !== b.exact) return a.exact;
  if (a.size !== b.size) return a.size < b.size;
  if (a.at !== b.at) return a.at < b.at;
  return a.id < b.id;
}
