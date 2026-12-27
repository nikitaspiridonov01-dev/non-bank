import { BotError, Upload } from "./bot.ts";
import type { Context } from "./context.ts";
import { ApiError } from "./errors.ts";
import { type Input, bad, matching, oneOf } from "./input.ts";

const NAME = /^[\w-]{1,48}\.(json|csv)$/;
const TYPES = { json: "application/json", csv: "text/csv" } as const;
/**
 * In bytes, or in characters when the file comes as a string. More than a
 * user's whole Telegram cloud comes to when written out in full, with years
 * of splits next to it.
 */
export const MAX_FILE_SIZE = 20_000_000;
/** One file at a time: a second tap, or the monthly copy next to an export, waits. */
const PAUSE = 15;
/** After Telegram refused: the user may allow the bot to write and try again at once. */
const SHORT_PAUSE = 2;

const CAPTIONS = {
  export: "📦 Your Non Bank data, as you asked.",
  copy: "📦 A copy of your own expenses: one comes every month. Keep the file. Settings → Import brings everything back from it.",
  other: "📤 Your splits, written for another app. Open its import and choose this file.",
} as const;

/**
 * Sends the user a file the app has made of their own data, as a document
 * from the bot. Their expenses live in their Telegram cloud and are not
 * ours to keep: the file goes straight on to Telegram, and nothing of it is
 * stored or written to a log here. `file` is the text or its bytes; it is
 * not read, only passed on.
 */
export async function sendFile(ctx: Context, input: Input): Promise<Record<string, never>> {
  const name = matching(input, "name", NAME);
  const kind = oneOf(input, "kind", ["export", "copy", "other"] as const);
  const { file } = input;
  const size = typeof file === "string" ? file.length : file instanceof Uint8Array ? file.byteLength : 0;
  if (size === 0 || size > MAX_FILE_SIZE) throw bad("file");
  if (!ctx.telegram) throw new ApiError("not_found", "bot");
  if (!ctx.canWrite) throw new ApiError("cant_write");
  const limit = `file/${ctx.user.id}`;
  if (!(await ctx.once(limit, PAUSE))) throw new ApiError("too_often");

  const type = TYPES[name.endsWith(".csv") ? "csv" : "json"];
  try {
    await ctx.telegram.call("sendDocument", { chat_id: ctx.user.id, document: new Upload(name, type, file as string | Uint8Array), caption: CAPTIONS[kind] });
  } catch (error) {
    if (!(error instanceof BotError)) throw error;
    if (error.code === 403) {
      // Blocked, or never started the bot: the app asks them to allow it.
      await ctx.db.batch([
        { sql: "UPDATE users SET can_write = 0 WHERE id = :user", params: { user: ctx.user.id } },
        { sql: "UPDATE limits SET until = :soon WHERE key = :key", params: { key: limit, soon: ctx.now + SHORT_PAUSE } },
      ]);
      throw new ApiError("cant_write");
    }
    if (error.retryAfter !== null) throw new ApiError("too_often");
    throw error;
  }
  // How many, not what: the counters know nothing about the file.
  await ctx.db.batch([ctx.count(kind === "copy" ? "copies" : kind === "other" ? "exports_other" : "exports")]);
  return {};
}
