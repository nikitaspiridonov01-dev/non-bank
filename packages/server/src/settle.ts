// Everything two people owe each other, closed at once. Debts are kept in
// the currency they were made in, so each of them is closed by a payback of
// its own, in that currency and in the direction it goes: then every one of
// them comes to nothing, whatever the rates do later. The paybacks are saved
// together, and the other one gets one message about all of them, with one
// button that takes all of them back.

import { isCurrency } from "../../core/src/index.ts";
import type { Context } from "./context.ts";
import { ApiError } from "./errors.ts";
import { type Input, bad, integer, list, matching, object } from "./input.ts";
import type { Settled } from "./messages.ts";
import { resolvePeople } from "./people.ts";
import { addSplits, readSplit } from "./splits.ts";

/** More currencies than two people will ever owe each other in. */
const MAX_DEBTS = 40;
/** What the ids of the paybacks begin with. With the action before it, it has to fit into a button of the bot. */
const SETTLED = /^[0-9A-Za-z]{8,32}$/;

/**
 * One payback for each currency the user and a friend have a debt in.
 * `paid` is what was handed over for all of it: the debts don't need it, but
 * the friend, who looks for it in their bank, does. Sent twice, it counts once.
 */
export async function settleAll(ctx: Context, input: Input): Promise<{ version: number }> {
  const id = matching(input, "id", SETTLED);
  const read = list(input, "paybacks", MAX_DEBTS).map((value, i) => {
    const each = object(value, `paybacks.${i}`);
    const payback = matching(each, "id", /^[0-9A-Za-z]{8,32}-\d{1,2}$/);
    if (!payback.startsWith(`${id}-`)) throw bad(`paybacks.${i}.id`);
    const { data } = readSplit(ctx, { ...object(each.split, `paybacks.${i}.split`), waiting: undefined });
    if (data.kind !== "payback") throw bad(`paybacks.${i}.kind`);
    return { id: payback, data, lines: [] };
  });
  if (read.length === 0) throw bad("paybacks");
  const ids = await resolvePeople(ctx, [...new Set(read.flatMap(({ data }) => data.members.map((m) => m.id)))], new Set());
  for (const { data } of read) data.members = data.members.map((m) => ({ ...m, id: ids.get(m.id) ?? m.id }));
  // Between the user and one other person, the same one in all of them.
  const friends = new Set(read.map(({ data: { members } }) => (members.length === 2 && members.some((m) => m.id === ctx.me) ? members.find((m) => m.id !== ctx.me)?.id : undefined)));
  if (friends.size !== 1 || friends.has(undefined)) throw bad("paybacks: people");

  const paid = input.paid === undefined ? null : object(input.paid, "paid");
  if (paid && !isCurrency(paid.currency)) throw bad("paid.currency");
  const news: Settled = {
    id, sums: read.map(({ data }) => [data.currency, data.total]),
    // Nothing is handed over where the debts of the two outweigh each other.
    paid: paid && integer(paid, "amount") > 0 ? { currency: paid.currency as string, amount: integer(paid, "amount"), mine: paid.from === ctx.me } : null,
  };
  const saved = await addSplits(ctx, read, (write, ids) => [
    {
      sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
            SELECT DISTINCT sp.user_id || '/settled/' || :id, sp.user_id, 'settled', :news, :user, :now
              FROM split_people sp JOIN splits s ON s.id = sp.split_id AND s.write_id = :write
             WHERE sp.split_id IN (SELECT value FROM json_each(:ids)) AND sp.gone = 0 AND sp.user_id IS NOT NULL AND sp.user_id <> :user
            ON CONFLICT (key) DO NOTHING`,
      params: { id, ids, news: JSON.stringify(news), user: ctx.user.id, now: ctx.now, write },
    },
    ctx.count("paybacks", read.length),
    ctx.count("settled_all"),
  ]);
  if (saved < read.length) {
    // Sent a second time after it did arrive the first time is a success; an id that is somebody else's is not.
    const mine = await ctx.db.all(
      "SELECT 1 FROM splits WHERE id IN (SELECT value FROM json_each(:ids)) AND created_by = :user",
      { ids: JSON.stringify(read.map((each) => each.id)), user: ctx.user.id },
    );
    if (mine.length < read.length) throw new ApiError("conflict");
  }
  return { version: 1 };
}

/** Takes back all that was closed at once, as far as it still stands: the button under the message about it. */
export async function unsettle(ctx: Context, input: Input): Promise<void> {
  const id = matching(input, "id", SETTLED);
  // The ids that begin with this one and a dash: "." is the sign after it.
  const standing = await ctx.db.all<{ id: string; currency: string; total: number }>(
    `SELECT DISTINCT s.id, s.currency, s.total FROM splits s JOIN split_people sp ON sp.split_id = s.id
      WHERE s.id >= :from AND s.id < :until AND s.kind = 'payback' AND s.deleted_at IS NULL AND sp.user_id = :user AND sp.gone = 0
      ORDER BY length(s.id), s.id`,
    { from: `${id}-`, until: `${id}.`, user: ctx.user.id },
  );
  if (standing.length === 0) throw new ApiError("not_found", "split");
  const write = ctx.newId();
  const ids = JSON.stringify(standing.map((s) => s.id));
  const news: Settled = { id, sums: standing.map(({ currency, total }) => [currency, total]), paid: null };
  await ctx.db.batch([
    {
      sql: `UPDATE splits SET deleted_at = :now, updated_by = :user, changed_at = :ms, version = version + 1, write_id = :write
             WHERE id IN (SELECT value FROM json_each(:ids)) AND deleted_at IS NULL`,
      params: { ids, write, user: ctx.user.id, now: ctx.now, ms: ctx.ms },
    },
    // Everyone in them learns of it with their next look: that goes by these rows, see sync.ts.
    {
      sql: `UPDATE split_people SET changed_at = :ms WHERE gone = 0 AND split_id IN (SELECT id FROM splits WHERE id IN (SELECT value FROM json_each(:ids)) AND write_id = :write)`,
      params: { ids, write, ms: ctx.ms },
    },
    {
      sql: `INSERT INTO changes (split_id, version, at, by_user, kind)
            SELECT id, version, :now, :user, 'deleted' FROM splits WHERE id IN (SELECT value FROM json_each(:ids)) AND write_id = :write
            ON CONFLICT (split_id, version) DO NOTHING`,
      params: { ids, write, user: ctx.user.id, now: ctx.now },
    },
    {
      // In place of the news that it was closed, where that has not gone out yet.
      sql: `INSERT INTO outbox (key, user_id, kind, ref, actor, send_at)
            SELECT DISTINCT sp.user_id || '/settled/' || :id, sp.user_id, 'unsettled', :news, :user, :now
              FROM split_people sp JOIN splits s ON s.id = sp.split_id AND s.write_id = :write
             WHERE sp.split_id IN (SELECT value FROM json_each(:ids)) AND sp.gone = 0 AND sp.user_id IS NOT NULL AND sp.user_id <> :user
            ON CONFLICT (key) DO UPDATE SET kind = excluded.kind, ref = excluded.ref, actor = excluded.actor, attempts = 0, send_at = excluded.send_at`,
      params: { id, ids, news: JSON.stringify(news), user: ctx.user.id, now: ctx.now, write },
    },
  ]);
}
