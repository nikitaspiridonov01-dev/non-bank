import { type Context, telegramName, telegramUsername, zoneNamed } from "./context.ts";
import type { Statement } from "./db.ts";
import { type Group, listGroups } from "./groups.ts";
import { type Input, bad } from "./input.ts";
import { type Person, listPeople } from "./people.ts";
import { type Plan, listPlans } from "./plans.ts";
import { type Purchase, waitingPurchases } from "./purchases.ts";
import { type Split, type SplitRow, toSplit } from "./splits.ts";

const PAGE = 200;
/** Writes finish a moment after they take their timestamp: look back a little. */
const OVERLAP_MS = 5000;
const DAY = 86_400;

/** What a row of `sync` has besides the split: whether the user is out of it, and when it last changed for them. */
type ChangedRow = Omit<SplitRow, "lines"> & { has_lines: number; group_id: string | null; gone: number; changed: number };

const COLUMNS = `s.id, s.kind, s.mode, s.title, s.emoji, s.category, s.note, s.currency, s.total, s.date, s.members,
            s.lines IS NOT NULL AS has_lines, s.created_by, s.created_at, s.updated_by, s.changed_at, s.version, s.deleted_at, s.waiting`;

export interface SyncResult {
  /**
   * `name`: what friends see them as. `named`: they chose it themselves,
   * it no longer follows Telegram. `canWrite`: Telegram lets the bot write
   * to them. `muted`: they don't want its messages. `details`: where to
   * pay them, as the people they split with see it, empty for none;
   * `detailsAt`: when they last said that it is right, in seconds.
   */
  me: { id: string; name: string; named: boolean; canWrite: boolean; muted: boolean; details: string; detailsAt: number };
  /** Everyone the user can split with. Null: as they were, the app keeps what it has (see `light`). */
  people: Person[] | null;
  /** The user's plans, all of them: splits that will be made by themselves. Like `people`, only with the last page, and null when unchanged. */
  plans: Plan[] | null;
  /** The groups the user sees, all of them. Like `people`. */
  groups: Group[] | null;
  /** Payments of the user's phone for the app to take, with the last page; not there when there are none. They come until it says that it has them. */
  purchases?: Purchase[];
  splits: Split[];
  /** Splits that were deleted or that the user is no longer part of. */
  gone: string[];
  /** Send it back next time to get only what is new. */
  cursor: string;
  more: boolean;
}

/**
 * Everything that changed for this user since `cursor`; without one, all of
 * it. The app keeps the splits on the device and works out balances there,
 * so it opens at once and this stays a cheap query.
 *
 * `light` is the look the app takes every half a minute while it is open:
 * when no split has changed, people, groups and plans are not worked out
 * again and come as null. A group that has changed brings the groups, and
 * people as well: whoever has come into it is a new friend. A friend's new
 * name alone reaches the app with its next full sync, which it makes
 * whenever it comes to the front.
 */
export async function sync(ctx: Context, input: Input): Promise<SyncResult> {
  const { since, after } = parseCursor(input.cursor);
  const rows = await changedSplits(ctx, since, after);

  const last = rows[rows.length - 1];
  const more = rows.length === PAGE;
  // Nothing new among the splits, and the app said that is all it wants to know.
  const same = input.light === true && input.cursor !== undefined && rows.length === 0;
  const alike = same && ctx.groupsAt < since;
  const splits: Split[] = [];
  const gone: string[] = [];
  for (const row of rows) {
    if (row.gone === 1 || row.deleted_at !== null) gone.push(row.id);
    else splits.push(toSplit(row));
  }
  return {
    me: { id: ctx.me, name: ctx.name, named: ctx.named, canWrite: ctx.canWrite, muted: ctx.muted, details: ctx.details, detailsAt: ctx.detailsAt },
    people: more ? [] : alike ? null : await listPeople(ctx),
    plans: more ? [] : same ? null : await listPlans(ctx),
    groups: more ? [] : alike ? null : await listGroups(ctx),
    ...(!more && ctx.purchases > 0 && { purchases: await waitingPurchases(ctx) }),
    splits,
    gone: input.cursor === undefined ? [] : gone,
    cursor: more ? `${last!.changed}.${last!.id}` : String(ctx.ms),
    more,
  };
}

/**
 * The user's splits that changed after `since`, oldest change first, a page
 * of them. Every change of a split stamps the rows of everyone in it
 * (`split_people.changed_at`), so the ones that changed are found by an
 * index, without reading the rest. From the beginning there is nothing to
 * leave out, and the index would only be a detour.
 */
function changedSplits(ctx: Context, since: number, after: string): Promise<ChangedRow[]> {
  const recent = since > 0
    ? "AND split_id IN (SELECT split_id FROM split_people WHERE user_id = :user AND changed_at >= :since)" : "";
  return ctx.db.all<ChangedRow>(
    `SELECT ${COLUMNS}, mine.group_id, mine.gone, max(s.changed_at, mine.changed_at) AS changed
       FROM (SELECT split_id, min(gone) AS gone, max(changed_at) AS changed_at, max(CASE WHEN gone = 0 THEN group_id END) AS group_id
               FROM split_people WHERE user_id = :user ${recent} GROUP BY split_id) mine
       JOIN splits s ON s.id = mine.split_id
      WHERE max(s.changed_at, mine.changed_at) > :since
         OR (max(s.changed_at, mine.changed_at) = :since AND s.id > :after)
      ORDER BY changed, s.id LIMIT :limit`,
    { user: ctx.user.id, since, after, limit: PAGE },
  );
}

/** "<ms>" after a complete sync, "<ms>.<id>" in the middle of a long one. */
function parseCursor(cursor: unknown): { since: number; after: string } {
  if (cursor === undefined) return { since: 0, after: "" };
  const match = typeof cursor === "string" ? /^(\d{1,15})(?:\.([0-9A-Za-z-]{8,64}))?$/.exec(cursor) : null;
  if (!match) throw bad("cursor");
  const since = Number(match[1]);
  return match[2] ? { since, after: match[2] } : { since: Math.max(since - OVERLAP_MS, 0), after: "~" };
}

/**
 * Remembers the user and their current name. One read, plus a write on the
 * first visit of a day. The read says as well whether there is news of
 * their groups, and payments of their phone: the look for news asks for
 * nothing else then.
 *
 * Their language as well: the one the bot writes to them in. The app says
 * with every call which language it is in, and that is the one: they may
 * have chosen another than their Telegram's. `chat`: this is a message to
 * the bot and not the app, and all it knows is the language of Telegram
 * itself, a first guess that never replaces what the app has said.
 *
 * And the time zone of their phone, for the day on the picture of a link
 * they send (cards.ts): of all that calls, only the app says it.
 */
export async function visit(ctx: Context, chat = false): Promise<void> {
  const said = (ctx.user.language_code ?? "en").slice(0, 8);
  const allowed = ctx.user.allows_write_to_pm === true ? 1 : 0;
  const username = telegramUsername(ctx.user);
  const known = await ctx.db.get<{
    name: string; named: number; lang: string; can_write: number; muted: number; seen_at: number; username: string | null;
    details: string | null; details_at: number | null; zone: string | null; groups_at: number | null; purchases: number;
  }>(
    `SELECT name, named, lang, can_write, muted, seen_at, username, details, details_at, zone,
            (SELECT max(g.changed_at) FROM group_people mine JOIN groups g ON g.id = mine.group_id WHERE mine.user_id = :id AND mine.joined = 1) AS groups_at,
            (SELECT count(*) FROM purchases WHERE user_id = :id) AS purchases
       FROM users WHERE id = :id`,
    { id: ctx.user.id },
  );
  const lang = chat && known ? known.lang : said;
  // A name they chose themselves stays; Telegram's follows Telegram.
  const name = known?.named === 1 ? known.name : telegramName(ctx.user);
  const was = known?.zone ?? null;
  const zone = ctx.user.zone === undefined || ctx.user.zone === was ? was : zoneNamed(ctx.user.zone) ?? was;
  const today = Math.floor(ctx.now / DAY);
  const first = !known || Math.floor(known.seen_at / DAY) < today;
  const same = known && known.name === name && known.lang === lang && known.can_write >= allowed && known.username === username && was === zone;
  if (first || !same) {
    const statements: Statement[] = [{
      sql: `INSERT INTO users (id, name, lang, can_write, username, zone, created_at, seen_at)
            VALUES (:id, :name, :lang, :allowed, :username, :zone, :now, :now)
            ON CONFLICT (id) DO UPDATE SET name = CASE WHEN users.named = 1 THEN users.name ELSE excluded.name END,
              lang = excluded.lang, seen_at = excluded.seen_at, can_write = max(users.can_write, excluded.can_write),
              username = excluded.username, zone = excluded.zone`,
      params: { id: ctx.user.id, name, lang, allowed, username, zone, now: ctx.now },
    }];
    if (!known) statements.push(ctx.count("users_new"));
    if (first) statements.push(ctx.count("users_active"));
    await ctx.db.batch(statements);
  }
  ctx.name = name;
  ctx.lang = lang;
  ctx.named = known?.named === 1;
  ctx.canWrite = allowed === 1 || known?.can_write === 1;
  ctx.muted = known?.muted === 1;
  ctx.details = known?.details ?? "";
  ctx.detailsAt = ctx.details ? known?.details_at ?? 0 : 0;
  ctx.groupsAt = known?.groups_at ?? 0;
  ctx.purchases = known?.purchases ?? 0;
}
