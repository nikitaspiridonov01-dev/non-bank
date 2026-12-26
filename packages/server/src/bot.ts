import { type Platform, type TelegramUser, Context, appLink, countEvent, roomOf } from "./context.ts";
import { type Button, type Pending, escape, render } from "./messages.ts";
import { ApiError } from "./errors.ts";
import { type Pictured, keepPhoto, pictureIn } from "./photos.ts";
import { runPlans } from "./plans.ts";
import { queueReminders } from "./reminders.ts";
import { setDeleted } from "./splits.ts";
import { unlinkPerson } from "./invites.ts";
import { visit } from "./sync.ts";
import { type Checkout, type Payment, PAY_SUPPORT, answerCheckout, keepTip, refund } from "./tips.ts";

/** A Bot API method call. Throws `BotError` when Telegram refuses. */
export type CallBot = (method: string, params: Record<string, unknown>) => Promise<unknown>;

/** A file made on the spot, as a parameter of a call: it is sent along with it, not kept anywhere. */
export class Upload {
  readonly name: string;
  /** Its media type, like "text/csv". */
  readonly type: string;
  /** The text, or its bytes in UTF-8 as they came over the network: nothing here has to read them. */
  readonly body: string | Uint8Array;
  constructor(name: string, type: string, body: string | Uint8Array) {
    this.name = name;
    this.type = type;
    this.body = body;
  }
}

export class BotError extends Error {
  readonly code: number;
  /** Seconds to wait, when Telegram asks for it. */
  readonly retryAfter: number | null;
  constructor(code: number, description: string, retryAfter: number | null = null) {
    super(description);
    this.name = "BotError";
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export interface Bot {
  call: CallBot;
  /** Telegram ids that may ask for /stats. */
  owners: readonly number[];
}

const MAX_ATTEMPTS = 5;
/** How many times the database is asked for one message: to take it, and to cross it off. */
const MESSAGE_CALLS = 2;

/**
 * Sends messages that are due, reminders first. Runs every minute and right
 * after a request that caused a message. `limit` keeps one run within the
 * platform's number of queries: each message takes two.
 */
export async function deliver(platform: Platform, bot: Bot, limit = 15): Promise<number> {
  await queueReminders(platform);
  // What a plan makes brings messages of its own. Trouble with one of them must not hold the messages back.
  await runPlans(platform).catch(() => 0);
  const { db } = platform;
  const now = Math.floor(platform.now() / 1000);
  // Each message is two questions to the database after the one that finds them; the rest wait for the next run.
  limit = Math.min(limit, Math.floor((roomOf(platform) - 1) / MESSAGE_CALLS));
  if (limit < 1) return 0;
  const rows = await db.all<Pending>(
    `SELECT o.key, o.user_id, o.kind, o.ref, o.attempts, o.send_at, a.name AS actor_name, r.can_write, r.muted,
            s.kind AS split_kind, s.title, s.emoji, s.currency, s.total, s.members, s.deleted_at,
            (SELECT json_group_array(sp.person) FROM split_people sp
              WHERE sp.split_id = o.ref AND sp.user_id = o.user_id AND sp.gone = 0) AS mine,
            (SELECT c.diff FROM changes c WHERE c.split_id = o.ref ORDER BY c.version DESC LIMIT 1) AS diff,
            p.name AS person_name
       FROM outbox o
       LEFT JOIN users r ON r.id = o.user_id
       LEFT JOIN users a ON a.id = o.actor
       LEFT JOIN splits s ON s.id = o.ref
       LEFT JOIN people p ON p.id = o.ref
      WHERE o.send_at <= :now ORDER BY o.send_at LIMIT :limit`,
    { now, limit },
  );

  let sent = 0;
  for (const row of rows) {
    // Not to someone Telegram doesn't let us write to, and not to someone who turned the messages off.
    const message = row.can_write === 1 && row.muted !== 1 ? render(row) : null;
    // Taking the row first keeps two runs at the same time from sending it twice.
    const taken = await db.run(
      message
        ? "UPDATE outbox SET attempts = attempts + 1, send_at = :next WHERE key = :key AND send_at = :at AND attempts = :attempts"
        : "DELETE FROM outbox WHERE key = :key AND send_at = :at AND attempts = :attempts",
      { key: row.key, at: row.send_at, attempts: row.attempts, ...(message ? { next: now + 60 * 4 ** row.attempts } : {}) },
    );
    if (taken === 0 || !message) continue;
    const done = { key: row.key, attempts: row.attempts + 1 };
    try {
      await bot.call("sendMessage", {
        chat_id: row.user_id,
        text: message.text,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        ...(message.buttons.length > 0 ? { reply_markup: keyboard(platform, message.buttons) } : {}),
      });
      sent += 1;
      await db.run("DELETE FROM outbox WHERE key = :key AND attempts = :attempts", done);
    } catch (error) {
      if (!(error instanceof BotError)) throw error;
      if (error.code === 403) {
        // Blocked, or never started the bot: ask again in the app, not here.
        await db.batch([
          { sql: "UPDATE users SET can_write = 0 WHERE id = :user", params: { user: row.user_id } },
          { sql: "DELETE FROM outbox WHERE user_id = :user", params: { user: row.user_id } },
        ]);
      } else if (error.retryAfter !== null) {
        await db.run("UPDATE outbox SET send_at = :next, attempts = attempts - 1 WHERE key = :key AND attempts = :attempts", {
          ...done, next: now + error.retryAfter,
        });
        break;
      } else if (row.attempts + 1 >= MAX_ATTEMPTS || error.code === 400) {
        await db.run("DELETE FROM outbox WHERE key = :key AND attempts = :attempts", done);
      }
    }
  }
  return sent;
}

function keyboard({ bot }: Platform, buttons: readonly Button[]): unknown {
  return {
    inline_keyboard: buttons.map((button) => [
      button.action
        ? { text: button.text, callback_data: button.action }
        : { text: button.text, url: appLink(bot, button.open) },
    ]),
  };
}

/** The parts of a Telegram update the bot answers to. */
export interface Update {
  message?: Pictured & {
    message_id?: number; from?: TelegramUser; chat: { id: number; type: string }; text?: string; write_access_allowed?: unknown;
    /** Stars have been paid: see tips.ts. */
    successful_payment?: Payment;
  };
  callback_query?: { id: string; from: TelegramUser; data?: string; message?: { chat: { id: number }; message_id: number } };
  my_chat_member?: { from: TelegramUser; chat: { type: string }; new_chat_member: { status: string } };
  pre_checkout_query?: Checkout & { from: TelegramUser };
}

export async function handleUpdate(platform: Platform, bot: Bot, update: Update): Promise<void> {
  const { message, callback_query: query, my_chat_member: membership, pre_checkout_query: checkout } = update;
  // Telegram waits ten seconds for this answer and no longer: it goes before anything that asks the database.
  if (checkout) return answerCheckout(bot, checkout);
  if (membership?.chat.type === "private") {
    // Blocked or unblocked the bot.
    await platform.db.run("UPDATE users SET can_write = :can WHERE id = :id", {
      can: membership.new_chat_member.status === "member" ? 1 : 0, id: membership.from.id,
    });
    return;
  }
  if (query) return handleButton(platform, bot, query);
  if (!message?.from || message.chat.type !== "private") return;

  // Writing to the bot also lets it write back.
  const ctx = new Context(platform, { ...message.from, allows_write_to_pm: true });
  await visit(ctx);
  if (message.successful_payment) return keepTip(platform, bot, message.from.id, message.successful_payment);
  const picture = pictureIn(message);
  if (picture !== null) {
    // A photo of a receipt, sent or forwarded: one tap from here it is on the screen, read.
    const id = await keepPhoto(platform, () => ctx.newId(), message.from.id, picture, message.media_group_id ?? null);
    if (id === null) return;
    await bot.call("sendMessage", {
      chat_id: message.chat.id,
      text: "🧾 A receipt? I’ll read what is on it, and you say who had what.",
      ...(message.message_id === undefined ? {} : { reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } }),
      reply_markup: keyboard(platform, [{ text: "Split it", open: `f_${id}` }]),
    });
    await platform.db.batch([countEvent(platform.now(), "photos")]);
    return;
  }
  const [command = ""] = (message.text ?? "").split(/[\s@]/);
  const say = (text: string, buttons: Button[] = [{ text: "Open Non Bank", open: "home" }]) =>
    bot.call("sendMessage", {
      chat_id: message.chat.id, text, parse_mode: "HTML",
      ...(buttons.length > 0 ? { reply_markup: keyboard(platform, buttons) } : {}),
    });

  if (command === "/start") {
    await say(
      `Hi, ${escape(message.from.first_name)}! Non Bank splits bills with friends: by equal shares, by amounts, ` +
      "or item by item from a photo of the receipt. It remembers who owes whom in any currency.\n\n" +
      "Got a receipt? Send me a photo of it right here, and I’ll read it for you.",
    );
  } else if (command === "/help") {
    await say(
      "Open the app, tap + and add a split. Send it to your friends from there: they open the link, pick their name, " +
      "and see their share. I write here when someone adds you to a split, changes it or pays you back.\n\n" +
      "A photo of a receipt sent to this chat opens the app with its lines read: one tap, and you say who had what.",
    );
  } else if (command === "/paysupport") {
    await say(PAY_SUPPORT, []);
  } else if (command === "/refund") {
    await say(await refund(platform, bot, message.from.id), []);
  } else if (command === "/stats" && bot.owners.includes(message.from.id)) {
    await say(await stats(platform), []);
  }
}

async function handleButton(platform: Platform, bot: Bot, query: NonNullable<Update["callback_query"]>): Promise<void> {
  const [action, id = ""] = (query.data ?? "").split(" ");
  const ctx = new Context(platform, query.from);
  let answer = "Done";
  try {
    if (action === "undo") {
      const row = await platform.db.get<{ version: number }>("SELECT version FROM splits WHERE id = :id", { id });
      await setDeleted(ctx, { id, base: row?.version ?? 1 }, true);
      answer = "Removed. The debt is back as it was.";
    } else if (action === "unlink") {
      await unlinkPerson(ctx, { id });
      answer = "They no longer see your splits.";
    }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    answer = "This is no longer possible.";
  }
  await bot.call("answerCallbackQuery", { callback_query_id: query.id, text: answer, show_alert: true });
  if (query.message) {
    await bot.call("editMessageReplyMarkup", {
      chat_id: query.message.chat.id, message_id: query.message.message_id, reply_markup: { inline_keyboard: [] },
    }).catch((error: unknown) => {
      // The answer was shown; a message too old to edit is no reason to fail.
      if (!(error instanceof BotError)) throw error;
    });
  }
}

/** The last two weeks by day, for the owners. */
async function stats({ db, now, health }: Platform): Promise<string> {
  const since = new Date(now() - 13 * 86_400_000).toISOString().slice(0, 10);
  const rows = await db.all<{ day: string; event: string; n: number }>(
    "SELECT day, event, n FROM stats WHERE day >= :since ORDER BY day DESC, event", { since },
  );
  const totals = await db.get<{ users: number; splits: number }>(
    "SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM splits WHERE deleted_at IS NULL) AS splits",
  );
  const days = new Map<string, string[]>();
  for (const { day, event, n } of rows) days.set(day, [...(days.get(day) ?? []), `${event} ${n}`]);
  const lines = [...days].map(([day, events]) => `<b>${day}</b>  ${escape(events.join(", "))}`);
  // The counts are worth having also when the host can't say how it is.
  const host = await health?.().catch(() => []) ?? [];
  return [`Users: ${totals?.users ?? 0}. Splits: ${totals?.splits ?? 0}.`, ...lines, ...(host.length > 0 ? ["", ...host] : [])].join("\n");
}
