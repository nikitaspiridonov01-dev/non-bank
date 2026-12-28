// A link on its way to a chat. The bot makes a message ready with it: the
// picture of what is shared (cards.ts), a line about it, and a button that
// opens the app there. The app then lets the user pick a chat, and Telegram
// sends the message in their name (core.telegram.org/bots/webapps, "Sharing
// messages"). A bare link to the app would be shown in the chat with the
// picture of the bot, whatever it leads to.

import { BotError } from "./bot.ts";
import { type Context, pictureLink } from "./context.ts";
import { ApiError } from "./errors.ts";
import { ID, type Input, PERSON, matching } from "./input.ts";
import { type Invite, splitLink } from "./invites.ts";
import { createDebtLink } from "./webdebts.ts";
import { wordsFor } from "./words.ts";

/** How often Telegram is asked for one user on the whole, in seconds, and how many times in a row: more than that isn't someone sending links to friends. */
const EVERY = 10;
const AT_ONCE = 30;

export interface Shared extends Invite {
  /** Telegram's id of the message, for the app to show the choice of a chat. Null when there is none: then the link goes by itself. */
  message: string | null;
}

/**
 * A split on its way to a friend. With `person`, a friend the user added by
 * name, the link is to everything shared with them: whoever opens it is
 * them, and isn't asked which of the names is theirs. A name that somebody
 * else gave them can't have such a link from here: then it is the split's.
 */
export async function shareSplit(ctx: Context, input: Input): Promise<Shared> {
  const words = wordsFor(ctx.lang);
  const id = matching(input, "split", ID);
  // The picture is of this moment: its address is one that nobody has been given before.
  const ready = ({ token, url, web }: Invite, text: string) =>
    leaveMessage(ctx, linkMessage(token, text, pictureLink(web, ctx.now), { text: words.open, url }));
  if (input.person !== undefined) {
    const link = await createDebtLink(ctx, { person: matching(input, "person", PERSON) }).catch((error: unknown) => {
      if (error instanceof ApiError && error.code === "not_found") return null;
      throw error;
    });
    if (link) return { ...link, message: await ready(link, words.share.debts) };
  }
  const { invite, split } = await splitLink(ctx, id);
  // What was paid back has no page of its own, and so no picture.
  return { ...invite, message: split.kind === "payback" ? null : await ready(invite, words.share.split(split.title || words.split)) };
}

/** Leaves a message with Telegram for the user to send, and gives its id, or null when it can't be left there: nobody has to stay without the link for that. */
export async function leaveMessage(ctx: Context, result: Record<string, unknown>): Promise<string | null> {
  if (!ctx.telegram || !(await ctx.paced(`share/${ctx.user.id}`, EVERY, AT_ONCE))) return null;
  try {
    const { id } = (await ctx.telegram.call("savePreparedInlineMessage", {
      user_id: ctx.user.id, result, allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true,
    })) as { id: string };
    return id;
  } catch (error) {
    if (error instanceof BotError) return null;
    throw error;
  }
}

/** What a message is in a list of several, before it is sent: only whoever picks one of them sees that. `small`: a square picture and its side. */
export interface Shown { title: string; about: string; small: { url: string; side: number } }

/** A message with a large picture over its text and one button under it, as an answer of the bot (core.telegram.org/bots/api#inlinequeryresultarticle). */
export function linkMessage(id: string, text: string, picture: string, button: { text: string; url: string }, shown?: Shown): Record<string, unknown> {
  return {
    type: "article", id, title: shown?.title ?? text,
    ...(shown && { description: shown.about, thumbnail_url: shown.small.url, thumbnail_width: shown.small.side, thumbnail_height: shown.small.side }),
    input_message_content: { message_text: text, link_preview_options: { url: picture, prefer_large_media: true, show_above_text: true } },
    reply_markup: { inline_keyboard: [[button]] },
  };
}
