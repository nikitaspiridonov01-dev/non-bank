import type { Context, Platform } from "./context.ts";
import { type Input, bad, integer, list, matching, object, text } from "./input.ts";

/**
 * Replaces the user's reminders with the list from their device. The app
 * works out the moments, because only it knows the user's time zone.
 */
export async function saveReminders(ctx: Context, input: Input): Promise<{ count: number }> {
  const latest = ctx.now + 6 * 366 * 86_400;
  const reminders = list(input, "reminders", 200).flatMap((value, i) => {
    const reminder = object(value, `reminders.${i}`);
    const moments = list(reminder, "at", 60).map((at) => integer({ at }, "at", 0, latest)).filter((at) => at > ctx.now);
    if (moments.length === 0) return [];
    return [{
      id: matching(reminder, "id", /^[0-9A-Za-z.-]{1,64}$/),
      emoji: text(reminder, "emoji", 16),
      text: text(reminder, "text", 60, { empty: true }),
      moments: [...new Set(moments)].sort((a, b) => a - b),
    }];
  });
  if (new Set(reminders.map((r) => r.id)).size !== reminders.length) throw bad("reminders: duplicate id");
  const params = { user: ctx.user.id, list: JSON.stringify(reminders) };
  await ctx.db.batch([
    {
      sql: `DELETE FROM reminders WHERE user_id = :user
               AND id NOT IN (SELECT json_extract(value, '$.id') FROM json_each(:list))`,
      params,
    },
    {
      sql: `INSERT INTO reminders (user_id, id, emoji, text, moments, next_at)
            SELECT :user, json_extract(value, '$.id'), json_extract(value, '$.emoji'), json_extract(value, '$.text'),
                   json_extract(value, '$.moments'), json_extract(value, '$.moments[0]')
              FROM json_each(:list) WHERE true
            ON CONFLICT (user_id, id) DO UPDATE SET emoji = excluded.emoji, text = excluded.text,
              moments = excluded.moments, next_at = excluded.next_at
             WHERE reminders.moments <> excluded.moments OR reminders.text <> excluded.text OR reminders.emoji <> excluded.emoji`,
      params,
    },
  ]);
  return { count: reminders.length };
}

/**
 * Turns reminders that are due into messages. Runs every minute. Moments
 * missed while nothing ran give one message, not one each.
 */
export async function queueReminders({ db, now }: Pick<Platform, "db" | "now">): Promise<void> {
  const params = { now: Math.floor(now() / 1000) };
  await db.batch([
    {
      sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
            SELECT user_id || '/reminder/' || id, user_id, 'reminder',
                   json_object('id', id, 'emoji', emoji, 'text', text), 0, :now
              FROM reminders WHERE next_at <= :now
            ON CONFLICT (key) DO UPDATE SET ref = excluded.ref, send_at = excluded.send_at, attempts = 0`,
      params,
    },
    {
      sql: `UPDATE reminders SET next_at = coalesce((SELECT min(j.value) FROM json_each(reminders.moments) j WHERE j.value > :now), 0)
             WHERE next_at <= :now`,
      params,
    },
    { sql: "DELETE FROM reminders WHERE next_at = 0" },
  ]);
}
