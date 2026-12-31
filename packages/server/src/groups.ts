// Groups: the flat, a trip, the office. A group is a name and people. What
// it comes to is worked out in the app, like every balance, from the splits
// that are in it.
//
// To be in a group is not yet to see it. Whoever makes one puts friends into
// it like names into a list, and the list is theirs alone; the others see
// it once they have come by its link (`joined`). From then on they are the
// same: anyone who sees a group may call it something else, put people into
// it and take them out, as anyone in a split may change that. And whoever
// sees a group has everyone in it as a friend (people.ts).
//
// Which group a split is in stands with each of its people
// (`split_people.group_id`), because each of them sees groups of their own.
// The split of a group is in it for everyone in the split who sees that
// group, and of no group, or of another one, for the rest: two flatmates who
// each keep a list of the flat for themselves don't take the splits away
// from each other, and nobody learns what lists others keep. Nobody sees
// more splits by a group either: only the ones they are in, as ever.
//
// A split is in a group by a hand that says so, or by the rule of the
// group (core's rules.ts). The rule is each one's own (`group_people.rule`):
// it says which splits *they* have in the group, and it holds at every
// moment, so with another rule splits come into the group and leave it by
// themselves. Nothing of that is written down. What is kept with a split is
// only what a hand has said, and where a split stands is worked out by the
// app of whoever looks (`placeOf` of core), from that and from their rules.

import { type GroupRule, LEFT_GROUP, MAX_GROUPS, MAX_GROUP_NAME, MAX_GROUP_PEOPLE, isGroupRule } from "../../core/src/index.ts";
import { type Context, userPerson } from "./context.ts";
import type { Statement } from "./db.ts";
import { ApiError } from "./errors.ts";
import { ID, type Input, PERSON, bad, list, matching, text } from "./input.ts";
import { resolvePeople } from "./people.ts";

/** As the app makes them. */
export const GROUP = /^[0-9A-Za-z]{8,32}$/;
/** What a split says about its group: also one that its owner has left. */
const GROUP_OF_SPLIT = new RegExp(`^${LEFT_GROUP}?[0-9A-Za-z]{8,32}$`);
/** Splits brought into a group in one call. */
const MAX_BROUGHT = 500;

export interface Group {
  id: string;
  name: string;
  /** When it was made, in seconds. */
  at: number;
  /** Everyone in it but the user, by the ids they have now. */
  people: string[];
  /** Those of them who see it too. */
  joined: string[];
  /** Which splits come into it by themselves, for the user: each one who sees the group has a rule of their own for it. */
  rule: GroupRule;
}

interface Row { person: string; user_id: number | null; joined: number }

const nowOf = ({ person, user_id }: Pick<Row, "person" | "user_id">): string => (user_id === null ? person : userPerson(user_id));
/** Whether someone sees a group, as a piece of SQL: `group` and `user` are parameters or columns. */
export const sees = (group: string, user: string): string =>
  `EXISTS (SELECT 1 FROM group_people gp WHERE gp.group_id = ${group} AND gp.user_id = ${user} AND gp.joined = 1)`;

/** The groups the user sees, by name. */
export async function listGroups(ctx: Context): Promise<Group[]> {
  const rows = await ctx.db.all<Row & { id: string; name: string; created_at: number; rule: string }>(
    `SELECT DISTINCT g.id, g.name, g.created_at, mine.rule, gp.person, gp.user_id, gp.joined
       FROM group_people mine JOIN groups g ON g.id = mine.group_id JOIN group_people gp ON gp.group_id = g.id
      WHERE mine.user_id = :user AND mine.joined = 1 ORDER BY g.id, gp.person`,
    { user: ctx.user.id },
  );
  const groups = new Map<string, { id: string; name: string; at: number; people: Set<string>; joined: Set<string>; rule: GroupRule }>();
  for (const row of rows) {
    if (!groups.has(row.id)) groups.set(row.id, { id: row.id, name: row.name, at: row.created_at, people: new Set(), joined: new Set(), rule: isGroupRule(row.rule) ? row.rule : "marked" });
    const id = nowOf(row);
    if (id === ctx.me) continue;
    // Two names of one person are one person.
    groups.get(row.id)!.people.add(id);
    if (row.joined === 1) groups.get(row.id)!.joined.add(id);
  }
  return [...groups.values()].map(({ people, joined, ...group }) => ({ ...group, people: [...people], joined: [...joined] }))
    .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
}

/** The people a call names, as they are written there. */
const named = (input: Input, field: string): string[] =>
  input[field] === undefined ? [] : [...new Set(list(input, field, MAX_GROUP_PEOPLE).map((person) => matching({ [field]: person }, field, PERSON)))];

/** The rule a call asks for, undefined where it says nothing of one. */
function ruleOf(input: Input): GroupRule | undefined {
  if (input.rule === undefined) return undefined;
  if (!isGroupRule(input.rule)) throw bad("rule");
  return input.rule;
}

/** Puts people into a group, by the ids of today. */
const coming = (id: string, people: readonly string[]): Statement => ({
  sql: `INSERT INTO group_people (group_id, person, user_id, joined)
        SELECT :id, j.value, CASE WHEN j.value LIKE 'u%' THEN CAST(substr(j.value, 2) AS INTEGER) END, 0
          FROM json_each(:people) j WHERE true
        ON CONFLICT (group_id, person) DO NOTHING`,
  params: { id, people: JSON.stringify(people) },
});

/**
 * The splits of a group are no longer in it for these users, who don't see
 * it any more. They keep them, and may put them into another one.
 */
const leaving = (ctx: Context, id: string, users: readonly number[]): Statement => ({
  sql: `UPDATE split_people SET group_id = '${LEFT_GROUP}' || group_id, changed_at = :ms
         WHERE group_id = :id AND user_id IN (SELECT value FROM json_each(:users))`,
  params: { id, users: JSON.stringify(users), ms: ctx.ms },
});

/** Everyone who sees the group hears of the change with their next look: see `visit` in sync.ts. */
export const stamped = (ctx: Context, id: string): Statement => ({ sql: "UPDATE groups SET changed_at = :ms WHERE id = :id", params: { id, ms: ctx.ms } });

/**
 * Makes a group, under an id of the app's. Sent again it is the same group,
 * and stays as it has become since: `made` is false then. An id that a
 * group of somebody else's has is a "conflict": the app takes another one.
 */
export async function createGroup(ctx: Context, input: Input): Promise<{ made: boolean }> {
  const id = matching(input, "id", GROUP);
  const name = text(input, "name", MAX_GROUP_NAME);
  const people = named(input, "people");
  const rule = ruleOf(input) ?? "marked";
  if (await isIn(ctx, id)) return { made: false };
  const mine = await ctx.db.get<{ n: number }>("SELECT count(DISTINCT group_id) AS n FROM group_people WHERE user_id = :user AND joined = 1", { user: ctx.user.id });
  if ((mine?.n ?? 0) >= MAX_GROUPS) throw new ApiError("too_often", "groups");
  const ids = await resolvePeople(ctx, people, new Set());
  const others = [...new Set(people.map((person) => ids.get(person) ?? person))].filter((person) => person !== ctx.me);
  if (others.length >= MAX_GROUP_PEOPLE) throw bad("people");

  if (await ctx.db.get("SELECT 1 FROM groups WHERE id = :id", { id })) throw new ApiError("conflict");
  try {
    // One that was made in the meantime under this id stops all of it: nobody comes into a group of somebody else's.
    await ctx.db.batch([
      {
        sql: "INSERT INTO groups (id, name, created_by, created_at, changed_at) VALUES (:id, :name, :user, :now, :ms)",
        params: { id, name, user: ctx.user.id, now: ctx.now, ms: ctx.ms },
      },
      // The rule it is made with is its maker's: whoever comes into it by their link begins with the same one (grouplinks.ts).
      {
        sql: "INSERT INTO group_people (group_id, person, user_id, joined, rule) VALUES (:id, :me, :user, 1, :rule)",
        params: { id, me: ctx.me, user: ctx.user.id, rule },
      },
      coming(id, others),
      ctx.count("groups_new"),
    ]);
  } catch (error) {
    if (await isIn(ctx, id)) return { made: false };
    if (await ctx.db.get("SELECT 1 FROM groups WHERE id = :id", { id })) throw new ApiError("conflict");
    throw error;
  }
  return { made: true };
}

/**
 * Changes a group: what it is called, who comes into it and who goes, and
 * which splits come into it by themselves. Only what is different is said,
 * so that two people who change it at the same time don't undo what the
 * other one did.
 *
 * The name and the people are the group's, for everyone who sees it. The
 * rule is the user's own: nobody else's changes with it.
 */
export async function changeGroup(ctx: Context, input: Input): Promise<Record<string, never>> {
  const id = matching(input, "id", GROUP);
  const name = input.name === undefined ? null : text(input, "name", MAX_GROUP_NAME);
  const asked = ruleOf(input);
  const [adding, going] = [named(input, "add"), named(input, "remove")];
  const here = await ctx.db.all<Row & { rule: string }>("SELECT person, user_id, joined, rule FROM group_people WHERE group_id = :id", { id });
  const mine = here.find((row) => row.user_id === ctx.user.id && row.joined === 1);
  if (!mine) throw new ApiError("not_found", "group");

  const already = new Set(here.map(nowOf));
  const ids = await resolvePeople(ctx, adding, already);
  const added = [...new Set(adding.map((person) => ids.get(person) ?? person))].filter((person) => !already.has(person));
  // Whoever is in it under two names goes with both. The user themselves doesn't go this way: see `leaveGroup`.
  const gone = here.filter((row) => row.user_id !== ctx.user.id && (going.includes(nowOf(row)) || going.includes(row.person)));
  const stay = new Set(here.filter((row) => !gone.includes(row)).map(nowOf));
  if (stay.size + added.length > MAX_GROUP_PEOPLE) throw bad("add");
  // An app that says nothing of a rule changes none.
  const rule = asked === undefined || asked === mine.rule ? null : asked;
  if (name === null && added.length === 0 && gone.length === 0 && rule === null) return {};

  const out = [...new Set(gone.filter((row) => row.joined === 1 && row.user_id !== null).map((row) => row.user_id!))];
  await ctx.db.batch([
    ...(name === null ? [] : [{ sql: "UPDATE groups SET name = :name WHERE id = :id", params: { id, name } }]),
    // Under every name the user is in it by: they are one person.
    ...(rule === null ? [] : [{ sql: "UPDATE group_people SET rule = :rule WHERE group_id = :id AND user_id = :user", params: { id, rule, user: ctx.user.id } }]),
    ...(gone.length === 0 ? [] : [{
      sql: "DELETE FROM group_people WHERE group_id = :id AND person IN (SELECT value FROM json_each(:gone))",
      params: { id, gone: JSON.stringify(gone.map((row) => row.person)) },
    }]),
    // The links that went out until now would let them in again.
    ...(out.length === 0 ? [] : [leaving(ctx, id, out), { sql: "DELETE FROM invites WHERE group_id = :id", params: { id } }]),
    ...(added.length === 0 ? [] : [coming(id, added)]),
    // With a rule alone, too: the user's other devices hear of it.
    stamped(ctx, id),
  ]);
  return {};
}

/**
 * The user goes out of a group. What they shared in it stays with them, as
 * splits they are in. The last one who sees a group takes it along: nobody
 * could open it any more.
 */
export async function leaveGroup(ctx: Context, input: Input): Promise<Record<string, never>> {
  const id = matching(input, "id", GROUP);
  if (!(await isIn(ctx, id))) return {};
  await ctx.db.batch([
    ...unseen(ctx, id),
    { sql: "DELETE FROM group_people WHERE group_id = :id AND user_id = :user", params: { id, user: ctx.user.id } },
    { sql: "DELETE FROM invites WHERE group_id = :id AND owner = :user", params: { id, user: ctx.user.id } },
    leaving(ctx, id, [ctx.user.id]),
    stamped(ctx, id),
  ]);
  return {};
}

/** Takes away the groups that nobody but the user sees, or this one if it is such: they are going. */
export function unseen(ctx: Context, one: string | null = null): Statement[] {
  const params = { user: ctx.user.id, one };
  const alone = `SELECT mine.group_id FROM group_people mine WHERE mine.user_id = :user AND (:one IS NULL OR mine.group_id = :one)
      AND NOT EXISTS (SELECT 1 FROM group_people other WHERE other.group_id = mine.group_id AND other.joined = 1 AND other.user_id <> :user)`;
  return [
    { sql: `DELETE FROM invites WHERE group_id IN (${alone})`, params },
    { sql: `DELETE FROM groups WHERE id IN (${alone})`, params },
    { sql: `DELETE FROM group_people WHERE group_id IN (${alone})`, params },
  ];
}

/**
 * Splits of before, brought into a group by hand: those the app names, as
 * far as the user is in them and nothing is said of a group for them yet.
 * It is no change of a split, only of where it is listed: nothing is
 * written into its history, and nobody gets a message.
 */
export async function bringIntoGroup(ctx: Context, input: Input): Promise<Record<string, never>> {
  const id = matching(input, "id", GROUP);
  const splits = JSON.stringify(list(input, "splits", MAX_BROUGHT).map((split) => matching({ split }, "split", ID)));
  if (!(await isIn(ctx, id))) throw new ApiError("not_found", "group");
  await ctx.db.run(
    `UPDATE split_people SET group_id = :id, changed_at = :ms
      WHERE gone = 0 AND ${sees(":id", "split_people.user_id")}
        AND split_id IN (SELECT mine.split_id FROM json_each(:splits) j JOIN split_people mine ON mine.split_id = j.value
                          WHERE mine.user_id = :user AND mine.gone = 0 AND (mine.group_id IS NULL OR mine.group_id LIKE '${LEFT_GROUP}%'))`,
    { id, splits, user: ctx.user.id, ms: ctx.ms },
  );
  return {};
}

/**
 * What a split is saved with: the id of the group a hand has put it into,
 * null for none said, undefined where the app says nothing about it.
 */
export function readGroup(input: Input): string | null | undefined {
  return input.group === undefined || input.group === null ? input.group : matching(input, "group", GROUP_OF_SPLIT);
}

/**
 * Says by hand which group a split is in, or (null) takes back what was
 * said: then the rules of each one's groups have it. It is no change of the
 * split, only of where it is listed: nothing is written into its history,
 * and nobody gets a message. Everyone in it who sees the group has it there
 * with their next look.
 */
export async function placeSplit(ctx: Context, input: Input): Promise<Record<string, never>> {
  const split = matching(input, "id", ID);
  const group = input.group === null ? null : matching(input, "group", GROUP);
  const mine = await ctx.db.all<{ group_id: string | null }>(
    "SELECT group_id FROM split_people WHERE split_id = :split AND user_id = :user AND gone = 0", { split, user: ctx.user.id });
  if (mine.length === 0) throw new ApiError("not_found", "split");
  if (group !== null && !(await isIn(ctx, group))) throw new ApiError("not_found", "group");
  const was = mine.find((row) => row.group_id !== null)?.group_id ?? null;
  if (group !== was) await ctx.db.batch([regroup(ctx, split, null, group, was)]);
  return {};
}

/**
 * Puts a split into `group` by hand, or takes back what was said of it for
 * the user (`was`). It goes there with everyone in it who sees that group,
 * and out of the one before with everyone who had it there.
 *
 * A group the user doesn't see is left out and not refused: a plan goes on
 * making its splits after its owner has left the group they were for.
 *
 * `write`: the save this goes with, see splits.ts. Without one there is
 * none: the split itself stays as it is.
 */
export function regroup(ctx: Context, split: string, write: string | null, group: string | null, was: string | null): Statement {
  const there = sees(":group", "split_people.user_id");
  return {
    sql: `UPDATE split_people SET group_id = CASE WHEN ${there} THEN :group END, changed_at = :ms
           WHERE split_id = :split AND gone = 0 AND user_id IS NOT NULL AND (user_id = :user OR group_id = :was OR ${there})
             AND (:group IS NULL OR ${sees(":group", ":user")})
             AND (:write IS NULL OR EXISTS (SELECT 1 FROM splits WHERE id = :split AND write_id = :write))`,
    params: { split, write, group, was, user: ctx.user.id, ms: ctx.ms },
  };
}

/** New splits that were saved together, put into the group they are for. `ids` and `write` as in `addSplits`. */
export function groupNew(ctx: Context, ids: readonly string[], write: string, group: string): Statement {
  return {
    sql: `UPDATE split_people SET group_id = :group
           WHERE split_id IN (SELECT id FROM splits WHERE id IN (SELECT value FROM json_each(:ids)) AND write_id = :write)
             AND ${sees(":group", "split_people.user_id")} AND ${sees(":group", ":user")}`,
    params: { ids: JSON.stringify(ids), write, group, user: ctx.user.id },
  };
}

/** The user sees the group. */
async function isIn(ctx: Context, id: string): Promise<boolean> {
  return (await ctx.db.get("SELECT 1 FROM group_people WHERE group_id = :id AND user_id = :user AND joined = 1", { id, user: ctx.user.id })) !== null;
}
