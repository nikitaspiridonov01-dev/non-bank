import type { Member, SplitKind } from "../../core/src/index.ts";
import { type Context, appLink, personUser, webLink } from "./context.ts";
import { pick } from "./db.ts";
import { ApiError } from "./errors.ts";
import { ID, type Input, PERSON, matching } from "./input.ts";
import type { SplitRow } from "./splits.ts";

/** How long a link to a split or to a group is good for. */
export const LIFETIME = 30 * 86_400;
/** A link that expires within this time is replaced by a fresh one. */
export const RENEW = 7 * 86_400;

/** The same split by one token: `url` opens it in the app, `web` in a browser, for someone without Telegram. */
export interface Invite {
  token: string;
  url: string;
  web: string;
}

/** A link that lets someone see a split and say which of its people they are. */
export async function createInvite(ctx: Context, input: Input): Promise<Invite> {
  return (await splitLink(ctx, matching(input, "split", ID))).invite;
}

/** The same, with what the split is: for the message that brings the link to a chat (share.ts). */
export async function splitLink(ctx: Context, split: string): Promise<{ invite: Invite; split: { title: string; kind: SplitKind; waits: number } }> {
  // `waits`: its receipt is still being ticked by those in it (see `Waiting`), and whoever gets the link is asked to tick their own.
  const visible = await ctx.db.get<{ title: string; kind: SplitKind; waits: number }>(
    `SELECT s.title, s.kind, s.waiting IS NOT NULL AS waits FROM split_people sp JOIN splits s ON s.id = sp.split_id AND s.deleted_at IS NULL
      WHERE sp.split_id = :split AND sp.user_id = :user AND sp.gone = 0`,
    { split, user: ctx.user.id },
  );
  if (!visible) throw new ApiError("not_found", "split");
  const existing = await ctx.db.get<{ token: string }>(
    "SELECT token FROM invites WHERE split_id = :split AND owner = :user AND expires_at > :soon ORDER BY expires_at DESC LIMIT 1",
    { split, user: ctx.user.id, soon: ctx.now + RENEW },
  );
  const token = existing?.token ?? ctx.newId(22);
  const link = { invite: { token, url: appLink(ctx.bot, `i_${token}`), web: webLink(ctx.site, token) }, split: visible };
  if (existing) return link;
  await ctx.db.run(
    "INSERT INTO invites (token, owner, split_id, created_at, expires_at) VALUES (:token, :user, :split, :now, :until)",
    { token, user: ctx.user.id, split, now: ctx.now, until: ctx.now + LIFETIME },
  );
  return link;
}

export interface InvitePreview {
  /** Already in the split: open it. */
  joined: boolean;
  /** `waits`: its receipt is still being ticked by those in it (core `Waiting`), and nobody has a share of it yet: what stands as `owed` below is no share. */
  split: { id: string; title: string; emoji: string; total: number; currency: string; date: number; waits?: true };
  from: string;
  /** Names nobody has taken yet; the user picks theirs. */
  people: { id: string; name: string; owed: number }[];
}

export async function openInvite(ctx: Context, input: Input): Promise<InvitePreview> {
  const { split, from, only } = await findInvite(ctx, input);
  const joined = await isIn(ctx, split.id);
  return {
    joined,
    split: { id: split.id, title: split.title, emoji: split.emoji, total: split.total, currency: split.currency, date: split.date, ...(split.waiting ? { waits: true as const } : {}) },
    from,
    people: joined ? [] : (await freePeople(ctx, split)).filter(({ id }) => only === null || id === only),
  };
}

/**
 * "That's me." The name becomes this Telegram user everywhere it was used,
 * so the person sees all splits they were part of, not only this one. The
 * one who added them gets a message and can undo it.
 */
export async function acceptInvite(ctx: Context, input: Input): Promise<{ split: string }> {
  const { split, only } = await findInvite(ctx, input);
  if (await isIn(ctx, split.id)) return { split: split.id };
  const person = matching(input, "person", PERSON);
  if ((only !== null && person !== only) || !(await freePeople(ctx, split)).some(({ id }) => id === person)) throw new ApiError("taken");
  await link(ctx, person, ctx.user.id);
  return { split: split.id };
}

/**
 * Ties a name to a Telegram user. Only the first one succeeds. Whoever gave
 * them the name gets a message, unless they are `told` in another way.
 */
export async function link(ctx: Context, person: string, user: number, told: number | null = null): Promise<void> {
  const [linked] = await ctx.db.batch([
    { sql: "UPDATE people SET user_id = :user WHERE id = :person AND user_id IS NULL", params: { person, user } },
    {
      // A split of a group they see already is in it for them as well.
      sql: `UPDATE split_people SET user_id = :user, changed_at = :ms,
                   group_id = (SELECT other.group_id FROM split_people other
                                 JOIN group_people gp ON gp.group_id = other.group_id AND gp.user_id = :user AND gp.joined = 1
                                WHERE other.split_id = split_people.split_id AND other.gone = 0 LIMIT 1)
             WHERE person = :person AND EXISTS (SELECT 1 FROM people WHERE id = :person AND user_id = :user)`,
      params: { person, user, ms: ctx.ms },
    },
    // In groups it is only known now who the name is. To see one of them takes its own link.
    {
      sql: `UPDATE group_people SET user_id = :user WHERE person = :person AND EXISTS (SELECT 1 FROM people WHERE id = :person AND user_id = :user)`,
      params: { person, user },
    },
    { sql: "UPDATE groups SET changed_at = :ms WHERE id IN (SELECT group_id FROM group_people WHERE person = :person AND user_id = :user)", params: { person, user, ms: ctx.ms } },
    {
      // For the others in those splits a name has become a person on Telegram: their next look brings it.
      sql: `UPDATE split_people SET changed_at = :ms
             WHERE gone = 0 AND split_id IN (SELECT split_id FROM split_people WHERE person = :person AND user_id = :user)`,
      params: { person, user, ms: ctx.ms },
    },
    {
      sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
            SELECT p.owner || '/person/' || p.id, p.owner, 'joined', p.id, :user, :now FROM people p
              JOIN users u ON u.id = p.owner
             WHERE p.id = :person AND p.user_id = :user AND p.owner <> :user AND p.owner IS NOT :told
            ON CONFLICT (key) DO NOTHING`,
      params: { person, user, told, now: ctx.now },
    },
    ctx.count("people_joined"),
  ]);
  if (linked === 0) throw new ApiError("taken");
}

/**
 * The wrong person said "that's me": the name goes back to being only a
 * name, and the splits disappear from their app, with the groups they saw
 * by that name.
 */
export async function unlinkPerson(ctx: Context, input: Input): Promise<Record<string, never>> {
  const id = matching(input, "id", PERSON);
  const byUser = personUser(id) !== null;
  const people = await ctx.db.all<{ id: string; user_id: number }>(
    `SELECT id, user_id FROM people WHERE owner = :owner AND user_id IS NOT NULL
        AND ${byUser ? "user_id = CAST(substr(:id, 2) AS INTEGER)" : "id = :id"} ORDER BY created_at, id`,
    { owner: ctx.user.id, id },
  );
  const [first] = people;
  if (!first) throw new ApiError("not_found", "person");
  await release(ctx, ctx.user.id, first.user_id, people.map((person) => person.id));
  return {};
}

/**
 * "That's not me", from whoever a link took for someone else. A link opens
 * for anyone who has it, and where only one name in a split is still free
 * the app takes that one without asking: this is the way out for somebody
 * it was passed on to by mistake. The name is free again, for the one it
 * is meant for.
 */
export async function refuseInvite(ctx: Context, input: Input): Promise<Record<string, never>> {
  const person = matching(input, "person", PERSON);
  const taken = await ctx.db.get<{ owner: number }>(
    "SELECT owner FROM people WHERE id = :person AND user_id = :user AND owner <> :user", { person, user: ctx.user.id },
  );
  if (!taken) throw new ApiError("not_found", "person");
  await release(ctx, taken.owner, ctx.user.id, [person]);
  // Whoever added them doesn't have to hear that they joined, if the message is still waiting.
  await ctx.db.run("DELETE FROM outbox WHERE key = :key", { key: `${taken.owner}/person/${person}` });
  return {};
}

/** Unties names of one user from the Telegram user they were tied to, everywhere they are used. */
async function release(ctx: Context, owner: number, user: number, names: readonly string[]): Promise<void> {
  const values = { ids: JSON.stringify(names), name: names[0]!, telegram: `u${user}`, user, owner, ms: ctx.ms };
  // Splits saved after they joined carry the Telegram id, not the name. When another of the owner's names is theirs as well,
  // nothing tells which of the two was meant, and it is still them: those splits stay as they are.
  const another = await ctx.db.get(
    "SELECT 1 FROM people WHERE owner = :owner AND user_id = :user AND id NOT IN (SELECT value FROM json_each(:ids))",
    pick(values, ["owner", "user", "ids"]),
  );
  const saved = "SELECT split_id FROM split_people WHERE person = :telegram AND gone = 0 AND split_id IN (SELECT id FROM splits WHERE created_by = :owner)";
  // Groups they were put into after they joined: there they are listed by the Telegram id, and don't see it. Whoever came into one by its
  // link came as themselves, and stays.
  const listed = `SELECT gp.group_id FROM group_people gp JOIN group_people mine ON mine.group_id = gp.group_id AND mine.user_id = :owner AND mine.joined = 1
      WHERE gp.person = :telegram AND gp.joined = 0`;
  await ctx.db.batch([
    { sql: `UPDATE groups SET changed_at = :ms WHERE id IN (SELECT group_id FROM group_people WHERE person IN (SELECT value FROM json_each(:ids)) OR person = :telegram)`, params: pick(values, ["ids", "telegram", "ms"]) },
    ...(another ? [] : [
      {
        sql: `INSERT INTO group_people (group_id, person, user_id, joined) SELECT group_id, :name, NULL, 0 FROM (${listed})
              WHERE true ON CONFLICT (group_id, person) DO NOTHING`,
        params: pick(values, ["name", "telegram", "owner"]),
      },
      { sql: `DELETE FROM group_people WHERE person = :telegram AND group_id IN (${listed})`, params: pick(values, ["telegram", "owner"]) },
      // Put the name back into them.
      {
        sql: `INSERT INTO split_people (split_id, person, user_id, gone, changed_at)
              SELECT split_id, :name, NULL, 0, :ms FROM (${saved})
              WHERE true ON CONFLICT (split_id, person) DO UPDATE SET user_id = NULL, group_id = NULL, gone = 0, changed_at = excluded.changed_at`,
        params: pick(values, ["name", "telegram", "owner", "ms"]),
      },
      {
        sql: `UPDATE splits SET members = replace(members, '"' || :telegram || '"', '"' || :name || '"'),
                                lines = replace(lines, '"' || :telegram || '"', '"' || :name || '"'),
                                weights = replace(weights, '"' || :telegram || '"', '"' || :name || '"'),
                                changed_at = :ms, version = version + 1
               WHERE id IN (${saved})`,
        params: pick(values, ["name", "telegram", "owner", "ms"]),
      },
      // The others in those splits get the changed split with their next look: that goes by these rows, see sync.ts.
      {
        sql: `UPDATE split_people SET changed_at = :ms WHERE gone = 0 AND split_id IN (${saved})`,
        params: pick(values, ["telegram", "owner", "ms"]),
      },
      {
        sql: `UPDATE split_people SET gone = 1, changed_at = :ms WHERE person = :telegram
                 AND split_id IN (SELECT id FROM splits WHERE created_by = :owner)`,
        params: pick(values, ["telegram", "owner", "ms"]),
      },
    ]),
    // Older ones carry the name itself. The "x" row tells the other app they are gone.
    {
      sql: `INSERT INTO split_people (split_id, person, user_id, gone, changed_at)
            SELECT split_id, 'x' || person, user_id, 1, :ms FROM split_people
             WHERE person IN (SELECT value FROM json_each(:ids)) AND user_id = :user
            ON CONFLICT (split_id, person) DO UPDATE SET user_id = excluded.user_id, changed_at = excluded.changed_at`,
      params: pick(values, ["ids", "user", "ms"]),
    },
    {
      sql: "UPDATE split_people SET user_id = NULL, group_id = NULL, changed_at = :ms WHERE person IN (SELECT value FROM json_each(:ids))",
      params: pick(values, ["ids", "ms"]),
    },
    { sql: "UPDATE group_people SET user_id = NULL, joined = 0 WHERE person IN (SELECT value FROM json_each(:ids))", params: pick(values, ["ids"]) },
    { sql: "UPDATE people SET user_id = NULL WHERE id IN (SELECT value FROM json_each(:ids))", params: pick(values, ["ids"]) },
  ]);
}

/**
 * The split a link leads to. A link to everything shared with one friend
 * (see webdebts.ts) opens the latest expense of it, or what was paid back
 * where there is none, and only that friend's name can be taken by it:
 * `only`.
 */
async function findInvite(ctx: Context, input: Input): Promise<{ split: SplitRow; from: string; only: string | null }> {
  const token = matching(input, "token", ID);
  const row = await ctx.db.get<SplitRow & { inviter: string }>(
    `SELECT s.*, u.name AS inviter FROM invites i JOIN splits s ON s.id = i.split_id AND s.deleted_at IS NULL
       JOIN users u ON u.id = i.owner
      WHERE i.token = :token AND i.expires_at > :now`,
    { token, now: ctx.now },
  );
  if (row) return { split: row, from: row.inviter, only: null };
  const shared = await ctx.db.get<SplitRow & { inviter: string; friend: string }>(
    `SELECT s.*, u.name AS inviter, i.person AS friend FROM invites i JOIN users u ON u.id = i.owner
       JOIN split_people sp ON sp.person = i.person AND sp.gone = 0
       JOIN splits s ON s.id = sp.split_id AND s.deleted_at IS NULL
      WHERE i.token = :token AND i.expires_at > :now AND i.person IS NOT NULL
      ORDER BY s.kind = 'expense' DESC, s.date DESC, s.id DESC LIMIT 1`,
    { token, now: ctx.now },
  );
  if (!shared) throw new ApiError("invite_expired");
  return { split: shared, from: shared.inviter, only: shared.friend };
}

async function isIn(ctx: Context, split: string): Promise<boolean> {
  return (await ctx.db.get(
    "SELECT 1 FROM split_people WHERE split_id = :split AND user_id = :user AND gone = 0",
    { split, user: ctx.user.id },
  )) !== null;
}

async function freePeople(ctx: Context, split: SplitRow): Promise<InvitePreview["people"]> {
  const rows = await ctx.db.all<{ id: string; name: string }>(
    `SELECT p.id, p.name FROM split_people sp JOIN people p ON p.id = sp.person
      WHERE sp.split_id = :split AND sp.gone = 0 AND p.user_id IS NULL ORDER BY p.name, p.id`,
    { split: split.id },
  );
  const owed = new Map((JSON.parse(split.members) as Member[]).map((m) => [m.id, m.owed]));
  return rows.map(({ id, name }) => ({ id, name, owed: owed.get(id) ?? 0 }));
}
