import { type Context, telegramName } from "./context.ts";
import type { Statement } from "./db.ts";
import { type Input, bad } from "./input.ts";
import { type Person, listPeople } from "./people.ts";
import { type Plan, listPlans } from "./plans.ts";
import { type Split, type SplitRow, toSplit } from "./splits.ts";

const PAGE = 200;
/** Writes finish a moment after they take their timestamp: look back a little. */
const OVERLAP_MS = 5000;
const DAY = 86_400;

export interface SyncResult {
  /**
   * `name`: what friends see them as. `named`: they chose it themselves,
   * it no longer follows Telegram. `canWrite`: Telegram lets the bot write
   * to them. `muted`: they don't want its messages.
   */
  me: { id: string; name: string; named: boolean; canWrite: boolean; muted: boolean };
  people: Person[];
  /** The user's plans, all of them: splits that will be made by themselves. Like `people`, only with the last page. */
  plans: Plan[];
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
 */
export async function sync(ctx: Context, input: Input): Promise<SyncResult> {
  const { since, after } = parseCursor(input.cursor);
  const rows = await ctx.db.all<Omit<SplitRow, "lines"> & { has_lines: number; gone: number; changed: number }>(
    `SELECT s.id, s.kind, s.mode, s.title, s.emoji, s.category, s.note, s.currency, s.total, s.date, s.members,
            s.lines IS NOT NULL AS has_lines, s.created_by, s.created_at, s.updated_by, s.changed_at, s.version, s.deleted_at,
            mine.gone, max(s.changed_at, mine.changed_at) AS changed
       FROM (SELECT split_id, min(gone) AS gone, max(changed_at) AS changed_at
               FROM split_people WHERE user_id = :user GROUP BY split_id) mine
       JOIN splits s ON s.id = mine.split_id
      WHERE max(s.changed_at, mine.changed_at) > :since
         OR (max(s.changed_at, mine.changed_at) = :since AND s.id > :after)
      ORDER BY changed, s.id LIMIT :limit`,
    { user: ctx.user.id, since, after, limit: PAGE },
  );

  const last = rows[rows.length - 1];
  const more = rows.length === PAGE;
  const splits: Split[] = [];
  const gone: string[] = [];
  for (const row of rows) {
    if (row.gone === 1 || row.deleted_at !== null) gone.push(row.id);
    else splits.push(toSplit(row));
  }
  return {
    me: { id: ctx.me, name: ctx.name, named: ctx.named, canWrite: ctx.canWrite, muted: ctx.muted },
    people: more ? [] : await listPeople(ctx),
    plans: more ? [] : await listPlans(ctx),
    splits,
    gone: input.cursor === undefined ? [] : gone,
    cursor: more ? `${last!.changed}.${last!.id}` : String(ctx.ms),
    more,
  };
}

/** "<ms>" after a complete sync, "<ms>.<id>" in the middle of a long one. */
function parseCursor(cursor: unknown): { since: number; after: string } {
  if (cursor === undefined) return { since: 0, after: "" };
  const match = typeof cursor === "string" ? /^(\d{1,15})(?:\.([0-9A-Za-z-]{8,64}))?$/.exec(cursor) : null;
  if (!match) throw bad("cursor");
  const since = Number(match[1]);
  return match[2] ? { since, after: match[2] } : { since: Math.max(since - OVERLAP_MS, 0), after: "~" };
}

/** Remembers the user and their current name. One read, plus a write on the first visit of a day. */
export async function visit(ctx: Context): Promise<void> {
  const lang = (ctx.user.language_code ?? "en").slice(0, 8);
  const allowed = ctx.user.allows_write_to_pm === true ? 1 : 0;
  const known = await ctx.db.get<{ name: string; named: number; lang: string; can_write: number; muted: number; seen_at: number }>(
    "SELECT name, named, lang, can_write, muted, seen_at FROM users WHERE id = :id",
    { id: ctx.user.id },
  );
  // A name they chose themselves stays; Telegram's follows Telegram.
  const name = known?.named === 1 ? known.name : telegramName(ctx.user);
  const today = Math.floor(ctx.now / DAY);
  const first = !known || Math.floor(known.seen_at / DAY) < today;
  const same = known && known.name === name && known.lang === lang && known.can_write >= allowed;
  if (first || !same) {
    const statements: Statement[] = [{
      sql: `INSERT INTO users (id, name, lang, can_write, created_at, seen_at) VALUES (:id, :name, :lang, :allowed, :now, :now)
            ON CONFLICT (id) DO UPDATE SET name = CASE WHEN users.named = 1 THEN users.name ELSE excluded.name END,
              lang = excluded.lang, seen_at = excluded.seen_at, can_write = max(users.can_write, excluded.can_write)`,
      params: { id: ctx.user.id, name, lang, allowed, now: ctx.now },
    }];
    if (!known) statements.push(ctx.count("users_new"));
    if (first) statements.push(ctx.count("users_active"));
    await ctx.db.batch(statements);
  }
  ctx.name = name;
  ctx.named = known?.named === 1;
  ctx.canWrite = allowed === 1 || known?.can_write === 1;
  ctx.muted = known?.muted === 1;
}
