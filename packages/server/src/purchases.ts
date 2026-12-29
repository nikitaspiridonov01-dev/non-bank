// Payments with Apple Pay that come by themselves. After every one of them
// the user's iPhone runs an automation they have set up once, and that sends
// the name of the shop and the sum to an address made for them and known to
// nobody else.
//
// Or it runs a shortcut that was given along ready-made. That is the same one
// for everybody, and so is the address in it: `hearShortcut`. What it is to do
// is said here and not in the shortcut, for nobody can change the copies of it
// that people have on their phones.
//
// An expense can't be added from here: those are in the user's Telegram
// cloud, which only their app can write. So a payment waits until the app
// looks for news, takes it, and says that it has it; then it is deleted
// here. The bot writes of it at once: from its message it is one tap to the
// expense, and one to who else it was for.

import { randomId, stableId } from "../../core/src/index.ts";
import { shopName, toldOf } from "../../core/src/purchase.ts";
import { Context, type Platform, appLink, dayOf, phoneLink } from "./context.ts";
import type { Statement } from "./db.ts";
import { type Input, bad, list, matching, oneOf } from "./input.ts";

/** What the phone writes a sum with takes less, and a shop is called something shorter. */
const MAX_SUM = 40;
const MAX_SHOP = 120;
/** The same payment told of twice: a terminal that stutters does that, and so do two automations for one card. In seconds. */
const TWICE = 90;
/** How long a payment waits for the app, in seconds, and how many of one user may. */
const KEEP = 90 * 86_400;
const MOST = 500;
/** As many as the app takes at a time. */
const AT_ONCE = 100;
/** How often a phone may tell of a payment: so many in a row, and one more in so many seconds. Whoever got hold of the address can't fill the user's list with it. */
const IN_A_ROW = 40;
const EVERY = 300;
/** Ids of expenses that came this way. Nothing else of the user's can be dropped by such an id. */
const PURCHASE = /^pay-[0-9A-Za-z]{16}$/;

/** The secret part of an address, and what a phone with the ready-made shortcut goes by. */
const TOKEN = /^[0-9A-Za-z]{22}$/;
/** The same in what such a phone was given, and sends along: a link to the app (`place` in miniapp/src/App.tsx). */
const GIVEN = /[?&]startapp=a_([0-9A-Za-z]{22})(?![0-9A-Za-z])/;
/** How many phones of one user may go by something of their own. The one that was the longest ago makes room. */
const PHONES = 10;
/** Whose an address is, or a phone. */
const OWNER = "SELECT user_id FROM phones WHERE token = :token UNION ALL SELECT user_id FROM phone_links WHERE token = :token";

/** A payment the app hasn't taken yet. */
export interface Purchase {
  /** And the id of the expense it becomes. */
  id: string;
  /** Empty when the phone didn't say. */
  shop: string;
  /** As the phone wrote it, "RSD 1,240.00"; the app reads it (core/src/purchase.ts). Empty when it didn't say. */
  sum: string;
  /** Unix seconds. */
  at: number;
  /** The user doesn't want it: if it is among their expenses already, it goes. */
  dropped?: true;
}

/** The address the phone sends payments to, and what came to it. */
export interface PayLink {
  url: string;
  /** What came last: a payment, a run by hand with nothing paid, or something without a shop and a sum. Null: nothing yet. */
  heard: "paid" | "trial" | "bare" | null;
  heardAt: number;
  /** When the last payment came; 0: none yet. */
  paidAt: number;
  /** The bot doesn't write of every payment. */
  quiet: boolean;
  /** Whose the phone is that was asked about: this user's, somebody else's, or nobody's yet. */
  phone?: "mine" | "other" | "new";
}

/**
 * The user's address as it is, or null when they have none. `set`: "on"
 * makes one, "off" takes it away: what is sent there goes nowhere, and the
 * next one is another. `quiet`: whether the bot writes of every payment.
 *
 * `phone`: a phone has run the ready-made shortcut by hand, and this is what
 * it goes by. The answer says whose it is. With `join` as well it is the
 * user's from now on, if it was nobody's: whoever has it can add to their
 * list, so they have to have said so.
 */
export async function payLink(ctx: Context, input: Input): Promise<PayLink | null> {
  const user = ctx.user.id;
  const phone = input.phone === undefined ? null : matching(input, "phone", TOKEN);
  const changes: Statement[] = [];
  if (input.set !== undefined) {
    changes.push(...(oneOf(input, "set", ["on", "off"] as const) === "off"
      ? [{ sql: "DELETE FROM phones WHERE user_id = :user", params: { user } }, { sql: "DELETE FROM phone_links WHERE user_id = :user", params: { user } }]
      : [{
        sql: "INSERT INTO phones (user_id, token, created_at) VALUES (:user, :token, :now) ON CONFLICT (user_id) DO NOTHING",
        params: { user, token: ctx.newId(22), now: ctx.now },
      }]));
  }
  if (input.join !== undefined) {
    if (input.join !== true || phone === null || input.set !== "on") throw bad("join");
    changes.push(
      {
        sql: `INSERT INTO phone_links (token, user_id, joined_at) SELECT :token, :user, :now WHERE NOT EXISTS (${OWNER})`,
        params: { token: phone, user, now: ctx.now },
      },
      // It has just been run by hand: that is what has been heard of it.
      {
        sql: `UPDATE phones SET heard = 'trial', heard_at = :now WHERE user_id = :user AND EXISTS (SELECT 1 FROM phone_links WHERE token = :token AND user_id = :user)`,
        params: { token: phone, user, now: ctx.now },
      },
      {
        sql: `DELETE FROM phone_links WHERE user_id = :user
                AND token NOT IN (SELECT token FROM phone_links WHERE user_id = :user ORDER BY joined_at DESC, rowid DESC LIMIT :most)`,
        params: { user, most: PHONES },
      },
    );
  }
  if (input.quiet !== undefined) {
    if (typeof input.quiet !== "boolean") throw bad("quiet");
    changes.push({ sql: "UPDATE phones SET quiet = :quiet WHERE user_id = :user", params: { quiet: input.quiet ? 1 : 0, user } });
  }
  if (changes.length > 0) await ctx.db.batch(changes);
  const row = await ctx.db.get<{ address: string; heard: PayLink["heard"]; heard_at: number | null; paid_at: number | null; quiet: number; owner: number | null }>(
    `SELECT token AS address, heard, heard_at, paid_at, quiet, (${OWNER}) AS owner FROM phones WHERE user_id = :user`, { user, token: phone },
  );
  return row && {
    url: phoneLink(ctx.site, row.address), heard: row.heard, heardAt: row.heard_at ?? 0, paidAt: row.paid_at ?? 0, quiet: row.quiet === 1,
    ...(phone !== null && { phone: row.owner === null ? "new" as const : row.owner === user ? "mine" as const : "other" as const }),
  };
}

/** What a phone has sent: the fields of it by their names. */
type Fields = readonly (readonly [name: string, value: string])[];
/** What that was, as in `PayLink`; or "unknown": the address is nobody's, or no longer; or "often": it was used too much in too little time. */
export type Heard = NonNullable<PayLink["heard"]> | "unknown" | "often";

/** What is said in it. Null: neither a shop nor a sum has a place in it. Both empty: it was run by hand. */
const read = (fields: Fields) => toldOf(fields.map(([name, value]) => [name.slice(0, 40), value.slice(0, MAX_SHOP)]));
const byHand = (told: ReturnType<typeof read>) => told !== null && told.shop === "" && told.sum === "";

/**
 * The ready-made shortcut has sent something, to the address that is in every
 * copy of it. It sends along what it was given last, a link; and a link it is
 * given again keeps and opens. It is given one when it is run by hand: to the
 * app, with what its phone goes by. One that nobody has said is theirs, or
 * no longer, gets something new to go by.
 */
export async function hearShortcut(platform: Platform, fields: Fields): Promise<Heard | { open: string }> {
  const told = read(fields);
  // Not one of ours, or not finished yet.
  if (told === null) return "bare";
  const token = fields.map(([, value]) => GIVEN.exec(value)?.[1]).find((one) => one !== undefined);
  const heard = token === undefined ? "unknown" : await hearPhone(platform, token, fields);
  if (!byHand(told)) return heard;
  return { open: appLink(platform.bot, `a_${token === undefined || heard === "unknown" ? randomId(22, platform.random) : token}`) };
}

/** The phone has sent something to an address of somebody's, or by what it goes by. */
export async function hearPhone(platform: Platform, token: string, fields: Fields): Promise<Heard> {
  const phone = await platform.db.get<{ user_id: number; quiet: number }>(`SELECT user_id, quiet FROM phones WHERE user_id = (${OWNER})`, { token });
  if (phone === null) return "unknown";
  // Nobody has signed in: the address says whose payment it is, and nothing here needs more of them than that.
  const ctx = new Context(platform, { id: phone.user_id, first_name: "" });
  const user = ctx.user.id;
  const told = read(fields);
  if (told === null || byHand(told)) {
    const heard = told === null ? "bare" : "trial";
    await ctx.db.run("UPDATE phones SET heard = :heard, heard_at = :now WHERE user_id = :user", { heard, now: ctx.now, user });
    return heard;
  }
  if (!(await ctx.paced(`pay/${user}`, EVERY, IN_A_ROW))) return "often";
  const purchase = { id: `pay-${ctx.newId()}`, shop: shopName(told.shop), sum: told.sum.slice(0, MAX_SUM) };
  const { id, shop, sum } = purchase;
  await ctx.db.batch([
    { sql: "DELETE FROM purchases WHERE paid_at < :old", params: { old: ctx.now - KEEP } },
    // Told of twice, a payment changes nothing here the second time, and what follows finds that its id isn't the last one. Whichever way it came: a phone may have both.
    {
      sql: `UPDATE phones SET heard = 'paid', heard_at = :now, paid_at = :now, last = :last, last_id = :id
             WHERE user_id = :user AND NOT (last IS :last AND paid_at > :now - :twice)`,
      params: { now: ctx.now, last: stableId("", shop, sum), id, user, twice: TWICE },
    },
    {
      sql: `INSERT INTO purchases (id, user_id, shop, sum, paid_at)
            SELECT :id, user_id, :shop, :sum, :now FROM phones
             WHERE user_id = :user AND last_id = :id AND (SELECT count(*) FROM purchases p WHERE p.user_id = phones.user_id) < :most`,
      params: { id, shop, sum, now: ctx.now, user, most: MOST },
    },
    ...(phone.quiet === 1 ? [] : [{
      sql: `INSERT INTO outbox (key, user_id, kind, ref, send_at)
            SELECT :key, user_id, 'purchase', :ref, :now FROM purchases WHERE id = :id`,
      params: { key: `${user}/purchase/${id}`, ref: JSON.stringify(purchase), now: ctx.now, id },
    }]),
    {
      sql: `INSERT INTO stats (day, event, n) SELECT :day, 'purchases', 1 FROM purchases WHERE id = :id
            ON CONFLICT (day, event) DO UPDATE SET n = n + 1`,
      params: { day: dayOf(ctx.ms), id },
    },
  ]);
  return "paid";
}

/** Payments that wait for the app, the first one first. */
export async function waitingPurchases(ctx: Context): Promise<Purchase[]> {
  const rows = await ctx.db.all<{ id: string; shop: string; sum: string; paid_at: number; dropped: number }>(
    "SELECT id, shop, sum, paid_at, dropped FROM purchases WHERE user_id = :user ORDER BY paid_at, id LIMIT :limit", { user: ctx.user.id, limit: AT_ONCE },
  );
  return rows.map(({ id, shop, sum, paid_at: at, dropped }) => ({ id, shop, sum, at, ...(dropped === 1 && { dropped: true as const }) }));
}

/** The app has them in the user's cloud: nothing of them stays here. */
export async function takePurchases(ctx: Context, input: Input): Promise<Record<string, never>> {
  const ids = list(input, "ids", AT_ONCE);
  await ctx.db.run("DELETE FROM purchases WHERE user_id = :user AND id IN (SELECT value FROM json_each(:ids))", { user: ctx.user.id, ids: JSON.stringify(ids) });
  return {};
}

/**
 * The user doesn't want a payment they were told of. The app may have it
 * already and may not: either way it finds this the next time it looks for
 * news, and leaves the payment out, or takes the expense away again.
 */
export async function dropPurchase(ctx: Context, id: string): Promise<void> {
  if (!PURCHASE.test(id)) throw bad("id");
  await ctx.db.run(
    `INSERT INTO purchases (id, user_id, shop, sum, paid_at, dropped) VALUES (:id, :user, '', '', :now, 1)
     ON CONFLICT (id) DO UPDATE SET dropped = 1, shop = '', sum = '' WHERE purchases.user_id = excluded.user_id`,
    { id, user: ctx.user.id, now: ctx.now },
  );
}
