// The link to a group. Whoever opens it sees the group from then on, and has
// everyone in it as a friend (groups.ts). It goes to a chat with a picture
// of the group and a button to join it: from the group's page in the app, or
// from any chat, where the name of the bot is typed (inline.ts).
//
// Many who come by it are in the group already, as a name somebody gave
// them, or are such a name to the one who sent the link. That name becomes
// them then, with all that was shared with it. But which of the names it is
// only they can say: a whole chat reads the link, so even the last one that
// is left is not taken for theirs without asking.

import { LEFT_GROUP, MAX_GROUPS, MAX_GROUP_PEOPLE } from "../../core/src/index.ts";
import { type Context, appLink, groupLink, pictureLink } from "./context.ts";
import { ApiError } from "./errors.ts";
import { GROUP, sees, stamped } from "./groups.ts";
import { ID, type Input, PERSON, matching } from "./input.ts";
import { LIFETIME, RENEW, link } from "./invites.ts";
import type { GroupJoined } from "./messages.ts";
import { type Shown, leaveMessage, linkMessage } from "./share.ts";
import { type Words, wordsFor } from "./words.ts";

/** The user's links to these groups, which they see: those they have, while they are good for some time yet, and new ones for the rest. */
export async function groupLinks(ctx: Context, groups: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const values = { user: ctx.user.id, groups: JSON.stringify(groups), soon: ctx.now + RENEW };
  const known = await ctx.db.all<{ token: string; group_id: string }>(
    `SELECT token, group_id FROM invites
      WHERE group_id IN (SELECT value FROM json_each(:groups)) AND owner = :user AND expires_at > :soon ORDER BY expires_at`,
    values,
  );
  const links = new Map(known.map((row) => [row.group_id, row.token]));
  const made = groups.filter((id) => !links.has(id)).map((id) => [ctx.newId(22), id] as const);
  if (made.length > 0) {
    await ctx.db.run(
      `INSERT INTO invites (token, owner, split_id, created_at, expires_at, group_id)
       SELECT json_extract(j.value, '$[0]'), :user, '', :now, :until, json_extract(j.value, '$[1]') FROM json_each(:made) j`,
      { user: ctx.user.id, now: ctx.now, until: ctx.now + LIFETIME, made: JSON.stringify(made) },
    );
    for (const [token, id] of made) links.set(id, token);
  }
  return links;
}

const linkOf = (ctx: Context, token: string): string => appLink(ctx.bot, `j_${token}`);

/** The message a group goes to a chat with. `shown`: how it is offered in a list of several. */
export function groupMessage(ctx: Context, w: Words, name: string, token: string, shown?: Shown): Record<string, unknown> {
  return linkMessage(token, w.share.group(name), pictureLink(groupLink(ctx.site, token), ctx.now), { text: w.join, url: linkOf(ctx, token) }, shown);
}

export interface GroupInvite {
  token: string;
  /** Opens the app with the group. */
  url: string;
  /** As in `Shared` (share.ts). */
  message: string | null;
}

/** The invitation to a group, for the user to send where they like. */
export async function inviteToGroup(ctx: Context, input: Input): Promise<GroupInvite> {
  const id = matching(input, "id", GROUP);
  const group = await ctx.db.get<{ name: string }>(`SELECT name FROM groups WHERE id = :id AND ${sees(":id", ":user")}`, { id, user: ctx.user.id });
  if (!group) throw new ApiError("not_found", "group");
  const token = (await groupLinks(ctx, [id])).get(id)!;
  return { token, url: linkOf(ctx, token), message: await leaveMessage(ctx, groupMessage(ctx, wordsFor(ctx.lang), group.name, token)) };
}

export interface Joining {
  group: { id: string; name: string };
  /** Whose link it is. */
  from: { id: string; name: string };
  /**
   * Names that may be theirs, in the group or among the friends of the one
   * who sent the link: they have to say first, and are not in it yet. The
   * likeliest come first. With none of them the user is in the group.
   */
  which: { id: string; name: string; likely: boolean }[];
  /** They came into it with this call. */
  fresh: boolean;
}

/**
 * "Join the group." Whoever is known to be in it already, by their Telegram,
 * is in at once, and so is somebody none of its names can be. Others are
 * asked: `person` is the name they say is theirs, or null for none of them.
 */
export async function joinGroup(ctx: Context, input: Input): Promise<Joining> {
  const token = matching(input, "token", ID);
  const found = await ctx.db.get<{ id: string; name: string; owner: number; inviter: string }>(
    `SELECT g.id, g.name, i.owner, u.name AS inviter FROM invites i JOIN groups g ON g.id = i.group_id JOIN users u ON u.id = i.owner
      WHERE i.token = :token AND i.expires_at > :now`,
    { token, now: ctx.now },
  );
  if (!found) throw new ApiError("invite_expired");
  const { id, name, owner } = found;
  const answer = { group: { id, name }, from: { id: `u${owner}`, name: found.inviter }, which: [], fresh: false };
  const here = await ctx.db.all<{ person: string; user_id: number | null; joined: number }>(
    "SELECT person, user_id, joined FROM group_people WHERE group_id = :id", { id },
  );
  const mine = here.filter((row) => row.user_id === ctx.user.id);
  if (mine.some((row) => row.joined === 1)) return answer;

  const free = mine.length > 0 ? [] : await freeNames(ctx, id, owner);
  if (free.length > 0 && input.person === undefined) return { ...answer, which: free };
  const said = input.person === undefined || input.person === null ? null : matching(input, "person", PERSON);
  const taken = said === null ? null : free.find((person) => person.id === said);
  if (taken === undefined) throw new ApiError("taken");

  // What stands in the way is found before a name is given away for good.
  const groups = await ctx.db.get<{ n: number }>("SELECT count(DISTINCT group_id) AS n FROM group_people WHERE user_id = :user AND joined = 1", { user: ctx.user.id });
  if ((groups?.n ?? 0) >= MAX_GROUPS) throw new ApiError("too_often", "groups");
  // By a name that is in it, or known to be in it as they are, they take nobody's place.
  const place = mine.length > 0 || here.some((row) => row.person === said);
  if (!place && new Set(here.map((row) => row.user_id ?? row.person)).size >= MAX_GROUP_PEOPLE) throw new ApiError("too_often", "people");
  if (taken) await link(ctx, taken.id, ctx.user.id, owner);

  // What the one who sent the link calls them: by the name they have just said is theirs, or by one that was known to be.
  const called = await ctx.db.get<{ id: string; name: string }>(
    "SELECT id, name FROM people WHERE owner = :owner AND user_id = :user ORDER BY id = :taken DESC, created_at, id LIMIT 1",
    { owner, user: ctx.user.id, taken: taken?.id ?? "" },
  );
  const as = called?.name ?? taken?.name ?? null;
  const message: GroupJoined = {
    id, name, as: as === ctx.name ? null : as,
    // Another one's friend is not theirs to say no to.
    said: taken !== null && called?.id === taken.id ? taken.id : null,
  };
  await ctx.db.batch([
    {
      sql: `INSERT INTO group_people (group_id, person, user_id, joined)
            SELECT id, :me, :user, 1 FROM groups WHERE id = :id AND NOT EXISTS (SELECT 1 FROM group_people WHERE group_id = :id AND user_id = :user)`,
      params: { id, me: ctx.me, user: ctx.user.id },
    },
    // Which splits come into it by themselves is each one's own to say. They begin with the rule of whoever let them in.
    {
      sql: `UPDATE group_people
               SET joined = 1, rule = coalesce((SELECT max(theirs.rule) FROM group_people theirs
                                                 WHERE theirs.group_id = :id AND theirs.user_id = :owner AND theirs.joined = 1), 'marked')
             WHERE group_id = :id AND user_id = :user`,
      params: { id, user: ctx.user.id, owner },
    },
    // What a hand has put into it is in it for them as well now, and what they had in it when they left it once.
    {
      sql: `UPDATE split_people SET group_id = :id, changed_at = :ms
             WHERE user_id = :user AND gone = 0 AND (group_id = :left OR split_id IN (SELECT split_id FROM split_people WHERE group_id = :id AND gone = 0))`,
      params: { id, left: LEFT_GROUP + id, user: ctx.user.id, ms: ctx.ms },
    },
    stamped(ctx, id),
    ...(owner === ctx.user.id ? [] : [{
      sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at) VALUES (:key, :owner, 'group_joined', :ref, :user, :now) ON CONFLICT (key) DO NOTHING`,
      params: { key: `${owner}/group/${id}/${ctx.user.id}`, owner, ref: JSON.stringify(message), user: ctx.user.id, now: ctx.now },
    }]),
    ctx.count("groups_joined"),
  ]);
  return { ...answer, fresh: true };
}

/**
 * The names nobody has said are theirs, as far as one of them can be this
 * user. Those in the group: whoever has them as a friend already, under a
 * name of their own, would hardly have them once more under another, though
 * two names that begin alike may be one person all the same. And of the
 * friends of the one who sent the link those that begin like the name of
 * the user, unless they are a friend of theirs already: the rest of them is
 * nothing to tell to a whole chat.
 */
async function freeNames(ctx: Context, group: string, owner: number): Promise<Joining["which"]> {
  const rows = await ctx.db.all<{ id: string; name: string; here: number; known: number }>(
    `SELECT p.id, p.name, gp.person IS NOT NULL AS here, EXISTS (SELECT 1 FROM people other WHERE other.owner = p.owner AND other.user_id = :user) AS known
       FROM people p LEFT JOIN group_people gp ON gp.group_id = :group AND gp.person = p.id
      WHERE p.user_id IS NULL AND p.owner <> :user AND (p.owner = :owner OR p.id IN (SELECT person FROM group_people WHERE group_id = :group AND user_id IS NULL))
      ORDER BY p.name, p.id`,
    { group, owner, user: ctx.user.id },
  );
  const first = (name: string) => name.trim().split(/\s+/)[0]!.toLowerCase();
  return rows.map((row) => ({ ...row, likely: first(row.name) === first(ctx.name) }))
    .filter(({ here, likely, known }) => (here ? likely || !known : likely && !known))
    .map(({ id, name, likely }) => ({ id, name, likely }))
    .sort((a, b) => Number(b.likely) - Number(a.likely));
}
