// The stickers of a user's own cat, as a set of theirs at Telegram.
//
// The pictures come from core (stickers/): the same for everybody, in the
// colors of one cat, the one their friends see next to their name. The bot
// uploads them once, as a set that belongs to the user
// (core.telegram.org/bots/api#createnewstickerset), and from then on only
// says where it is. A set made by a bot has a name that ends in the bot's
// own, and ours has it in the title as well: whoever sees such a sticker in a
// chat and taps it is told where one gets a cat.

import { catStickers } from "../../core/src/stickers/index.ts";
import { BotError, Upload } from "./bot.ts";
import type { Context } from "./context.ts";
import { ApiError } from "./errors.ts";
import { escape } from "./messages.ts";
import { wordsFor } from "./words.ts";

/** Seconds between two tries to make a set for the same user: a second tap waits for the first. */
const PAUSE = 20;
/** What Telegram says when the bot may not do a thing for this user: they never opened its chat, or closed it. */
const STRANGER = /PEER_ID_INVALID|USER_ID_INVALID|user not found|chat not found|blocked by the user|user is deactivated/i;
/** Letters and digits of a set's name that are its own. */
const OWN = 12;
/** Said with "too_often" when it is we who wait: the first try is still on its way. */
const BUSY = "stickers";

export interface StickerSet {
  /** As Telegram knows it: "cat_…_by_<the bot>". */
  name: string;
  /** Opens the set in Telegram, with the button that adds it. */
  url: string;
  /** Made just now; false for one that was there. */
  made: boolean;
}

/** Where a set is looked at and added. */
export const stickersLink = (name: string): string => `https://t.me/addstickers/${name}`;

/**
 * The user's set of stickers: the one they have, or a new one, which takes
 * Telegram a few seconds. Throws "cant_write" when Telegram doesn't let the
 * bot do that for them yet, and "too_often" for a second try while the
 * first is on its way.
 */
export async function stickerSet(ctx: Context): Promise<StickerSet> {
  const bot = ctx.telegram;
  if (!bot) throw new ApiError("not_found", "bot");
  const had = (await ctx.db.get<{ stickers: string | null }>("SELECT stickers FROM users WHERE id = :id", { id: ctx.user.id }))?.stickers ?? null;
  // It is theirs to delete as well (Telegram's own @Stickers does that): then they get a new one.
  if (had !== null && (await bot.call("getStickerSet", { name: had }).then(() => true, missing))) return { name: had, url: stickersLink(had), made: false };

  const limit = `stickers/${ctx.user.id}`;
  if (!(await ctx.once(limit, PAUSE))) throw new ApiError("too_often", BUSY);
  // Not the user's id: a set's name is read by everyone a sticker is sent to.
  const name = `cat_${ctx.newId(OWN).toLowerCase()}_by_${ctx.bot}`;
  const pictures = catStickers(ctx.me);
  try {
    await bot.call("createNewStickerSet", {
      user_id: ctx.user.id, name, title: wordsFor(ctx.lang).stickers.title(ctx.bot),
      stickers: pictures.map(({ emoji }, at) => ({ sticker: `attach://s${at}`, format: "static", emoji_list: emoji })),
      // The files go along with the call, each under the name the list above has for it.
      ...Object.fromEntries(pictures.map((picture, at) => [`s${at}`, new Upload(`${picture.name}.png`, "image/png", picture.png)])),
    });
  } catch (error) {
    if (!(error instanceof BotError)) throw error;
    // Telegram makes a set only for someone the bot may write to. Whoever hasn't let it yet is most likely refused for that, whatever is said.
    if (error.code === 403 || (error.code === 400 && (STRANGER.test(error.message) || !ctx.canWrite))) {
      await ctx.db.batch([
        { sql: "UPDATE users SET can_write = 0 WHERE id = :user", params: { user: ctx.user.id } },
        // They say yes to Telegram's question and are back the same second: nothing is in the way of that try.
        { sql: "UPDATE limits SET until = :now WHERE key = :key", params: { key: limit, now: ctx.now } },
      ]);
      throw refused("cant_write", error);
    }
    if (error.retryAfter !== null) throw refused("too_often", error);
    throw error;
  }
  await ctx.db.batch([{ sql: "UPDATE users SET stickers = :name WHERE id = :id", params: { name, id: ctx.user.id } }, ctx.count("stickers")]);
  return { name, url: stickersLink(name), made: true };
}

/** Our word for a refusal of Telegram's, with Telegram's own kept behind it: the bot's chat is told both. */
function refused(code: "cant_write" | "too_often", said: BotError): ApiError {
  const error = new ApiError(code);
  error.cause = said;
  return error;
}

/** Telegram has no such set: that is an answer. Anything else it says is a failure. */
function missing(error: unknown): false {
  if (error instanceof BotError && error.code === 400) return false;
  throw error;
}

/**
 * The bot's answer to /stickers: one of the user's own stickers, and under
 * it the button that adds the set. Nothing here fails the message it
 * answers: Telegram would send that again.
 */
export async function sendStickers(ctx: Context, chat: number): Promise<void> {
  const bot = ctx.telegram;
  if (!bot) return;
  const w = wordsFor(ctx.lang).stickers;
  try {
    const { name, url } = await stickerSet(ctx);
    const under = { reply_markup: { inline_keyboard: [[{ text: w.add, url }]] } };
    const first = await bot.call("getStickerSet", { name })
      .then((set) => (set as { stickers?: { file_id?: string }[] } | null)?.stickers?.[0]?.file_id ?? null, () => null);
    // Without the sticker the button still leads to all of them.
    const shown = first !== null && (await bot.call("sendSticker", { chat_id: chat, sticker: first, ...under }).then(() => true, () => false));
    if (!shown) await bot.call("sendMessage", { chat_id: chat, text: w.ready, ...under });
  } catch (error) {
    if (!(error instanceof BotError) && !(error instanceof ApiError)) throw error;
    // Asked twice in a row, or Telegram brought the same message again: the first one answers.
    if (error instanceof ApiError && error.detail === BUSY) return;
    // What Telegram said goes along: whoever writes to us about it has the reason at hand.
    const said = error instanceof BotError ? error : error.cause instanceof BotError ? error.cause : null;
    const why = said ? `\n\n<code>${escape(said.message.slice(0, 200))}</code>` : "";
    await bot.call("sendMessage", { chat_id: chat, parse_mode: "HTML", text: `${escape(w.failed)}${why}` }).catch(() => undefined);
  }
}
