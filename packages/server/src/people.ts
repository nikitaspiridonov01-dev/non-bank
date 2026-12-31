import { compareIds } from "../../core/src/index.ts";
import { type Context, personUser, userPerson } from "./context.ts";
import { ApiError } from "./errors.ts";
import { ruled } from "./groups.ts";
import { PERSON, type Input, bad, matching, text } from "./input.ts";

/** What the app may call someone it adds: the letters and digits the server would have picked. */
const NEW_PERSON = /^p[0-9A-Za-z]{12}$/;

export const MAX_NAME = 35;

/** Someone the user can split with, as this user sees them. */
export interface Person {
  /** "u…" once they are on Telegram, "p…" before that. */
  id: string;
  name: string;
  telegram: boolean;
  /** Added by this user, so they can rename or remove them. */
  own: boolean;
  /** Other ids of the same person in older splits. */
  aliases: string[];
  /** Their @username in Telegram, without the @, where they have one: Telegram's form for sending money is opened with it. */
  username?: string;
  /** Where to pay them, as they wrote it themselves (account.ts), and when they last said that it is right, in seconds. */
  details?: string;
  detailsAt?: number;
}

interface PersonRow {
  id: string;
  user_id: number | null;
  contact: string | null;
  owner: number | null;
  telegram: string | null;
  username: string | null;
  details: string | null;
  details_at: number | null;
}

/**
 * Everyone the user added, everyone in their splits, and everyone in the
 * groups they see. Who is in the splits is found first, each of them once,
 * and only then their names: the same few people are in most of a user's
 * splits. Someone who is only in a group with the user comes with their
 * name alone: where to pay them is for those who have something to pay.
 */
export async function listPeople(ctx: Context): Promise<Person[]> {
  const rows = await ctx.db.all<PersonRow>(
    `SELECT seen.id, seen.user_id, p.name AS contact, p.owner, u.name AS telegram, u.username, u.details, u.details_at
       FROM (SELECT DISTINCT sp.person AS id, sp.user_id
               FROM split_people mine
               JOIN split_people sp ON sp.split_id = mine.split_id AND sp.gone = 0
              WHERE mine.user_id = :user AND mine.gone = 0) seen
       LEFT JOIN people p ON p.id = seen.id
       LEFT JOIN users u ON u.id = seen.user_id
     UNION
     SELECT p.id, p.user_id, p.name, p.owner, u.name, u.username, u.details, u.details_at
       FROM people p LEFT JOIN users u ON u.id = p.user_id
      WHERE p.owner = :user
     UNION
     SELECT gp.person, gp.user_id, p.name, p.owner, u.name, NULL, NULL, NULL
       FROM group_people mine JOIN group_people gp ON gp.group_id = mine.group_id
       LEFT JOIN people p ON p.id = gp.person LEFT JOIN users u ON u.id = gp.user_id
      WHERE mine.user_id = :user AND mine.joined = 1`,
    { user: ctx.user.id },
  );

  const people = new Map<string, Person & { rank: number }>();
  for (const row of rows.sort((a, b) => compareIds(a.id, b.id))) {
    const id = row.user_id === null ? row.id : userPerson(row.user_id);
    if (id === ctx.me) {
      // Someone's contact that turned out to be this user: their old splits name it.
      const self = people.get(id) ?? { id, name: ctx.name, telegram: true, own: false, aliases: [], rank: 0 };
      if (row.id !== id && !self.aliases.includes(row.id)) self.aliases.push(row.id);
      people.set(id, self);
      continue;
    }
    const own = row.owner === ctx.user.id;
    // The user's own name for someone, then their Telegram name, then the
    // name a friend gave them.
    const [name, rank] =
      own && row.contact ? [row.contact, 0]
      : row.telegram ? [row.telegram, 1]
      : [row.contact ?? "Someone", 2];
    // The same person may come more than once: under names they had before, and from a group without what the splits tell of them.
    const told = { ...(row.username && { username: row.username }), ...(row.details && { details: row.details, detailsAt: row.details_at ?? 0 }) };
    const known = people.get(id);
    if (!known) {
      people.set(id, { id, name, telegram: row.user_id !== null, own, aliases: row.id === id ? [] : [row.id], rank, ...told });
      continue;
    }
    if (rank < known.rank) Object.assign(known, { name, rank });
    Object.assign(known, told);
    known.own ||= own;
    if (row.id !== id && !known.aliases.includes(row.id)) known.aliases.push(row.id);
  }
  return [...people.values()]
    .map(({ rank: _, ...person }) => person)
    .sort((a, b) => a.name.localeCompare(b.name) || compareIds(a.id, b.id));
}

/**
 * The current id of everyone in `ids`, and proof that the user may put them
 * into a split: people they added, people they already share a split or a
 * group with, and themselves. Without this check anyone could send splits,
 * and with them messages from the bot, to any Telegram user.
 */
export async function resolvePeople(
  ctx: Context,
  ids: readonly string[],
  already: ReadonlySet<string>,
): Promise<Map<string, string>> {
  const rows = await ctx.db.all<{ id: string; user_id: number | null; allowed: number }>(
    `SELECT j.value AS id, p.user_id,
            (p.owner = :user
             OR EXISTS (SELECT 1 FROM people c WHERE c.owner = :user AND c.user_id = CAST(substr(j.value, 2) AS INTEGER) AND j.value LIKE 'u%')
             OR EXISTS (SELECT 1 FROM split_people other
                          JOIN split_people mine ON mine.split_id = other.split_id AND mine.user_id = :user AND mine.gone = 0
                         WHERE other.person = j.value)
             OR EXISTS (SELECT 1 FROM split_people other
                          JOIN split_people mine ON mine.split_id = other.split_id AND mine.user_id = :user AND mine.gone = 0
                         WHERE other.user_id = CAST(substr(j.value, 2) AS INTEGER) AND j.value LIKE 'u%')
             OR EXISTS (SELECT 1 FROM group_people mine JOIN group_people other ON other.group_id = mine.group_id
                         WHERE mine.user_id = :user AND mine.joined = 1
                           AND (other.person = j.value OR (other.user_id = CAST(substr(j.value, 2) AS INTEGER) AND j.value LIKE 'u%')))) AS allowed
       FROM json_each(:ids) j LEFT JOIN people p ON p.id = j.value`,
    { user: ctx.user.id, ids: JSON.stringify(ids) },
  );
  const current = new Map<string, string>();
  for (const row of rows) {
    if (!row.allowed && row.id !== ctx.me && !already.has(row.id)) throw bad(`members: ${row.id}`);
    current.set(row.id, row.user_id === null ? row.id : userPerson(row.user_id));
  }
  return current;
}

/**
 * Adds someone by name, or renames someone. Renaming is only for the user's
 * own view. `as` is the id the app has given a new friend already: one added
 * without a connection is in a split on the phone before the server hears
 * of them. Sent again, it is the same friend.
 */
export async function savePerson(ctx: Context, input: Input): Promise<{ id: string }> {
  const name = text(input, "name", MAX_NAME);
  if (input.id === undefined) {
    const id = input.as === undefined ? `p${ctx.newId(12)}` : matching(input, "as", NEW_PERSON);
    await ctx.db.run(
      "INSERT INTO people (id, owner, name, created_at) VALUES (:id, :user, :name, :now) ON CONFLICT (id) DO NOTHING",
      { id, user: ctx.user.id, name, now: ctx.now },
    );
    // An id somebody else has is not the app's to give.
    if (input.as !== undefined && !(await ctx.db.get("SELECT 1 FROM people WHERE id = :id AND owner = :user", { id, user: ctx.user.id }))) {
      throw bad("as");
    }
    return { id };
  }

  const id = matching(input, "id", PERSON);
  const user = personUser(id);
  const renamed = await ctx.db.run(
    user === null
      ? "UPDATE people SET name = :name WHERE id = :id AND owner = :owner"
      : "UPDATE people SET name = :name WHERE user_id = CAST(substr(:id, 2) AS INTEGER) AND owner = :owner",
    { name, id, owner: ctx.user.id },
  );
  if (renamed > 0) return { id };
  // Someone met in another person's split: the new name becomes an own contact.
  if (user === null || user === ctx.user.id) throw new ApiError("not_found", "person");
  await resolvePeople(ctx, [id], new Set());
  await ctx.db.run(
    "INSERT INTO people (id, owner, name, user_id, created_at) VALUES (:id, :owner, :name, :user, :now)",
    { id: `p${ctx.newId(12)}`, owner: ctx.user.id, name, user, now: ctx.now },
  );
  return { id };
}

/**
 * Removes someone the user added, unless they are in a split or in a group
 * that others see as well: there the name is somebody's still. Out of the
 * groups that only the user sees they go by this.
 */
export async function deletePerson(ctx: Context, input: Input): Promise<Record<string, never>> {
  const id = matching(input, "id", PERSON);
  const column = personUser(id) === null ? "id = :id" : "user_id = CAST(substr(:id, 2) AS INTEGER)";
  const used = await ctx.db.get(
    `SELECT 1 FROM people p JOIN split_people sp ON sp.person = p.id AND sp.gone = 0
       JOIN splits s ON s.id = sp.split_id AND s.deleted_at IS NULL
      WHERE p.${column} AND p.owner = :user LIMIT 1`,
    { id, user: ctx.user.id },
  );
  // Nor while a plan is going to put them into one: it would end the day it tries.
  const planned = used ?? await ctx.db.get(
    `SELECT 1 FROM people p JOIN plans pl ON pl.owner = :user
        AND (instr(pl.split, '"' || p.id || '"') > 0 OR (p.user_id IS NOT NULL AND instr(pl.split, '"u' || p.user_id || '"') > 0))
      WHERE p.${column} AND p.owner = :user LIMIT 1`,
    { id, user: ctx.user.id },
  );
  // Under any of their names: as a friend is one person, whatever they are called there.
  const inside = `SELECT gp.group_id, gp.person FROM people p JOIN group_people gp ON gp.person = p.id OR gp.user_id = p.user_id
       JOIN group_people mine ON mine.group_id = gp.group_id AND mine.user_id = :user AND mine.joined = 1
      WHERE p.${column} AND p.owner = :user`;
  const together = planned ?? await ctx.db.get(
    `SELECT 1 FROM (${inside}) seen JOIN group_people other ON other.group_id = seen.group_id AND other.joined = 1 AND other.user_id <> :user LIMIT 1`,
    { id, user: ctx.user.id },
  );
  if (together) throw new ApiError("in_use");
  const deleted = (await ctx.db.batch([
    { sql: `UPDATE groups SET changed_at = :ms WHERE id IN (SELECT group_id FROM (${inside}))`, params: { id, user: ctx.user.id, ms: ctx.ms } },
    { sql: `DELETE FROM group_people WHERE (group_id, person) IN (${inside})`, params: { id, user: ctx.user.id } },
    // A group without them is a group of other people: its rule may take what it didn't.
    ruled(ctx, "user_id = :user", { user: ctx.user.id }),
    // The link to what was shared with them has nobody to show anything to.
    { sql: `DELETE FROM invites WHERE owner = :user AND person IN (SELECT id FROM people WHERE ${column} AND owner = :user)`, params: { id, user: ctx.user.id } },
    { sql: `DELETE FROM people WHERE ${column} AND owner = :user`, params: { id, user: ctx.user.id } },
  ])).at(-1);
  if (deleted === 0) throw new ApiError("not_found", "person");
  return {};
}
