import type { Context, Platform } from "./context.ts";
import { ApiError } from "./errors.ts";
import { type Input, integer, matching } from "./input.ts";

// A photo of a receipt sent to the bot's chat. The bot answers with a button
// that opens the app on it. What is kept is Telegram's handle of the photo:
// the picture itself never comes here, and the handle is of use only with
// the bot's token.

/** As many as the scanner reads of one receipt. */
const MAX_PHOTOS = 3;
/** How long the button under the bot's answer works. */
const KEEP = 86_400;
const PHOTO_ID = /^[0-9A-Za-z]{8,32}$/;
/** Larger than a photo of a receipt needs to be, smaller than what the bot can fetch at all. */
export const MAX_PHOTO_SIZE = 12_000_000;

/** What a message from Telegram has of a picture. */
export interface Pictured {
  /** The same picture in several sizes, the largest last. */
  photo?: readonly { file_id: string; file_size?: number }[];
  /** A picture sent as a file, uncompressed. */
  document?: { file_id: string; mime_type?: string; file_size?: number };
  /** The same for photos sent together. */
  media_group_id?: string;
}

/** Telegram's handle of the picture in a message, or null when there is none worth reading. */
export function pictureIn(message: Pictured): string | null {
  const sizes = (message.photo ?? []).filter((size) => (size.file_size ?? 0) <= MAX_PHOTO_SIZE);
  const largest = sizes[sizes.length - 1];
  if (largest) return largest.file_id;
  const file = message.document;
  if (file && /^image\/(jpeg|png|webp|heic|heif)$/.test(file.mime_type ?? "") && (file.file_size ?? 0) <= MAX_PHOTO_SIZE) return file.file_id;
  return null;
}

/**
 * Remembers a picture someone sent. Returns the id for the button under the
 * bot's answer, or null when the picture joined ones sent with it, which
 * have their answer already: an album gets one button, not three.
 */
export async function keepPhoto(
  platform: Pick<Platform, "db" | "now">, newId: () => string, user: number, file: string, album: string | null,
): Promise<string | null> {
  const now = Math.floor(platform.now() / 1000);
  const id = newId();
  const params = { id, user, album: album === null ? id : `a${album.slice(0, 60)}`, file, now, max: MAX_PHOTOS };
  await platform.db.batch([
    { sql: "DELETE FROM photos WHERE created_at < :old", params: { old: now - KEEP } },
    {
      // Telegram may bring the photos of an album at the same moment: whichever is first makes the row.
      sql: `INSERT INTO photos (id, user_id, album, files, created_at) VALUES (:id, :user, :album, json_array(:file), :now)
            ON CONFLICT (user_id, album) DO UPDATE SET files = json_insert(photos.files, '$[#]', :file)
             WHERE json_array_length(photos.files) < :max`,
      params,
    },
  ]);
  const kept = await platform.db.get<{ id: string }>("SELECT id FROM photos WHERE user_id = :user AND album = :album", { user, album: params.album });
  return kept?.id === id ? id : null;
}

/**
 * For the app of whoever sent it: Telegram's handle of the `n`th picture,
 * and how many there are. Gone after a day, and never there for anyone else.
 */
export async function photoFile(ctx: Context, input: Input): Promise<{ file: string; count: number }> {
  const id = matching(input, "id", PHOTO_ID);
  const n = input.n === undefined ? 0 : integer(input, "n", 0, MAX_PHOTOS - 1);
  const row = await ctx.db.get<{ files: string }>(
    "SELECT files FROM photos WHERE id = :id AND user_id = :user AND created_at >= :since",
    { id, user: ctx.user.id, since: ctx.now - KEEP },
  );
  const files = row ? (JSON.parse(row.files) as string[]) : [];
  const file = files[n];
  if (file === undefined) throw new ApiError("not_found", "photo");
  return { file, count: files.length };
}
