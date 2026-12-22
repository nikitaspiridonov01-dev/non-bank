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
