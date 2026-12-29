// Routes of the Telegram Mini App:
//
//   POST /v2/<method>   what the app calls; the user comes from Telegram's
//                       signed init data, there are no other accounts
//   POST /v2/file_send  the one call whose body is not JSON: a file for the
//                       bot to pass on to the user's chat (see readFile)
//   POST /v2/photo_get  the one call whose answer is not JSON: a photo the
//                       user sent to the bot's chat, for the app to read
//   POST /tg/webhook    updates for the bot
//
// and, for people without Telegram, the page of a split (websplit.ts), for
// the user's phone, what it tells of a payment (pay.ts), and for the AI and
// the automations they let read their expenses, those (access.ts).
//
// The logic is in packages/server. Everything here is off (404) until
// TELEGRAM_BOT_TOKEN is set.

import {
  ApiError, type Bot, BotError, type Db, type ErrorCode, MAX_FILE_SIZE, MAX_PHOTO_SIZE, type Platform, type Update,
  call, deliver, handleUpdate, positional,
} from "../../packages/server/src/index.ts";
import { sameSecret } from "./admin.ts";
import { logEvent } from "./log.ts";
import { readersHealth } from "./router.ts";
import { botCaller, botPicture, initDataOf, verifyInitData } from "./telegram.ts";
import { thinker } from "./think.ts";
import { indexOf } from "./transfers.ts";

export interface MiniAppEnv {
  DB: D1Database;
  LOG_LEVEL: string;
  /** From BotFather. `wrangler secret put TELEGRAM_BOT_TOKEN`. */
  TELEGRAM_BOT_TOKEN?: string;
  /** Bot's username without the @. */
  TELEGRAM_BOT_USERNAME?: string;
  /** The app's short name at that bot, if it was given one in BotFather: t.me/<bot>/<app>. */
  TELEGRAM_APP_NAME?: string;
  /** Any 32+ random characters, given to Telegram in setWebhook. */
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** Comma-separated Telegram ids that may use /stats. */
  TELEGRAM_OWNER_IDS?: string;
  /** Where the Bot API is, if not at Telegram: "http://127.0.0.1:8081" for a local Bot API server or a test. */
  TELEGRAM_API_URL?: string;
  /** Cloudflare's models, on the Worker's own binding: what an expense is by its title (think.ts). */
  AI?: Ai;
  /** Opens what happened at an address on Base, Solana and others (transfers.ts). Without it the app reads only their balances. `wrangler secret put ALCHEMY_KEY`. */
  ALCHEMY_KEY?: string;
  /** Where that index is, if not at Alchemy: for a test. */
  ALCHEMY_URL?: string;
}

/** A language as its code: "ru", "pt-BR". */
const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
/** A time zone by its name: "Europe/Belgrade", "Etc/GMT+3". */
const ZONE = /^[A-Za-z][A-Za-z0-9_+/-]{1,63}$/;

/** A split with a 200-line receipt is about 30 KB; an import of 40 of them stays well below this. */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

const STATUS: Readonly<Record<ErrorCode, number>> = {
  bad_request: 400, not_found: 404, conflict: 409, in_use: 409, invite_expired: 410, taken: 409, too_often: 429, cant_write: 403,
  unknown_method: 404,
};

/** The answer, or null when the path belongs to someone else. */
export async function handleMiniApp(req: Request, env: MiniAppEnv, ctx: ExecutionContext): Promise<Response | null> {
  const path = new URL(req.url).pathname;
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token || req.method !== "POST") return null;
  if (path === "/tg/webhook") return handleWebhook(req, env, ctx, token);
  const method = /^\/v2\/([a-z_]{1,40})$/.exec(path)?.[1];
  return method ? handleCall(req, env, ctx, token, method) : null;
}

async function handleCall(
  req: Request, env: MiniAppEnv, ctx: ExecutionContext, token: string, method: string,
): Promise<Response> {
  const raw = initDataOf(req);
  const caller = raw ? await verifyInitData(raw, token, Math.floor(Date.now() / 1000)) : null;
  // The app reopens itself on this: that brings fresh init data.
  if (!caller) return json({ error: "unauthorized" }, 401);
  const body = await (method === "file_send" ? readFile(req) : readJson(req));
  if (body === undefined) return json({ error: "bad_request", detail: "body" }, 400);
  // The app says which language it is in, and the bot writes to its user in that one: they may have picked another than their Telegram's.
  const spoken = LANGUAGE.exec(req.headers.get("x-language") ?? "")?.[0];
  // And where their phone is: what the server draws for them has days on it.
  const zone = ZONE.exec(req.headers.get("x-zone") ?? "")?.[0];
  const user = { ...caller.user, ...(spoken && { language_code: spoken }), ...(zone && { zone }) };

  try {
    if (method === "photo_get") {
      // The server says which of Telegram's files it is, and that it is this user's; Telegram has the picture.
      const { file, count } = (await call(platformOf(env), user, "photo_file", body)) as { file: string; count: number };
      const picture = await botPicture(token, file, MAX_PHOTO_SIZE, env.TELEGRAM_API_URL || undefined);
      return new Response(picture.body, { headers: { "content-type": picture.type, "x-photos": String(count), "cache-control": "no-store" } });
    }
    const platform = platformOf(env, new URL(req.url).origin);
    const result = await call(platform, user, method, body, bot(env, token));
    // Changes may have left messages for others. The cron would send them
    // within a minute; this makes it a second. It is the same run, so it has what room the request left.
    if (method !== "sync") ctx.waitUntil(send(env, token, platform));
    return json({ result });
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.code, detail: error.detail }, STATUS[error.code]);
    // Telegram no longer has the picture, or it is not one to read: to the app it is the same as a button too old.
    if (method === "photo_get" && error instanceof BotError) return json({ error: "not_found", detail: "photo" }, 404);
    logEvent(env, "error", { route: `/v2/${method}`, error: message(error) });
    return json({ error: "internal" }, 500);
  }
}

async function handleWebhook(req: Request, env: MiniAppEnv, ctx: ExecutionContext, token: string): Promise<Response> {
  const secret = env.TELEGRAM_WEBHOOK_SECRET;
  const given = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || !(await sameSecret(given, secret))) return json({ error: "unauthorized" }, 401);
  const update = await readJson(req);
  if (typeof update !== "object" || update === null) return json({ error: "bad_request" }, 400);
  try {
    const platform = platformOf(env, new URL(req.url).origin);
    await handleUpdate(platform, bot(env, token), update as Update);
    ctx.waitUntil(send(env, token, platform));
  } catch (error) {
    // Telegram repeats an update until it gets a 200: a bug here must not
    // hold up everything after it.
    logEvent(env, "error", { route: "/tg/webhook", error: message(error) });
  }
  return json({ ok: true });
}

/** Messages and reminders that are due. For the cron and after requests, where `platform` is the request's own. */
export async function send(env: MiniAppEnv, token = env.TELEGRAM_BOT_TOKEN, platform = platformOf(env)): Promise<void> {
  if (!token) return;
  try {
    await deliver(platform, bot(env, token));
  } catch (error) {
    logEvent(env, "error", { route: "bot", error: message(error) });
  }
}

function bot(env: MiniAppEnv, token: string): Bot {
  const ask = botCaller(token, env.TELEGRAM_API_URL || undefined);
  return {
    // What Telegram calls a bad request is a mistake of ours. Whoever asked goes on without the answer; what it was is for us to read.
    call: (method, params) => ask(method, params).catch((error: unknown) => {
      if (error instanceof BotError && error.code === 400) logEvent(env, "warn", { route: "bot", error: error.message });
      throw error;
    }),
    owners: (env.TELEGRAM_OWNER_IDS ?? "").split(",").map(Number).filter((id) => id > 0),
  };
}

/**
 * Cloudflare's free plan lets one run of a Worker ask D1 fifty times (a batch
 * is one), and fails the run on the next. A few are kept back, so the bot's
 * work after a request stops in time and goes on with the next run.
 */
export const DB_CALLS_PER_RUN = 44;

/**
 * One for each run of the Worker: it counts what the run has asked the
 * database. `site`: where the request came to, for links to web pages and
 * for what the bot has from there; the messages of the cron need none.
 */
export function platformOf(env: MiniAppEnv, site = ""): Platform {
  let asked = 0;
  const think = env.AI && thinker(env.AI);
  const transfers = env.ALCHEMY_KEY ? indexOf(env.ALCHEMY_KEY, { at: env.ALCHEMY_URL || undefined }) : null;
  return {
    db: d1(env.DB, () => { asked += 1; }), now: () => Date.now(), random: (bytes) => crypto.getRandomValues(bytes),
    bot: env.TELEGRAM_BOT_USERNAME ?? "", app: env.TELEGRAM_APP_NAME || undefined, site,
    room: () => DB_CALLS_PER_RUN - asked,
    health: async () => ["<b>Receipt readers</b>", ...await readersHealth(env.DB, Math.floor(Date.now() / 1000))],
    // The server takes a model that fails for one that has nothing to say; why it failed is for us to read.
    ...(think && {
      think: (system: string, question: string) => think(system, question).catch((error: unknown) => {
        logEvent(env, "warn", { route: "think", error: message(error) });
        throw error;
      }),
    }),
    // To the user it is a network that told nothing this time; the address isn't in what is logged.
    ...(transfers && {
      transfers: (network, questions) => transfers(network, questions).catch((error: unknown) => {
        logEvent(env, "warn", { route: "transfers", network, error: message(error) });
        throw error;
      }),
    }),
  };
}

/** `asking` is called before each question to the database. */
export function d1(database: D1Database, asking: () => void = () => {}): Db {
  const prepare = (sql: string, params?: Parameters<typeof positional>[1]) => {
    asking();
    const query = positional(sql, params);
    return database.prepare(query.sql).bind(...query.values);
  };
  return {
    all: async (sql, params) => (await prepare(sql, params).all()).results as never,
    get: async (sql, params) => (await prepare(sql, params).first()) as never,
    run: async (sql, params) => (await prepare(sql, params).run()).meta.changes,
    batch: async (statements) => {
      // One question, however many statements.
      asking();
      const prepared = statements.map(({ sql, params }) => { const query = positional(sql, params); return database.prepare(query.sql).bind(...query.values); });
      return (await database.batch(prepared)).map((result) => result.meta.changes);
    },
  };
}

/** The parsed body, or undefined when it is too large or not JSON. */
async function readJson(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return undefined;
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return undefined;
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * A file for the user's chat: the body is the file itself, its name and
 * kind are in the address. The bytes are handed on as they came: megabytes
 * of somebody's expenses are not ours to read, and wrapping them into JSON
 * and back would cost the time this Worker has for a request.
 * Undefined when it is too large.
 */
async function readFile(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE_SIZE) return undefined;
  const { searchParams } = new URL(req.url);
  const file = new Uint8Array(await req.arrayBuffer());
  if (file.byteLength > MAX_FILE_SIZE) return undefined;
  return { name: searchParams.get("name"), kind: searchParams.get("kind"), file };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
