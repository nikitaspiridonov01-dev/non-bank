import { type ByCurrency, type Member, addSums, balances, mergeMembers } from "../../core/src/index.ts";
import { type Context, personUser, userPerson } from "./context.ts";
import { ApiError } from "./errors.ts";
import { shiftsWith } from "./groups.ts";
import { type Input, PERSON, bad, matching } from "./input.ts";

/** Not more often than this for the same person. */
const PAUSE = 2 * 86_400;

/** Asks someone who owes the user money to pay it back. */
export async function nudge(ctx: Context, input: Input): Promise<Record<string, never>> {
  const person = matching(input, "person", PERSON);
  const user = personUser(person);
  if (user === null || user === ctx.user.id) throw bad("person");
  // As the user's app shows it: with what the plans of their groups move to this person, or away from them.
  const owes = Object.entries(addSums(await debtsWith(ctx, user), (await shiftsWith(ctx.db, ctx.user.id, userPerson(user))).sums)).filter(([, amount]) => amount > 0);
  if (owes.length === 0) throw bad("person");
  if (!(await ctx.once(`nudge/${ctx.user.id}/${user}`, PAUSE))) throw new ApiError("too_often");
  await ctx.db.run(
    `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at) VALUES (:key, :to, 'nudge', :ref, :user, :now)
     ON CONFLICT (key) DO UPDATE SET ref = excluded.ref, send_at = excluded.send_at, attempts = 0`,
    { key: `${user}/nudge/${ctx.user.id}`, to: user, ref: JSON.stringify({ person: ctx.me, owes }), user: ctx.user.id, now: ctx.now },
  );
  return {};
}

/** What stands between the user and one other Telegram user, by currency, as the two alone have it. */
export async function debtsWith(ctx: Context, user: number): Promise<ByCurrency> {
  const rows = await ctx.db.all<{ currency: string; date: number; members: string; mine: string; theirs: string }>(
    `SELECT s.currency, s.date, s.members,
            (SELECT json_group_array(person) FROM split_people WHERE split_id = s.id AND user_id = :me AND gone = 0) AS mine,
            (SELECT json_group_array(person) FROM split_people WHERE split_id = s.id AND user_id = :them AND gone = 0) AS theirs
       FROM splits s
      WHERE s.deleted_at IS NULL
        AND s.id IN (SELECT split_id FROM split_people WHERE user_id = :me AND gone = 0)
        AND s.id IN (SELECT split_id FROM split_people WHERE user_id = :them AND gone = 0)`,
    { me: ctx.user.id, them: user },
  );
  const splits = rows.map(({ currency, date, members, mine, theirs }) => {
    const own = new Set(JSON.parse(mine) as string[]);
    const other = new Set(JSON.parse(theirs) as string[]);
    return {
      currency, date,
      members: mergeMembers(JSON.parse(members) as Member[], (id) => (own.has(id) ? "me" : other.has(id) ? "them" : id)),
    };
  });
  return balances(splits, "me", ctx.now).get("them") ?? {};
}
