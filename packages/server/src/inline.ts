// The bot in the text field of a chat, any chat of the user's with whoever
// they like. Typed there, its name brings up their groups; the one they pick
// is sent as an invitation, with a button that lets in whoever presses it
// (grouplinks.ts). After them comes an invitation to the app itself.
//
// This is all the bot has to do with chats of other people: it isn't in
// them, isn't told which one it was, and reads nothing there
// (core.telegram.org/bots/api#inline-mode).

import { type Bot, BotError } from "./bot.ts";
import { Context, type Platform, type TelegramUser } from "./context.ts";
import { groupLinks, groupMessage } from "./grouplinks.ts";
import { appMessage } from "./share.ts";
import { wordsFor } from "./words.ts";

export interface InlineQuery {
  id: string;
  from: TelegramUser;
  /** What stands after the name of the bot. */
  query: string;
}

/** Files of the app (miniapp/public/bot): the small pictures in the list. */
const SMALL = { app: "/app/bot/app.png", group: "/app/bot/group.png" };
/** More than this many Telegram doesn't take. */
const MOST = 50;
/** Telegram keeps the answer for this long, in seconds: with every letter it asks anew. */
const KEPT = 10;

export async function answerInline(platform: Platform, bot: Bot, { id, from, query }: InlineQuery): Promise<void> {
  const ctx = new Context(platform, from);
  // In the language their app is in. Whoever has none is not made a user by this.
  const reader = await ctx.db.get<{ lang: string }>("SELECT lang FROM users WHERE id = :id", { id: from.id });
  const w = wordsFor(reader?.lang ?? from.language_code);
  const groups = reader === null ? [] : await groupsToInviteTo(ctx);
  const typed = query.trim().toLowerCase();
  const asked = typed === "" ? [] : groups.filter(({ name }) => name.toLowerCase().includes(typed));
  // What is typed may also be meant for nobody: better all of them than an empty list.
  const shown = asked.length > 0 ? asked : groups.slice(0, MOST - 1);
  const links = shown.length === 0 ? new Map<string, string>() : await groupLinks(ctx, shown.map((group) => group.id));
  const small = (path: string) => ({ url: `${ctx.site}${path}`, side: 192 });
  const results = shown.map((group) =>
    groupMessage(ctx, w, group.name, links.get(group.id)!, { title: group.name, about: w.inline.people(group.people), small: small(SMALL.group) }));
  // Whoever has found a group by its name isn't looking for this one.
  if (asked.length === 0) {
    results.push(appMessage(ctx, w, { title: w.inline.app, about: groups.length > 0 ? w.inline.noGroup : w.inline.noGroups, small: small(SMALL.app) }));
  }
  await bot.call("answerInlineQuery", { inline_query_id: id, results, cache_time: KEPT, is_personal: true })
    // They have typed on, and Telegram no longer waits for this one: sent again, it would be as late.
    .catch((error: unknown) => { if (!(error instanceof BotError)) throw error; });
}

/** The groups the user sees, the one they used last first. */
function groupsToInviteTo(ctx: Context): Promise<{ id: string; name: string; people: number }[]> {
  return ctx.db.all(
    `SELECT g.id, g.name, (SELECT count(DISTINCT coalesce(gp.user_id, gp.person)) FROM group_people gp WHERE gp.group_id = g.id) AS people
       FROM groups g WHERE g.id IN (SELECT group_id FROM group_people WHERE user_id = :user AND joined = 1)
      ORDER BY max(g.created_at * 1000, coalesce((SELECT max(sp.changed_at) FROM split_people sp WHERE sp.group_id = g.id AND sp.user_id = :user), 0)) DESC, g.name, g.id`,
    { user: ctx.user.id },
  );
}
