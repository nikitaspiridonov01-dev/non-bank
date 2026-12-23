// Telegram's side of the Mini App: who is calling, and calls to the Bot API.

import { BotError, type CallBot, type TelegramUser, Upload } from "../../packages/server/src/index.ts";

/** A Mini App left open keeps its first init data, so allow a day. */
const MAX_AGE_SECONDS = 24 * 60 * 60;

export interface InitData {
  user: TelegramUser;
  /** What followed `?startapp=` in the link that opened the app. */
  startParam: string | null;
}

/**
 * Checks the init data a Mini App sends and returns the user, or null. Only
 * Telegram and this bot know the token, so a valid hash means the user is
 * who they say (core.telegram.org/bots/webapps, "Validating data received
 * via the Mini App").
 */
export async function verifyInitData(raw: string, botToken: string, nowSec: number): Promise<InitData | null> {
  let fields: URLSearchParams;
  try {
    fields = new URLSearchParams(raw);
  } catch {
    return null;
  }
  const hash = fields.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  fields.delete("hash");
  const text = [...fields].map(([key, value]) => `${key}=${value}`).sort().join("\n");

  const secret = await hmac(new TextEncoder().encode("WebAppData"), botToken);
  const expected = new Uint8Array(await hmac(new Uint8Array(secret), text));
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected[i]! ^ Number.parseInt(hash.slice(i * 2, i * 2 + 2), 16);
  if (diff !== 0) return null;

  const signedAt = Number(fields.get("auth_date"));
  // A minute ahead is clock drift; more than that is not our server's time.
  if (!Number.isInteger(signedAt) || nowSec - signedAt > MAX_AGE_SECONDS || signedAt - nowSec > 60) return null;
  try {
    const user = JSON.parse(fields.get("user") ?? "") as TelegramUser;
    if (!Number.isSafeInteger(user.id) || user.id <= 0 || typeof user.first_name !== "string") return null;
    return { user, startParam: fields.get("start_param") };
  } catch {
    return null;
  }
}

async function hmac(key: Uint8Array, text: string): Promise<ArrayBuffer> {
  const imported = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", imported, new TextEncoder().encode(text));
}

/** The init data of a request: `Authorization: tma <init data>`. */
export function initDataOf(req: Request): string | null {
  const match = /^tma (.+)$/.exec(req.headers.get("authorization") ?? "");
  return match ? match[1]! : null;
}

/** Telegram's own Bot API. */
const BOT_API = "https://api.telegram.org";

/**
 * Bot API over HTTPS. The token is part of the address, so addresses never
 * reach a log or an error. `api` is for a Bot API that isn't Telegram's own:
 * a local Bot API server, or the stand-in of the browser checks.
 */
export function botCaller(token: string, api = BOT_API): CallBot {
  return async (method, params) => {
    const withFile = Object.values(params).some((value) => value instanceof Upload);
    let response: Response;
    try {
      response = await fetch(`${api}/bot${token}/${method}`, withFile
        // No content type of our own: `fetch` writes it, with the line that divides the form's parts.
        ? { method: "POST", body: form(params) }
        : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(params) });
    } catch {
      throw new BotError(0, `${method}: no connection to Telegram`);
    }
    const body = await response.json<{ ok: boolean; result?: unknown; description?: string; parameters?: { retry_after?: number } }>()
      .catch(() => null);
    if (body?.ok) return body.result;
    throw new BotError(response.status, `${method}: ${body?.description ?? "unexpected answer"}`, body?.parameters?.retry_after ?? null);
  };
}

/** What a picture is, by the ending of its name at Telegram. */
const PICTURES: Readonly<Record<string, string>> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" };

/**
 * A picture someone sent to the bot, as Telegram keeps it: first where it
 * is, then the picture itself. Its address has the bot's token in it, so
 * nothing of that address leaves this function: only the bytes, which are
 * handed on as they come, unread.
 */
export async function botPicture(token: string, file: string, maxSize: number, api = BOT_API): Promise<{ body: ReadableStream<Uint8Array> | null; type: string }> {
  const place = (await botCaller(token, api)("getFile", { file_id: file })) as { file_path?: string; file_size?: number };
  if (!place.file_path) throw new BotError(404, "getFile: no path");
  if ((place.file_size ?? 0) > maxSize) throw new BotError(413, "getFile: too large");
  let response: Response;
  try {
    response = await fetch(`${api}/file/bot${token}/${place.file_path}`);
  } catch {
    throw new BotError(0, "file: no connection to Telegram");
  }
  if (!response.ok) throw new BotError(response.status, "file: not there");
  const ending = /\.([a-z0-9]{1,5})$/i.exec(place.file_path)?.[1]?.toLowerCase() ?? "";
  return { body: response.body, type: PICTURES[ending] ?? "image/jpeg" };
}

/**
 * A call with a file in it goes as a form (core.telegram.org/bots/api,
 * "Sending files"): the file as it is, strings as they are, everything
 * else as JSON.
 */
function form(params: Record<string, unknown>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(params)) {
    if (value instanceof Upload) data.append(key, new Blob([value.body], { type: value.type }), value.name);
    else data.append(key, typeof value === "string" ? value : JSON.stringify(value));
  }
  return data;
}
