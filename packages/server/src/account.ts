import { type Context, telegramName } from "./context.ts";
import { pick } from "./db.ts";
import { ApiError } from "./errors.ts";
import { type Input, text } from "./input.ts";
import { forget } from "./plans.ts";

/** As long as a name the user gives a friend. */
const MAX_NAME = 35;

/**
 * What the user chose about themselves; only what is given changes.
 * - `canWrite`: what they answered when Telegram asked whether the bot may
 *   write to them.
 * - `muted`: their own switch for the bot's messages, which stays as they
 *   set it whatever Telegram allows.
 * - `name`: what friends see them as, in splits and in the bot's messages.
 *   Empty: the name from Telegram again.
 * Answers with the name as it is now.
 */
export async function saveMe(ctx: Context, input: Input): Promise<{ name: string; named: boolean }> {
  if (typeof input.canWrite === "boolean") {
    await ctx.db.run("UPDATE users SET can_write = :can WHERE id = :id", { can: input.canWrite ? 1 : 0, id: ctx.user.id });
  }
  if (typeof input.muted === "boolean") {
    await ctx.db.run("UPDATE users SET muted = :muted WHERE id = :id", { muted: input.muted ? 1 : 0, id: ctx.user.id });
  }
  if (input.name !== undefined) {
    const own = text(input, "name", MAX_NAME, { empty: true });
    ctx.name = own || telegramName(ctx.user);
    ctx.named = own !== "";
    await ctx.db.run("UPDATE users SET name = :name, named = :named WHERE id = :id", { name: ctx.name, named: ctx.named ? 1 : 0, id: ctx.user.id });
  }
  return { name: ctx.name, named: ctx.named };
}

/**
 * Deletes everything about the user. In splits with other people only the
 * name stays, no longer tied to Telegram: the others still need to know who
 * owed what. Splits nobody else can see go away with the account.
 */
export async function deleteMe(ctx: Context, input: Input): Promise<Record<string, never>> {
  if (input.confirm !== true) throw new ApiError("bad_request", "confirm");
  const known = await ctx.db.get<{ name: string }>("SELECT name FROM users WHERE id = :user", { user: ctx.user.id });
  const values = {
    user: ctx.user.id, me: ctx.me, name: known?.name ?? ctx.user.first_name, stub: `p${ctx.newId(12)}`, now: ctx.now, ms: ctx.ms,
  };
  const alone = `SELECT mine.split_id FROM split_people mine WHERE mine.user_id = :user
      AND NOT EXISTS (SELECT 1 FROM split_people other WHERE other.split_id = mine.split_id AND other.user_id <> :user AND other.gone = 0)`;
  const user = pick(values, ["user"]);
  await ctx.db.batch([
    { sql: `DELETE FROM changes WHERE split_id IN (${alone})`, params: user },
    { sql: `DELETE FROM splits WHERE id IN (${alone})`, params: user },
    { sql: "DELETE FROM split_people WHERE split_id NOT IN (SELECT id FROM splits) AND split_id IN (SELECT split_id FROM split_people WHERE user_id = :user)", params: user },
    {
      sql: "INSERT INTO people (id, owner, name, created_at) VALUES (:stub, 0, :name, :now)",
      params: pick(values, ["stub", "name", "now"]),
    },
    {
      sql: `UPDATE splits SET members = replace(members, '"' || :me || '"', '"' || :stub || '"'),
                              lines = replace(lines, '"' || :me || '"', '"' || :stub || '"'),
                              weights = replace(weights, '"' || :me || '"', '"' || :stub || '"'),
                              created_by = CASE WHEN created_by = :user THEN 0 ELSE created_by END,
                              updated_by = CASE WHEN updated_by = :user THEN 0 ELSE updated_by END, changed_at = :ms
             WHERE id IN (SELECT split_id FROM split_people WHERE user_id = :user)`,
      params: pick(values, ["user", "me", "stub", "ms"]),
    },
    // The others in those splits get them anew, with the name in place of the account: that goes by these rows, see sync.ts.
    {
      sql: `UPDATE split_people SET changed_at = :ms
             WHERE gone = 0 AND split_id IN (SELECT split_id FROM split_people WHERE user_id = :user)`,
      params: pick(values, ["user", "ms"]),
    },
    {
      sql: `UPDATE split_people SET person = CASE WHEN person = :me THEN :stub ELSE person END, user_id = NULL, changed_at = :ms
             WHERE user_id = :user`,
      params: pick(values, ["user", "me", "stub", "ms"]),
    },
    { sql: "UPDATE changes SET by_user = 0 WHERE by_user = :user", params: user },
    // Names the user gave to others may still be in splits other people see.
    { sql: "UPDATE people SET user_id = NULL WHERE user_id = :user", params: user },
    { sql: "UPDATE people SET owner = 0, ios_id = NULL WHERE owner = :user", params: user },
    { sql: "DELETE FROM people WHERE owner = 0 AND id NOT IN (SELECT person FROM split_people)" },
    { sql: "DELETE FROM invites WHERE owner = :user", params: user },
    { sql: "DELETE FROM reminders WHERE user_id = :user", params: user },
    { sql: "DELETE FROM photos WHERE user_id = :user", params: user },
    // Telegram keeps its own record of every payment; ours was for giving Stars back by a word to the bot.
    { sql: "DELETE FROM tips WHERE user_id = :user", params: user },
    { sql: "DELETE FROM outbox WHERE user_id = :user OR actor = :user", params: user },
    // After the line above: what the owners of those plans are told is not from the one who leaves.
    ...forget(values.user, values.me, values.name, values.now),
    { sql: "DELETE FROM users WHERE id = :user", params: user },
    ctx.count("users_deleted"),
  ]);
  return {};
}
