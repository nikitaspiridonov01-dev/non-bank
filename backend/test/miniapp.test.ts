import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { NETWORKS } from "../../packages/core/src/chains/index.ts";
import { catStickers } from "../../packages/core/src/stickers/index.ts";
import worker, { type Env } from "../src/index.ts";
import { DB_CALLS_PER_RUN } from "../src/miniapp.ts";
import { costOf, spent } from "../src/transfers.ts";
import { PROVIDERS } from "../src/router.ts";
import { verifyInitData } from "../src/telegram.ts";
import { TICKS } from "../src/websplit.ts";
import { WEB_WORDS } from "../src/webwords.ts";
import { testDatabase } from "./d1.ts";

const TOKEN = "123456:test-token";
const WEBHOOK = "webhook-secret-of-at-least-32-characters";
const NOW = Math.floor(Date.UTC(2026, 11, 22, 12) / 1000);

/** Init data signed the way Telegram's docs describe, on Node's crypto rather than the code under test. */
function sign(fields: Record<string, string>, token = TOKEN): string {
  const text = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  return new URLSearchParams({ ...fields, hash: createHmac("sha256", secret).update(text).digest("hex") }).toString();
}

function initData(id: number, first_name: string, more: Record<string, string> = {}, token = TOKEN): string {
  return sign({
    user: JSON.stringify({ id, first_name, allows_write_to_pm: true }),
    auth_date: String(NOW - 10), query_id: "AAE", signature: "third-party", ...more,
  }, token);
}

/** The Worker with a database and a record of what it asked Telegram to do. */
function setup(overrides: Partial<Env> = {}) {
  const { d1, raw, asked } = testDatabase();
  const env = {
    DB: d1, ENV: "test", LOG_LEVEL: "silent", PER_DEVICE_DAILY_LIMIT: "2", APP_ATTEST_REQUIRED: "1",
    TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_BOT_USERNAME: "test_bot", TELEGRAM_WEBHOOK_SECRET: WEBHOOK,
    TELEGRAM_OWNER_IDS: "1, 7", ...overrides,
  } as unknown as Env;
  const background: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => background.push(p) } as unknown as ExecutionContext;
  return {
    env, raw, asked,
    settle: async () => { while (background.length > 0) await background.shift(); },
    fetch: (req: Request) => worker.fetch(req, env, ctx),
    call: async (user: string | null, method: string, body: unknown = {}, headers: Record<string, string> = {}) => {
      const res = await worker.fetch(new Request(`https://non-bank.app/v2/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(user === null ? {} : { authorization: `tma ${user}` }), ...headers },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }), env, ctx);
      return { status: res.status, body: await res.json() as Record<string, any>, headers: res.headers };
    },
    webhook: (update: unknown, secret = WEBHOOK) => worker.fetch(new Request("https://non-bank.app/tg/webhook", {
      method: "POST", headers: { "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(update),
    }), env, ctx),
    cron: (cron = "* * * * *") => worker.scheduled({ cron } as ScheduledEvent, env, ctx),
  };
}

let telegram: { method: string; params: Record<string, any> }[];
let answer: (method: string) => Response | Promise<Response>;
/** Files Telegram keeps for the bot, by their path. */
let kept: Map<string, Uint8Array>;

/** What a call to the Bot API says, sent as JSON or, with a file in it, as a form. */
async function paramsOf(body: unknown): Promise<Record<string, any>> {
  if (typeof body === "string") return JSON.parse(body);
  const params: Record<string, any> = {};
  for (const [key, value] of body as unknown as Iterable<[string, string | File]>) {
    params[key] = typeof value === "string" ? value : { name: value.name, type: value.type, text: await value.text() };
  }
  return params;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
  telegram = [];
  kept = new Map();
  answer = () => Response.json({ ok: true, result: { message_id: 1 } });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    // A file is fetched from an address of its own, with the token in it as well.
    const [, owner, path] = /^https:\/\/api\.telegram\.org\/file\/bot([^/]+)\/(.+)$/.exec(url) ?? [];
    if (path !== undefined) {
      const file = owner === TOKEN ? kept.get(path) : undefined;
      return file ? new Response(file, { headers: { "content-type": "application/octet-stream" } }) : new Response("Not Found", { status: 404 });
    }
    const [, token, method] = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url) ?? [];
    if (token !== TOKEN || !method) throw new Error(`unexpected request to ${url}`);
    // A form names its own content type, with the line that divides its parts.
    if (typeof init.body !== "string" && init.headers) throw new Error("a form was sent with headers of its own");
    telegram.push({ method, params: await paramsOf(init.body) });
    return answer(method);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("verifyInitData", () => {
  const user = { id: 42, first_name: "Ана & Co", username: "ana" };
  const good = { user: JSON.stringify(user), auth_date: String(NOW - 10), start_param: "i_abc" };

  it("returns the user and the start parameter of data Telegram signed", async () => {
    expect(await verifyInitData(sign(good), TOKEN, NOW)).toEqual({ user, startParam: "i_abc" });
  });

  it("covers fields it doesn't know about", async () => {
    const signed = sign({ ...good, chat_instance: "-1", signature: "abc" });
    expect(await verifyInitData(signed, TOKEN, NOW)).not.toBeNull();
    expect(await verifyInitData(signed.replace("chat_instance=-1", "chat_instance=-2"), TOKEN, NOW)).toBeNull();
    expect(await verifyInitData(`${signed}&extra=1`, TOKEN, NOW)).toBeNull();
  });

  it("refuses another bot's data, a changed user and a missing or broken hash", async () => {
    expect(await verifyInitData(sign(good, "999:other"), TOKEN, NOW)).toBeNull();
    const forged = new URLSearchParams(sign(good));
    forged.set("user", JSON.stringify({ ...user, id: 43 }));
    expect(await verifyInitData(forged.toString(), TOKEN, NOW)).toBeNull();
    const unsigned = new URLSearchParams(sign(good));
    unsigned.delete("hash");
    for (const raw of ["", "hash=", `hash=${"0".repeat(64)}`, unsigned.toString(), `${unsigned}&hash=${"g".repeat(64)}`]) {
      expect(await verifyInitData(raw, TOKEN, NOW)).toBeNull();
    }
  });

  it("refuses data older than a day or from the future", async () => {
    const at = (offset: number) => verifyInitData(sign({ ...good, auth_date: String(NOW + offset) }), TOKEN, NOW);
    expect(await at(-86_400)).not.toBeNull();
    expect(await at(-86_401)).toBeNull();
    expect(await at(60)).not.toBeNull();
    expect(await at(61)).toBeNull();
    expect(await verifyInitData(sign({ user: good.user }), TOKEN, NOW)).toBeNull();
    expect(await verifyInitData(sign({ ...good, auth_date: "soon" }), TOKEN, NOW)).toBeNull();
  });

  it("refuses data without a usable user", async () => {
    for (const bad of ["", "null", "{}", '{"id":0,"first_name":"A"}', '{"id":"42","first_name":"A"}', '{"id":42}', "not json"]) {
      expect(await verifyInitData(sign({ ...good, user: bad }), TOKEN, NOW)).toBeNull();
    }
  });
});

describe("POST /v2/<method>", () => {
  const ana = initData(1001, "Ana");
  const boris = initData(1002, "Boris");

  it("goes from a new split to a friend who joins it, with messages both ways", async () => {
    const app = setup();
    const friend = (await app.call(ana, "person_save", { name: "Boris" })).body.result.id as string;
    const split = {
      kind: "expense", mode: "amounts", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR",
      total: 3000, date: NOW - 60, members: [{ id: "u1001", paid: 3000, owed: 1000 }, { id: friend, paid: 0, owed: 2000 }],
    };
    expect(await app.call(ana, "split_save", { id: "split0000001", base: 0, split })).toMatchObject({ status: 200, body: { result: { version: 1 } } });
    const { token } = (await app.call(ana, "invite_create", { split: "split0000001" })).body.result as { token: string };
    await app.settle();
    expect(telegram).toEqual([]); // nobody to write to yet

    const preview = await app.call(boris, "invite_open", { token });
    expect(preview.body.result.people).toEqual([expect.objectContaining({ id: friend, name: "Boris" })]);
    expect((await app.call(boris, "invite_accept", { token, person: friend })).status).toBe(200);
    await app.settle();
    expect(telegram).toHaveLength(1);
    expect(telegram[0]).toMatchObject({ method: "sendMessage", params: { chat_id: 1001, parse_mode: "HTML" } });
    expect(telegram[0]!.params.text).toContain("<b>Boris</b> joined");
    expect(telegram[0]!.params.reply_markup.inline_keyboard[0][0].url).toBe("https://t.me/test_bot?startapp=home");

    const synced = (await app.call(boris, "sync")).body.result;
    expect(synced.splits).toHaveLength(1);
    expect(synced.splits[0]).toMatchObject({ id: "split0000001", total: 3000 });
  });

  it("needs valid init data", async () => {
    const app = setup();
    for (const user of [null, "", "user=1", initData(1001, "Ana", {}, "999:other"), initData(1001, "Ana", { auth_date: String(NOW - 90_000) })]) {
      expect(await app.call(user, "sync")).toMatchObject({ status: 401, body: { error: "unauthorized" } });
    }
    expect((await app.call(null, "sync", {}, { authorization: `Bearer ${ana}` })).status).toBe(401);
    expect(app.raw.prepare("SELECT count(*) AS n FROM users").get()).toEqual({ n: 0 });
  });

  it("answers mistakes with their code and a matching status", async () => {
    const app = setup();
    expect(await app.call(ana, "split_get", { id: "missing00001" })).toMatchObject({ status: 404, body: { error: "not_found" } });
    expect(await app.call(ana, "person_save", { name: "" })).toMatchObject({ status: 400, body: { error: "bad_request", detail: "name" } });
    expect(await app.call(ana, "nothing")).toMatchObject({ status: 404, body: { error: "unknown_method" } });
    expect(await app.call(ana, "invite_open", { token: "x".repeat(22) })).toMatchObject({ status: 410, body: { error: "invite_expired" } });
    expect(await app.call(ana, "sync", "{not json")).toMatchObject({ status: 400, body: { error: "bad_request", detail: "body" } });
    expect(await app.call(ana, "sync", JSON.stringify({ x: "a".repeat(2 * 1024 * 1024) }))).toMatchObject({ status: 400, body: { detail: "body" } });
    expect(await app.call(ana, "sync", "")).toMatchObject({ status: 200 });
  });

  it("hides what went wrong inside", async () => {
    const app = setup();
    app.raw.exec("DROP TABLE splits");
    expect(await app.call(ana, "sync")).toMatchObject({ status: 500, body: { error: "internal" } });
  });

  it("can be called from another site and is never cached", async () => {
    const app = setup();
    const { headers } = await app.call(ana, "sync");
    expect(headers.get("access-control-allow-origin")).toBe("*");
    expect(headers.get("cache-control")).toBe("no-store");
    const preflight = await app.fetch(new Request("https://non-bank.app/v2/sync", { method: "OPTIONS" }));
    expect(preflight.headers.get("access-control-allow-headers")).toContain("authorization");
    // What the app says about its language is a header of its own, and has to be let through as well.
    expect(preflight.headers.get("access-control-allow-headers")).toContain("x-language");
  });

  it("takes the language the app says it is in, and the bot writes to its user in that one", async () => {
    const app = setup();
    const lang = (id: number) => (app.raw.prepare("SELECT lang FROM users WHERE id = ?").get(id) as { lang: string } | undefined)?.lang;
    // Telegram in German, the app in Russian: what was picked in the app is what counts.
    const anaInGerman = sign({
      user: JSON.stringify({ id: 1001, first_name: "Ana", allows_write_to_pm: true, language_code: "de" }),
      auth_date: String(NOW - 10), query_id: "AAE", signature: "third-party",
    });
    await app.call(anaInGerman, "sync");
    expect(lang(1001)).toBe("de");
    await app.call(anaInGerman, "sync", {}, { "x-language": "ru" });
    expect(lang(1001)).toBe("ru");
    // Anything that is no language is not taken for one: Telegram's stands.
    for (const odd of ["", "russian", "ru_RU", "<b>", "r", "ru-RU-x-very-long-tag"]) {
      await app.call(anaInGerman, "sync", {}, { "x-language": odd });
      expect(lang(1001), odd).toBe("de");
    }
    await app.call(anaInGerman, "sync", {}, { "x-language": "ru" });

    const friend = (await app.call(anaInGerman, "person_save", { name: "Boris" }, { "x-language": "ru" })).body.result.id as string;
    const split = {
      kind: "expense", mode: "amounts", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR",
      total: 3000, date: NOW - 60, members: [{ id: "u1001", paid: 3000, owed: 1000 }, { id: friend, paid: 0, owed: 2000 }],
    };
    await app.call(anaInGerman, "split_save", { id: "split0000001", base: 0, split }, { "x-language": "ru" });
    const { token } = (await app.call(anaInGerman, "invite_create", { split: "split0000001" }, { "x-language": "ru" })).body.result as { token: string };
    expect((await app.call(boris, "invite_accept", { token, person: friend })).status).toBe(200);
    await app.settle();
    expect(telegram).toHaveLength(1);
    expect(telegram[0]).toMatchObject({ method: "sendMessage", params: { chat_id: 1001 } });
    expect(telegram[0]!.params.text).toBe("👋 <b>Boris</b> теперь в Non Bank. Общие сплиты теперь видны вам обоим.");
    expect(telegram[0]!.params.reply_markup.inline_keyboard.flat().map((button: { text: string }) => button.text)).toEqual(["Открыть", "Это не тот человек"]);
    // Boris's app said nothing, so his is the language of his Telegram, which says none: English.
    expect(lang(1002)).toBe("en");
  });

  it("is off without a bot token, and answers only POST", async () => {
    const off = setup({ TELEGRAM_BOT_TOKEN: undefined });
    expect(await off.call(ana, "sync")).toMatchObject({ status: 404, body: { error: "not_found" } });
    expect((await off.webhook({})).status).toBe(404);
    await off.cron();
    await off.settle();
    expect(telegram).toEqual([]);
    expect((await setup().fetch(new Request("https://non-bank.app/v2/sync"))).status).toBe(404);
  });
});

describe("an invitation to the app", () => {
  it("goes by the link the app has of its own at the bot, once it was given one", async () => {
    for (const [env, url] of [[{}, "https://t.me/test_bot?startapp=home"], [{ TELEGRAM_APP_NAME: "app" }, "https://t.me/test_bot/app"]] as const) {
      expect((await setup(env as Partial<Env>).call(initData(5, "Anna"), "app_share")).body.result).toMatchObject({ url });
    }
  });
});

describe("POST /v2/file_send", () => {
  const ana = initData(1001, "Ana");
  const FILE = '{"expenses":[{"title":"Стоматолог 4711 ☕"}]}\n';
  const send = (app: ReturnType<typeof setup>, user: string, body: string | Uint8Array = FILE, query = "name=non-bank-2026-12-22.json&kind=export", headers: Record<string, string> = {}) =>
    app.fetch(new Request(`https://non-bank.app/v2/file_send?${query}`, {
      method: "POST", headers: { "content-type": "application/json", authorization: `tma ${user}`, ...headers }, body,
    })).then(async (res) => ({ status: res.status, body: await res.json() as Record<string, any> }));

  it("passes the file on to the user's own chat, as it came", async () => {
    const app = setup();
    expect(await send(app, ana)).toEqual({ status: 200, body: { result: {} } });
    expect(telegram).toEqual([{
      method: "sendDocument",
      params: {
        chat_id: "1001", caption: "📦 Your Non Bank data, as you asked.",
        document: { name: "non-bank-2026-12-22.json", type: "application/json", text: FILE },
      },
    }]);
    // The database has the user and a counter, and not a word of the file.
    const tables = (app.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(({ name }) => name);
    for (const table of tables) expect(JSON.stringify(app.raw.prepare(`SELECT * FROM "${table}"`).all())).not.toContain("4711");
    expect(app.raw.prepare("SELECT event, n FROM stats WHERE event = 'exports'").all()).toEqual([{ event: "exports", n: 1 }]);
  });

  it("takes a table and the monthly copy, and bytes that aren't text at all", async () => {
    const app = setup();
    expect((await send(app, ana, "\uFEFFdate,title\r\n", "name=non-bank-2026-12-22.csv&kind=copy")).status).toBe(200);
    expect(telegram[0]!.params).toMatchObject({ document: { name: "non-bank-2026-12-22.csv", type: "text/csv" } });
    expect(telegram[0]!.params.caption).toContain("every month");
    vi.setSystemTime((NOW + 20) * 1000);
    expect((await send(app, initData(1001, "Ana", { auth_date: String(NOW + 10) }), new Uint8Array([0xff, 0xfe, 0x00, 0x80]))).status).toBe(200);
    expect(telegram).toHaveLength(2);
  });

  it("refuses a file without a proper name or kind, an empty one and one too large", async () => {
    const app = setup();
    expect(await send(app, ana, FILE, "kind=export")).toMatchObject({ status: 400, body: { error: "bad_request", detail: "name" } });
    expect(await send(app, ana, FILE, "name=..%2Fcopy.json&kind=export")).toMatchObject({ status: 400, body: { detail: "name" } });
    expect(await send(app, ana, FILE, "name=copy.json&kind=all")).toMatchObject({ status: 400, body: { detail: "kind" } });
    expect(await send(app, ana, "")).toMatchObject({ status: 400, body: { detail: "file" } });
    expect(await send(app, ana, new Uint8Array(20_000_001))).toMatchObject({ status: 400, body: { detail: "body" } });
    // Not read at all when it says how large it is.
    expect(await send(app, ana, FILE, undefined, { "content-length": "20000001" })).toMatchObject({ status: 400, body: { detail: "body" } });
    expect(telegram).toEqual([]);
    expect((await send(app, "user=1")).status).toBe(401);
  });

  it("says so when the bot may not write to the user, or Telegram refuses", async () => {
    const app = setup();
    const quiet = sign({ user: JSON.stringify({ id: 1002, first_name: "Boris" }), auth_date: String(NOW - 10) });
    expect(await send(app, quiet)).toEqual({ status: 403, body: { error: "cant_write", detail: "" } });
    expect(telegram).toEqual([]);

    answer = () => Response.json({ ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" }, { status: 403 });
    expect(await send(app, ana)).toEqual({ status: 403, body: { error: "cant_write", detail: "" } });
    answer = () => Response.json({ ok: true, result: { message_id: 1 } });
    expect(await send(app, ana)).toMatchObject({ status: 429, body: { error: "too_often" } });
  });

  it("never puts the file into the log, even when Telegram fails", async () => {
    const lines: string[] = [];
    const errors = vi.spyOn(console, "error").mockImplementation((line: string) => void lines.push(line));
    const infos = vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
    const app = setup({ LOG_LEVEL: "info" });
    answer = () => new Response("<html>", { status: 502 });
    expect(await send(app, ana)).toEqual({ status: 500, body: { error: "internal" } });
    vi.setSystemTime((NOW + 20) * 1000);
    answer = () => { throw new TypeError("fetch failed"); };
    expect((await send(app, initData(1001, "Ana", { auth_date: String(NOW + 10) }))).status).toBe(500);
    await app.settle();
    errors.mockRestore();
    infos.mockRestore();
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.join("\n")).not.toContain("4711");
    expect(lines.join("\n")).not.toContain(TOKEN);
  });
});

describe("POST /v2/sticker_set and /stickers", () => {
  const ana = initData(1001, "Ana");
  const own = catStickers("u1001");
  /** The bytes of a picture as the record of what Telegram was asked has them: read as a text. */
  const read = (png: Uint8Array) => new TextDecoder().decode(png);

  it("uploads the user's own stickers to Telegram as one call with every file in it", async () => {
    const app = setup();
    answer = () => Response.json({ ok: true, result: true });
    const { status, body } = await app.call(ana, "sticker_set");
    const { name } = body.result as { name: string };
    expect({ status, body }).toEqual({ status: 200, body: { result: { name, url: `https://t.me/addstickers/${name}`, made: true } } });
    expect(name).toMatch(/^cat_[a-z0-9]{12}_by_test_bot$/);

    expect(telegram.map(({ method }) => method)).toEqual(["createNewStickerSet"]);
    const { stickers, ...params } = telegram[0]!.params;
    // The list is JSON in a form, and names each file by the part it comes in.
    expect(JSON.parse(stickers)).toEqual(own.map(({ emoji }, at) => ({ sticker: `attach://s${at}`, format: "static", emoji_list: emoji })));
    expect(params).toEqual({
      user_id: "1001", name, title: "My cat · @test_bot",
      ...Object.fromEntries(own.map(({ name: file, png }, at) => [`s${at}`, { name: `${file}.png`, type: "image/png", text: read(png) }])),
    });
    expect(own).toHaveLength(14);
    expect(app.raw.prepare("SELECT stickers FROM users WHERE id = 1001").all()).toEqual([{ stickers: name }]);
    expect(app.raw.prepare("SELECT event, n FROM stats WHERE event = 'stickers'").all()).toEqual([{ event: "stickers", n: 1 }]);

    // Asked again: Telegram is only asked whether the set is still there.
    telegram = [];
    answer = () => Response.json({ ok: true, result: { name, stickers: [{ file_id: "first" }] } });
    expect((await app.call(ana, "sticker_set")).body).toEqual({ result: { name, url: `https://t.me/addstickers/${name}`, made: false } });
    expect(telegram).toEqual([{ method: "getStickerSet", params: { name } }]);
  });

  it("says so when Telegram wants the user to let the bot write first, and is not for a stranger", async () => {
    const app = setup();
    answer = () => Response.json({ ok: false, error_code: 400, description: "Bad Request: PEER_ID_INVALID" }, { status: 400 });
    expect(await app.call(ana, "sticker_set")).toMatchObject({ status: 403, body: { error: "cant_write", detail: "" } });
    expect((await app.call(null, "sticker_set")).status).toBe(401);
    expect(app.raw.prepare("SELECT stickers FROM users WHERE id = 1001").all()).toEqual([{ stickers: null }]);
    // They let it, and the very next try goes through.
    answer = () => Response.json({ ok: true, result: true });
    expect(await app.call(ana, "sticker_set")).toMatchObject({ status: 200, body: { result: { made: true } } });

    // Telegram is down: the app hears of a failure, and a second try waits its turn.
    const app2 = setup();
    answer = () => new Response("<html>", { status: 502 });
    expect(await app2.call(ana, "sticker_set")).toMatchObject({ status: 500, body: { error: "internal" } });
    expect(await app2.call(ana, "sticker_set")).toMatchObject({ status: 429, body: { error: "too_often", detail: "stickers" } });
  });

  it("answers /stickers in the chat with one of them and the button that adds the set", async () => {
    const app = setup();
    answer = (method) => Response.json({ ok: true, result: method === "getStickerSet" ? { stickers: [{ file_id: "first" }, { file_id: "second" }] } : true });
    const res = await app.webhook({ message: { message_id: 7, from: { id: 1001, first_name: "Ana", language_code: "ru" }, chat: { id: 1001, type: "private" }, text: "/stickers" } });
    expect(res.status).toBe(200);
    expect(telegram.map(({ method }) => method)).toEqual(["createNewStickerSet", "getStickerSet", "sendSticker"]);
    const { name } = app.raw.prepare("SELECT stickers AS name FROM users WHERE id = 1001").get() as { name: string };
    expect(telegram[0]!.params).toMatchObject({ user_id: "1001", name, title: "Мой котик · @test_bot", s13: { name: "ok.png", type: "image/png" } });
    expect(telegram[2]!.params).toEqual({
      chat_id: 1001, sticker: "first", reply_markup: { inline_keyboard: [[{ text: "Добавить стикеры", url: `https://t.me/addstickers/${name}` }]] },
    });
  });
});

describe("POST /v2/photo_get", () => {
  const ana = initData(1001, "Ana");
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0, 255, 254]);
  const photo = [{ file_id: "small", file_size: 900, width: 90, height: 160 }, { file_id: "large", file_size: 150_000, width: 720, height: 1280 }];
  const sent = (id = 1001, more: Record<string, unknown> = { photo }) =>
    ({ message: { message_id: 42, from: { id, first_name: "Ana" }, chat: { id, type: "private" }, ...more } });
  /** The picture, asked for the way the app does. */
  const get = async (app: ReturnType<typeof setup>, user: string | null, body: unknown) => {
    const res = await app.fetch(new Request("https://non-bank.app/v2/photo_get", {
      method: "POST", headers: { "content-type": "application/json", ...(user === null ? {} : { authorization: `tma ${user}` }) }, body: JSON.stringify(body),
    }));
    const type = res.headers.get("content-type");
    return { status: res.status, type, photos: res.headers.get("x-photos"), cache: res.headers.get("cache-control"), bytes: type === "application/json" ? await res.json() : [...new Uint8Array(await res.arrayBuffer())] };
  };
  /** The bot is sent a photo and answers with its button: the id in it. */
  const button = async (app: ReturnType<typeof setup>, update = sent()) => {
    await app.webhook(update);
    const said = telegram.filter(({ method }) => method === "sendMessage").pop()!;
    return new URL(said.params.reply_markup.inline_keyboard[0][0].url).searchParams.get("startapp")!.slice(2);
  };
  beforeEach(() => {
    kept.set("photos/file_7.jpg", JPEG);
    answer = (method) => Response.json({ ok: true, result: method === "getFile" ? { file_id: "large", file_size: JPEG.length, file_path: "photos/file_7.jpg" } : { message_id: 1 } });
  });

  it("answers a photo in the bot's chat with a button, and gives the picture to the app of whoever sent it", async () => {
    const app = setup();
    const id = await button(app);
    expect(telegram).toEqual([{ method: "sendMessage", params: {
      chat_id: 1001, text: "🧾 A receipt? I’ll read what is on it, and you say who had what.",
      reply_parameters: { message_id: 42, allow_sending_without_reply: true },
      reply_markup: { inline_keyboard: [[{ text: "Split it", url: `https://t.me/test_bot?startapp=f_${id}` }]] },
    } }]);
    telegram = [];
    expect(await get(app, ana, { id })).toEqual({ status: 200, type: "image/jpeg", photos: "1", cache: "no-store", bytes: [...JPEG] });
    // Asked of Telegram: where the largest size of it is. The picture itself is kept nowhere here.
    expect(telegram).toEqual([{ method: "getFile", params: { file_id: "large" } }]);
    const tables = (app.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(({ name }) => name);
    expect(tables).toContain("photos");
    expect(app.raw.prepare("SELECT user_id, files FROM photos").all()).toEqual([{ user_id: 1001, files: '["large"]' }]);
  });

  it("is for nobody else, and for nobody without Telegram's signature", async () => {
    const app = setup();
    const id = await button(app);
    telegram = [];
    expect(await get(app, initData(1002, "Boris"), { id })).toMatchObject({ status: 404, bytes: { error: "not_found", detail: "photo" } });
    expect(await get(app, null, { id })).toMatchObject({ status: 401, bytes: { error: "unauthorized" } });
    expect(await get(app, ana, { id: "nosuchphoto00000" })).toMatchObject({ status: 404 });
    expect(await get(app, ana, {})).toMatchObject({ status: 400, bytes: { error: "bad_request", detail: "id" } });
    // Telegram was not asked for anything on their behalf.
    expect(telegram).toEqual([]);
  });

  it("tells a png from a jpeg by its name, and counts the photos sent together", async () => {
    const app = setup();
    kept.set("documents/scan.PNG", new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    answer = (method) => Response.json({ ok: true, result: method === "getFile" ? { file_path: "documents/scan.PNG", file_size: 4 } : { message_id: 1 } });
    const id = await button(app, sent(1001, { photo, media_group_id: "g1" }));
    await app.webhook(sent(1001, { photo: [{ file_id: "second", file_size: 5 }], media_group_id: "g1" }));
    expect(telegram.filter(({ method }) => method === "sendMessage")).toHaveLength(1);
    expect(await get(app, ana, { id, n: 1 })).toMatchObject({ status: 200, type: "image/png", photos: "2", bytes: [0x89, 0x50, 0x4e, 0x47] });
    expect(telegram.pop()).toEqual({ method: "getFile", params: { file_id: "second" } });
  });

  it("says the photo is not there when Telegram no longer has it, or it is too large to be a receipt", async () => {
    const app = setup();
    const id = await button(app);
    const result = (value: unknown, status = 200) => { answer = () => Response.json(value, { status }); };
    result({ ok: false, error_code: 400, description: "Bad Request: file is too big" }, 400);
    expect(await get(app, ana, { id })).toMatchObject({ status: 404, type: "application/json", bytes: { error: "not_found", detail: "photo" } });
    result({ ok: true, result: { file_path: "photos/file_7.jpg", file_size: 12_000_001 } });
    expect(await get(app, ana, { id })).toMatchObject({ status: 404, bytes: { error: "not_found", detail: "photo" } });
    result({ ok: true, result: { file_path: "photos/gone.jpg", file_size: 10 } });
    expect(await get(app, ana, { id })).toMatchObject({ status: 404, bytes: { error: "not_found", detail: "photo" } });
    result({ ok: true, result: {} });
    expect(await get(app, ana, { id })).toMatchObject({ status: 404, bytes: { error: "not_found", detail: "photo" } });
  });

  it("never lets the bot's token out, in an answer or in the log", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(String(line)));
    const errors = vi.spyOn(console, "error").mockImplementation((line: string) => void lines.push(String(line)));
    const app = setup({ LOG_LEVEL: "debug" } as Partial<Env>);
    const id = await button(app);
    const ok = await get(app, ana, { id });
    answer = () => { throw new Error(`connect ECONNREFUSED https://api.telegram.org/bot${TOKEN}/getFile`); };
    const failed = await get(app, ana, { id });
    spy.mockRestore();
    errors.mockRestore();
    expect([ok.status, failed.status]).toEqual([200, 404]);
    expect(JSON.stringify([ok, failed, lines])).not.toContain("test-token");
  });
});

describe("the bot", () => {
  const start = { message: { from: { id: 7, first_name: "Vera" }, chat: { id: 7, type: "private" }, text: "/start" } };

  it("answers /start and remembers it may write", async () => {
    const app = setup();
    expect((await app.webhook(start)).status).toBe(200);
    // Both lead to the site Telegram brought the message to: the picture of the first answer, and the button next to the text field.
    expect(telegram.slice(0, 2)).toMatchObject([
      { method: "sendAnimation", params: { chat_id: 7, animation: "https://non-bank.app/app/bot/hello.mp4" } },
      { method: "setChatMenuButton", params: { chat_id: 7, menu_button: { text: "Open", web_app: { url: "https://non-bank.app/app/" } } } },
    ]);
    expect(app.raw.prepare("SELECT id, can_write FROM users").all()).toEqual([{ id: 7, can_write: 1 }]);
  });

  it("gives statistics to the owners only", async () => {
    const app = setup();
    await app.webhook({ message: { ...start.message, text: "/stats" } });
    expect(telegram[0]!.params.text).toContain("Users: 1");
    // And how the Worker itself is doing: who reads receipts, the first asked first.
    expect((telegram[0]!.params.text as string).split("\n").slice(-PROVIDERS.length - 1).slice(0, 3))
      .toEqual(["<b>Receipt readers</b>", "gemini: not asked yet", "gemini_lite: not asked yet"]);
    telegram.length = 0;
    await app.webhook({ message: { from: { id: 8, first_name: "Goran" }, chat: { id: 8, type: "private" }, text: "/stats" } });
    expect(telegram).toEqual([]);
  });

  it("takes a thank-you in Stars: a form for the app, a yes to Telegram's question, the Stars kept and given back", async () => {
    const app = setup();
    answer = (method) => Response.json({ ok: true, result: method === "createInvoiceLink" ? "https://t.me/$abc" : { message_id: 1 } });
    // The app asks for Telegram's payment form: Stars, with no payment provider in between.
    expect((await app.call(initData(7, "Vera"), "tip_link", { stars: 150 })).body).toEqual({ result: { link: "https://t.me/$abc" } });
    expect(telegram.at(-1)).toMatchObject({
      method: "createInvoiceLink", params: { title: "Support Non Bank", currency: "XTR", provider_token: "", payload: "tip", prices: [{ label: "Thank you", amount: 150 }] },
    });
    // Telegram asks once more before it takes them, then says it has.
    const from = { id: 7, first_name: "Vera" };
    const chat = { id: 7, type: "private" };
    const about = { currency: "XTR", total_amount: 150, invoice_payload: "tip" };
    expect((await app.webhook({ pre_checkout_query: { id: "q", from, ...about } })).status).toBe(200);
    expect(telegram.at(-1)).toEqual({ method: "answerPreCheckoutQuery", params: { pre_checkout_query_id: "q", ok: true } });
    await app.webhook({ message: { message_id: 5, from, chat, successful_payment: { ...about, telegram_payment_charge_id: "c-1" } } });
    expect(telegram.at(-1)!.params.text).toContain("150 Stars received");
    expect(app.raw.prepare("SELECT charge, user_id, stars, refunded_at FROM tips").all()).toEqual([{ charge: "c-1", user_id: 7, stars: 150, refunded_at: null }]);
    // Telegram wants a bot that is paid to answer this.
    await app.webhook({ message: { from, chat, text: "/paysupport" } });
    expect(telegram.at(-1)!.params.text).toContain("are a donation, with nothing in return");
  });

  it("ignores updates without the secret", async () => {
    const app = setup();
    expect((await app.webhook(start, "wrong")).status).toBe(401);
    expect((await app.webhook(start, "")).status).toBe(401);
    const unset = setup({ TELEGRAM_WEBHOOK_SECRET: undefined });
    expect((await unset.webhook(start, "")).status).toBe(401);
    expect(telegram).toEqual([]);
  });

  it("answers 200 even when it fails, or Telegram would repeat the update forever", async () => {
    const app = setup();
    answer = () => Response.json({ ok: false, error_code: 400, description: "Bad Request" }, { status: 400 });
    expect((await app.webhook(start)).status).toBe(200);
    app.raw.exec("DROP TABLE users");
    expect((await app.webhook(start)).status).toBe(200);
  });

  it("sends reminders from the cron, later when Telegram asks to wait or can't be reached", async () => {
    const app = setup();
    const user = initData(7, "Vera");
    await app.call(user, "sync");
    await app.call(user, "reminders_save", { reminders: [{ id: "r1", emoji: "🏠", text: "Rent", at: [NOW + 3600] }] });
    await app.settle();
    expect(telegram).toEqual([]);

    const run = async (seconds: number) => {
      vi.setSystemTime((NOW + seconds) * 1000);
      telegram.length = 0;
      await app.cron();
      await app.settle();
      return telegram.map(({ params }) => params.text);
    };
    answer = () => Response.json({ ok: false, error_code: 429, description: "Too Many Requests", parameters: { retry_after: 120 } }, { status: 429 });
    expect(await run(3600)).toHaveLength(1);
    expect(await run(3660)).toEqual([]);
    answer = () => { throw new TypeError("network"); };
    expect(await run(3720)).toHaveLength(1);
    answer = () => Response.json({ ok: true, result: {} });
    expect(await run(3780)).toEqual(["🏠 Rent is due today."]);
    expect(await run(3840)).toEqual([]);
  });

  it("asks the database no more in one run than the free plan allows, and still gets everything done", async () => {
    const app = setup();
    const user = initData(7, "Vera");
    await app.call(user, "sync");
    // Thirty reminders and three plans, all due at the same minute of the next day.
    const due = NOW + 86_400 + 3600;
    await app.call(user, "reminders_save", { reminders: Array.from({ length: 30 }, (_, n) => ({ id: `r${n}`, emoji: "🔔", text: `Thing ${n}`, at: [due] })) });
    const split = { kind: "expense", mode: "amounts", title: "Gym", emoji: "🏋️", category: "sport", note: "", currency: "EUR", total: 3000, members: [{ id: "u7", paid: 3000, owed: 3000 }] };
    for (const id of ["planaaaa1", "planbbbb2", "plancccc3"]) {
      expect((await app.call(user, "plan_save", { id, base: 0, rule: { every: "month", days: [1], time: "10:00" }, split, at: [due, due + 31 * 86_400] })).status).toBe(200);
    }
    await app.settle();
    telegram.length = 0;
    vi.setSystemTime((due + 30) * 1000);

    // A request finds all of it waiting: its own work and the bot's after it are one run.
    const runs: number[] = [];
    const run = async (work: () => Promise<unknown>) => {
      const before = app.asked();
      await work();
      await app.settle();
      runs.push(app.asked() - before);
    };
    // The first request of a day, and one that writes a split: as much as a request asks by itself.
    const today = initData(7, "Vera", { auth_date: String(due) });
    await run(async () => expect((await app.call(today, "split_save", { id: "split0000009", base: 0, split: { ...split, title: "Lunch", date: due } })).status).toBe(200));
    for (let minute = 1; minute <= 4; minute++) {
      vi.setSystemTime((due + 30 + minute * 60) * 1000);
      await run(() => app.cron());
    }
    // Cloudflare's free plan fails a run at its 51st question to D1.
    expect(Math.max(...runs)).toBeLessThanOrEqual(DB_CALLS_PER_RUN);
    expect(DB_CALLS_PER_RUN).toBeLessThan(50);
    // The first run did as much as it had room for, and the last had nothing left to do.
    expect(runs[0]).toBeGreaterThan(DB_CALLS_PER_RUN - 6);
    expect(runs[runs.length - 1]).toBe(3);
    const texts = telegram.map(({ params }) => params.text as string);
    expect(texts.filter((text) => text.includes("Thing")).length).toBe(30);
    expect(new Set(texts.filter((text) => text.includes("Thing"))).size).toBe(30);
    expect(texts.filter((text) => text.includes("Gym")).length).toBe(3);
    expect((app.raw.prepare("SELECT count(*) AS n FROM splits").get() as { n: number }).n).toBe(3 + 1);
  });

  it("runs the daily cleaning only once a day, not with every minute's messages", async () => {
    const app = setup();
    app.raw.exec("INSERT INTO share_items (share_id, payload, payload_size, created_at, expires_at, last_opened_at) VALUES ('old', 'x', 1, 0, 1, 0)");
    const left = () => (app.raw.prepare("SELECT count(*) AS n FROM share_items").get() as { n: number }).n;
    await app.cron();
    await app.settle();
    expect(left()).toBe(1);
    await app.cron("10 4 * * *");
    await app.settle();
    expect(left()).toBe(0);
  });

  it("never puts the token into the log", async () => {
    const lines: string[] = [];
    const log = vi.spyOn(console, "error").mockImplementation((line: string) => void lines.push(line));
    const app = setup({ LOG_LEVEL: "info" });
    answer = () => new Response("<html>", { status: 502 });
    await app.webhook(start);
    answer = () => { throw new TypeError(`fetch failed: https://api.telegram.org/bot${TOKEN}/sendMessage`); };
    await app.webhook(start);
    log.mockRestore();
    expect(lines).toHaveLength(2);
    expect(lines.join("\n")).not.toContain(TOKEN);
  });
});

/** What a page says a link to it should be shown with. */
const shownWith = (html: string) => Object.fromEntries([...html.matchAll(/<meta (?:property|name)="(?:og|twitter):([a-z:]+)" content="([^"]*)">/g)].map(([, name, value]) => [name, value]));
/** The size of a PNG, from its first lines. */
function sizeOf(file: ArrayBuffer): [wide: number, high: number] {
  expect([...new Uint8Array(file, 0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(file);
  return [view.getUint32(16), view.getUint32(20)];
}

describe("the page of a split in a browser", () => {
  const ana = initData(1001, "Ana");
  const TITLE = "<img src=x onerror=alert(1)>";
  const NAME = `<b>Mila</b> & "Co"`;

  /** Ana's split with a friend who has no Telegram, and the address of its page. */
  async function shared(overrides: Partial<Env> = {}) {
    const app = setup(overrides);
    const friend = (await app.call(ana, "person_save", { name: NAME })).body.result.id as string;
    const split = {
      kind: "expense", mode: "amounts", title: TITLE, emoji: "🍕", category: "food", note: "", currency: "EUR",
      total: 3000, date: NOW - 60, members: [{ id: "u1001", paid: 3000, owed: 1000 }, { id: friend, paid: 0, owed: 2000 }],
    };
    await app.call(ana, "split_save", { id: "split0000001", base: 0, split });
    const invite = (await app.call(ana, "invite_create", { split: "split0000001" })).body.result as { token: string; web: string };
    await app.settle();
    telegram = [];
    const page = async (path = "") => {
      const res = await app.fetch(new Request(invite.web + path));
      return { status: res.status, headers: res.headers, html: await res.text() };
    };
    const pay = (me: string, to = "u1001") => app.fetch(new Request(`${invite.web}/paid`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ me, to }),
    }));
    return { app, asked: () => app.asked(), friend, ...invite, page, pay };
  }

  it("shows the split, the visitor's share and the way into Telegram", async () => {
    const { token, web, page } = await shared();
    expect(web).toBe(`https://non-bank.app/s/${token}`);
    const { status, headers, html } = await page();
    expect(status).toBe(200);
    expect(html).toContain("You owe Ana <b>€20</b>");
    expect(html).toContain("Ana shared this split with you");
    expect(html).toContain(`href="https://t.me/test_bot?startapp=i_${token}"`);
    expect(html).toMatch(/<meta property="og:title" content="🍕 [^"]* · €30">/);
    // The address is the key: the page is not kept, not indexed, and tells no other site where the visitor came from.
    expect(headers.get("cache-control")).toBe("no-store");
    expect(headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(headers.get("referrer-policy")).toBe("no-referrer");
    expect(headers.get("access-control-allow-origin")).toBeNull();
    const nonce = /<script nonce="([^"]+)">/.exec(html)![1];
    expect(headers.get("content-security-policy")).toContain(`script-src 'nonce-${nonce}'`);
    expect(headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("speaks the language the visitor's browser reads, and English to any other", async () => {
    const { app, friend, web, token, pay } = await shared();
    const read = async (language?: string, path = "") =>
      (await app.fetch(new Request(web + path, { headers: language === undefined ? {} : { "accept-language": language } }))).text();
    const ru = await read("ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7");
    expect(ru).toContain('<html lang="ru">');
    // A name is never bent: it is who the sentence is about. The amount is written the Russian way.
    expect(ru).toContain("Ana ждёт от вас <b>20\u00a0€</b>");
    expect(ru).toContain("Ana делит это с вами");
    expect(ru).toContain("<h2>Доли</h2>");
    expect(ru).toMatch(/<meta property="og:title" content="🍕 [^"]* · 30\u00a0€">/);
    expect(ru).toContain(`href="https://t.me/test_bot?startapp=i_${token}"`);
    expect(ru).not.toContain("You owe");
    // What the browser wants most comes first, in whatever order it is written; a language the pages don't speak is passed over.
    expect(await read("en;q=0.5, ru;q=0.9")).toContain('<html lang="ru">');
    expect(await read("pl-PL,pl;q=0.9,ru;q=0.4")).toContain('<html lang="ru">');
    // None they speak, a header that is no list of languages, and no header at all: English.
    for (const other of ["pl-PL,pl;q=0.9", "*", "ru;q=0", "<script>", undefined]) {
      const html = await read(other);
      expect(html, String(other)).toContain('<html lang="en">');
      expect(html, String(other)).toContain("You owe Ana <b>€20</b>");
    }
    // What was marked as paid, and a link that leads nowhere, are said in the same language.
    expect((await pay(friend)).status).toBe(303);
    expect(await read("ru", `?me=${friend}`)).toContain("✓ Ana видит вашу оплату: 20\u00a0€");
    const gone = await app.fetch(new Request("https://non-bank.app/s/nothing-here", { headers: { "accept-language": "ru" } }));
    expect(gone.status).toBe(404);
    const said = await gone.text();
    expect(said).toContain('<html lang="ru">');
    expect(said).toContain("Эта ссылка больше не работает");
  });

  it("comes to a chat with a picture of the split, drawn when it is asked for", async () => {
    const { app, web, page, asked, friend } = await shared();
    const shown = shownWith((await page()).html);
    expect(shown).toMatchObject({ image: `${web}/card.png?v=1`, "image:type": "image/png", card: "summary_large_image", description: "Ana split this with you in Non Bank. Open it to see your share." });
    const before = asked();
    const picture = await app.fetch(new Request(shown.image!));
    expect([picture.status, picture.headers.get("content-type")]).toEqual([200, "image/png"]);
    // Nothing else is done for it: it isn't a visit, and it doesn't count among what one address may ask for.
    expect(asked() - before).toBe(1);
    expect(sizeOf(await picture.arrayBuffer())).toEqual([Number(shown["image:width"]), Number(shown["image:height"])]);
    // Another edition of the split has another address: a messenger keeps the picture it was given once.
    const split = {
      kind: "expense", mode: "amounts", title: "Taxi", emoji: "🚕", category: "transport", note: "", currency: "EUR",
      total: 900, date: NOW - 60, members: [{ id: "u1001", paid: 900, owed: 300 }, { id: friend, paid: 0, owed: 600 }],
    };
    expect((await app.call(ana, "split_save", { id: "split0000001", base: 1, split })).status).toBe(200);
    expect(shownWith((await page()).html).image).toBe(`${web}/card.png?v=2`);
    // A link that leads nowhere has no picture, and no page in place of it.
    const gone = await app.fetch(new Request("https://non-bank.app/s/nothing-here/card.png"));
    expect([gone.status, await gone.text()]).toEqual([404, ""]);
    expect((await app.fetch(new Request(`${web}/card.png`, { method: "POST" }))).status).toBe(404);
  });

  it("is in the language of the one who sent the link for a messenger, which says none of its own", async () => {
    const { app, web } = await shared();
    await app.call(ana, "sync", {}, { "x-language": "ru" });
    const read = async (headers: Record<string, string>) => shownWith(await (await app.fetch(new Request(web, { headers }))).text());
    expect((await read({ "user-agent": "TelegramBot (like TwitterBot)" })).description).toBe("Ana делит это с вами в Non Bank. Откройте, чтобы увидеть свою долю.");
    expect((await read({ "accept-language": "de" })).description).toContain("in Non Bank");
  });

  it("says what went wrong with a picture to the log, and nothing to the messenger", async () => {
    const { app, web } = await shared({ LOG_LEVEL: "error" });
    app.raw.exec("UPDATE users SET zone = 'Nowhere'");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const picture = await app.fetch(new Request(`${web}/card.png?v=1`));
    expect([picture.status, await picture.text()]).toEqual([500, ""]);
    expect([...log.mock.calls, ...error.mock.calls].flat().join()).toContain("/s/card.png");
    log.mockRestore();
    error.mockRestore();
  });

  it("has the receipt however the split was shared, and whose each line is only by items", async () => {
    const { app, friend, page } = await shared();
    const lines = [
      { id: "l1", name: "Margherita", amount: 2000, kind: "item", assignees: [friend] },
      { id: "l2", name: "Tiramisu", amount: 900, kind: "item", assignees: ["u1001"] },
      { id: "l3", name: "", amount: 100, kind: "fee", assignees: [] },
    ];
    const split = (mode: string) => ({
      kind: "expense", mode, title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", total: 3000, date: NOW - 60,
      members: [{ id: "u1001", paid: 3000, owed: 931 }, { id: friend, paid: 0, owed: 2069 }], lines,
    });
    const lists = (html: string) => html.split('<ul class="lines">').length - 1;

    // By amounts, with the receipt it was read from: what was bought is there, nobody's in particular.
    expect((await app.call(ana, "split_save", { id: "split0000001", base: 1, split: split("amounts") })).status).toBe(200);
    const plain = (await page(`?me=${friend}`)).html;
    expect(plain).toContain("Receipt · 3 lines");
    expect(plain).toContain("Margherita");
    expect(lists(plain)).toBe(1);
    expect(plain).not.toContain("<small>Ana</small>");

    // By items the visitor sees what they had, with their part of the service charge, and the receipt names who had what.
    expect((await app.call(ana, "split_save", { id: "split0000001", base: 2, split: split("items") })).status).toBe(200);
    const items = (await page(`?me=${friend}`)).html;
    expect(lists(items)).toBe(2);
    expect(items).toContain("<small>Ana</small>");
    expect(items).toContain('<li class="pale"><span>Service</span><b>€0.69</b></li>');
  });

  it("says in the opened receipt when it was bought, by the clock of the shop, and nothing where the receipt doesn't", async () => {
    const { app, friend, web, page } = await shared();
    const split = (bought?: string | null) => ({
      kind: "expense", mode: "amounts", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", total: 3000, date: NOW - 60,
      members: [{ id: "u1001", paid: 3000, owed: 1000 }, { id: friend, paid: 0, owed: 2000 }],
      lines: [{ id: "l1", name: "Margherita", amount: 3000, kind: "item", assignees: [] }], bought,
    });
    const save = async (base: number, bought?: string | null) => expect((await app.call(ana, "split_save", { id: "split0000001", base, split: split(bought) })).status).toBe(200);
    const receipt = (html: string) => /<details class="card receipt">([\s\S]*?)<ul/.exec(html)![1]!.replace(/\s*\n\s*/g, "");
    // An app of before this: it doesn't say, and nothing is shown.
    await save(1);
    expect(receipt((await page()).html)).toBe("<summary>Receipt · 1 line</summary>");
    await save(2, "2026-12-24T19:42");
    expect(receipt((await page()).html)).toBe('<summary>Receipt · 1 line</summary><p class="bought"><span>Date on the receipt</span><time datetime="2026-12-24T19:42">24 Dec 2026, 19:42</time></p>');
    // It isn't the date of the split, and the page's script, which puts those into the time of whoever looks, leaves it as it is.
    expect(receipt((await page()).html)).not.toContain("data-day");
    const russian = await (await app.fetch(new Request(web, { headers: { "accept-language": "ru" } }))).text();
    expect(receipt(russian)).toContain('<span>Дата на чеке</span><time datetime="2026-12-24T19:42">24 дек. 2026 г., 19:42</time>');
    // Without a time only the day.
    await save(3, "2026-12-24");
    expect(receipt((await page()).html)).toContain('<time datetime="2026-12-24">24 Dec 2026</time>');
    await save(4, null);
    expect(receipt((await page()).html)).toBe("<summary>Receipt · 1 line</summary>");
  });

  it("says how much of a line is the visitor's when it is not shared equally, and of a tip that was given to people", async () => {
    const { app, friend, page } = await shared();
    const lines = [
      { id: "l1", name: "Milk", amount: 300, kind: "item", quantity: 3, assignees: ["u1001", friend], weights: { unit: "parts", of: { u1001: 2, [friend]: 1 } } },
      { id: "l2", name: "Cake", amount: 1000, kind: "item", assignees: ["u1001", friend], weights: { unit: "percent", of: { u1001: 3000, [friend]: 7000 } } },
      // By the items it would be 39 and 61: in halves because the two of them were named for it.
      { id: "l3", name: "", amount: 100, kind: "tip", assignees: ["u1001", friend] },
    ];
    const split = {
      kind: "expense", mode: "items", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", total: 1400, date: NOW - 60,
      members: [{ id: "u1001", paid: 1400, owed: 550 }, { id: friend, paid: 0, owed: 850 }], lines,
    };
    expect((await app.call(ana, "split_save", { id: "split0000001", base: 1, split })).status).toBe(200);
    const { html } = await page(`?me=${friend}`);
    // In the words of the app's card of a split, under the name of the line: never a bare "1 of 3".
    expect(html).toContain("<li><span>Milk ×3<small>1 of 3 parts</small></span><b>€1</b></li>");
    expect(html).toContain("<li><span>Cake<small>70%</small></span><b>€7</b></li>");
    expect(html).toContain('<li class="pale"><span>Tip<small>shared by 2</small></span><b>€0.50</b></li>');
    expect(html).not.toMatch(/\d of \d(?! parts)/);
    // The receipt names everyone a line is shared by, each with their part.
    expect(html).toMatch(/<li><span>Milk ×3<small>Ana 2 parts, [^<]+ 1 part<\/small><\/span><b>€3<\/b><\/li>/);
    expect(html).toMatch(/<li><span>Cake<small>Ana 30%, [^<]+ 70%<\/small><\/span><b>€10<\/b><\/li>/);
    expect(html).toMatch(/<li class="pale"><span>Tip<small>Ana, [^<]+<\/small><\/span><b>€1<\/b><\/li>/);
  });

  it("names a markup, and says what percent of the receipt a tip or a markup was given as", async () => {
    const { app, friend, page } = await shared();
    const lines = [
      { id: "l1", name: "Margherita", amount: 2000, kind: "item", assignees: [friend] },
      { id: "l2", name: "Tiramisu", amount: 1000, kind: "item", assignees: ["u1001"] },
      // Ten percent of what was had, and two percent of all of it for paying by card.
      { id: "l3", name: "", amount: 300, kind: "tip", assignees: [], percent: 1000 },
      { id: "l4", name: "", amount: 66, kind: "markup", assignees: [], percent: 200 },
    ];
    const split = {
      kind: "expense", mode: "items", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", total: 3366, date: NOW - 60,
      members: [{ id: "u1001", paid: 3366, owed: 1122 }, { id: friend, paid: 0, owed: 2244 }], lines,
    };
    expect((await app.call(ana, "split_save", { id: "split0000001", base: 1, split })).status).toBe(200);
    const { html } = await page(`?me=${friend}`);
    // The visitor's part of each, and under it the receipt with all of each.
    expect(html).toContain('<li class="pale"><span>Tip 10%</span><b>€2</b></li>');
    expect(html).toContain('<li class="pale"><span>Markup 2%</span><b>€0.44</b></li>');
    expect(html).toContain('<li class="pale"><span>Tip 10%</span><b>€3</b></li>');
    expect(html).toContain('<li class="pale"><span>Markup 2%</span><b>€0.66</b></li>');
  });

  it("lists everyone once: the share of each, and under the name what they paid and whom they owe", async () => {
    const { app, friend, page } = await shared();
    const rows = (html: string) => [...html.matchAll(/<div class="row">.*?<span class="name">(.*?)<\/span><span class="money">(.*?)<\/span><\/div>/g)]
      .map(([, name, money]) => `${name!.replace(/<small>/, " | ").replace(/<[^>]+>/g, "")} | ${money}`);
    const first = (await page(`?me=${friend}`)).html;
    expect(first.split("<h2>").length - 1).toBe(1);
    expect(first).toContain("<h2>Shares</h2>");
    expect(first).not.toContain("Who paid");
    expect(first).not.toContain("Who owes whom");
    // Who owes one person all of their share: the sum stands once, at the right.
    expect(rows(first)).toEqual(["Ana | paid €30 | €10", "&#60;b&#62;Mila&#60;/b&#62; &#38; &#34;Co&#34; | owes Ana | €20"]);
    expect(first).not.toContain("<i>paid");

    // Who paid a part of it: what they paid, and what is still owed, which is not the share now.
    const split = {
      kind: "expense", mode: "amounts", title: "Dinner", emoji: "🛒", category: "food", note: "", currency: "EUR",
      total: 3000, date: NOW - 60, members: [{ id: "u1001", paid: 2500, owed: 1000 }, { id: friend, paid: 500, owed: 2000 }],
    };
    expect((await app.call(ana, "split_save", { id: "split0000001", base: 1, split })).status).toBe(200);
    const second = (await page(`?me=${friend}`)).html;
    expect(rows(second)).toEqual(["Ana | paid €25 | €10", "&#60;b&#62;Mila&#60;/b&#62; &#38; &#34;Co&#34; | paid €5 · owes Ana €15 | €20"]);
    // And under the visitor's own share, what they paid of it.
    expect(second).toContain("<b>€20</b><i>paid €5</i>");
  });

  it("shows what the split was for as a picture in squares, not as the emoji a phone draws", async () => {
    const { app, page } = await shared();
    // Made of the emoji by the page's script, in the visitor's browser; the emoji is there until then, and for whoever reads the page aloud.
    const pizza = (await page()).html;
    expect(pizza).toContain('<div class="emoji"><span class="pic" style="width:64px;height:64px" data-pic="🍕" data-size="64">🍕</span></div>');
    expect(pizza).toContain("function nbPixelArt(");
    // One of the few drawn by hand is in the page as it is sent: nothing for the script to make.
    const split = {
      kind: "expense", mode: "amounts", title: "Groceries", emoji: "🛒", category: "food", note: "", currency: "EUR",
      total: 3000, date: NOW - 60, members: [{ id: "u1001", paid: 3000, owed: 1000 }, { id: (await app.call(ana, "sync")).body.result.people[0].id, paid: 0, owed: 2000 }],
    };
    expect((await app.call(ana, "split_save", { id: "split0000001", base: 1, split })).status).toBe(200);
    const cart = (await page()).html;
    expect(cart).toMatch(/<div class="emoji"><span class="pic" style="width:64px;height:64px" role="img" aria-label="🛒"><svg width="64" height="64" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="rgb\(/);
    expect(cart).not.toContain(' data-pic="');
  });

  it("asks who the visitor is by name alone when several could be: the shares are in the list of everyone", async () => {
    const { app, friend, page } = await shared();
    const other = (await app.call(ana, "person_save", { name: "Boris" })).body.result.id as string;
    const split = {
      kind: "expense", mode: "amounts", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR",
      total: 3000, date: NOW - 60, members: [{ id: "u1001", paid: 3000, owed: 1000 }, { id: friend, paid: 0, owed: 1200 }, { id: other, paid: 0, owed: 800 }],
    };
    expect((await app.call(ana, "split_save", { id: "split0000001", base: 1, split })).status).toBe(200);
    const { html } = await page();
    expect(html).toContain("Who are you?");
    const picker = html.slice(html.indexOf("Who are you?"), html.indexOf("<h2>Shares</h2>"));
    expect(picker).toContain(`href="/s/`);
    expect(picker).toContain("Boris");
    expect(picker).not.toContain("€");
    // Each amount once on the page: in the list of everyone.
    expect(html.split("€12").length - 1).toBe(1);
    expect(html.split("€8").length - 1).toBe(1);
  });

  it("writes names and titles as text, whatever is in them", async () => {
    const { html } = await (await shared()).page();
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>Mila");
    expect(html).toContain("&#60;img src=x onerror=alert(1)&#62;");
    expect(html).toContain("&#60;b&#62;Mila&#60;/b&#62; &#38; &#34;Co&#34;, your share");
  });

  it("marks a debt as paid by a form, and tells the one who gets the money", async () => {
    const { app, friend, token, page, pay } = await shared();
    const res = await pay(friend);
    expect([res.status, res.headers.get("location")]).toEqual([303, `/s/${token}?me=${friend}`]);
    await app.settle();
    expect(telegram).toHaveLength(1);
    expect(telegram[0]).toMatchObject({ method: "sendMessage", params: { chat_id: 1001 } });
    expect(telegram[0]!.params.text).toBe(
      "💸 <b>&lt;b&gt;Mila&lt;/b&gt; &amp; \"Co\"</b> marked €20 as paid back for “&lt;img src=x onerror=alert(1)&gt;”, on its web page.");
    const { html } = await page(`?me=${friend}`);
    expect(html).toContain("✓ You marked €20 as paid to Ana");
    expect(html).toContain("✓ paid Ana");
    expect(html).not.toContain('action="');
    // Again, by a reload of the answer or a second tap: nothing more happens.
    expect((await pay(friend)).status).toBe(303);
    await app.settle();
    expect(telegram).toHaveLength(1);
    expect((await app.call(ana, "sync")).body.result.splits.filter((s: { kind: string }) => s.kind === "payback")).toHaveLength(1);
  });

  it("goes back to the page when the form names nobody in the split", async () => {
    const { token, pay } = await shared();
    for (const me of ["p00000000000", "u1001", "", "<script>"]) {
      const res = await pay(me);
      expect([res.status, res.headers.get("location")], me).toEqual([303, `/s/${token}`]);
    }
    expect(telegram).toEqual([]);
  });

  it("lets the visitor tick what was theirs of a receipt that waits for it, and is shared out by the last ticks", async () => {
    const { app, friend, token, web, page } = await shared();
    const other = (await app.call(ana, "person_save", { name: "Boris" })).body.result.id as string;
    const lines = [
      { id: "l1", name: "Margherita", amount: 1200, kind: "item", assignees: ["u1001"] },
      { id: "l2", name: "Diavola", amount: 1400, kind: "item", assignees: [] },
      { id: "l3", name: "Water", amount: 400, kind: "item", assignees: ["u1001"] },
    ];
    const split = {
      kind: "expense", mode: "items", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", total: 3000, date: NOW - 60,
      members: [{ id: "u1001", paid: 3000, owed: 3000 }, { id: friend, paid: 0, owed: 0 }, { id: other, paid: 0, owed: 0 }], lines, waiting: { todo: [friend, other] },
    };
    expect((await app.call(ana, "split_save", { id: "split0000001", base: 1, split })).status).toBe(200);
    await app.settle();
    telegram = [];
    const tick = (me: string, items: string[]) => app.fetch(new Request(`${web}/mine`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams([["me", me], ...items.map((id): [string, string] => ["item", id])]),
    }));

    // Nobody owes anybody yet: the page says who is waited for, and has no shares and nothing to pay.
    const first = (await page(`?me=${friend}`)).html;
    expect(first).toContain("<h2>Who has ticked their items</h2>");
    expect(first).toContain("Until everyone has ticked their items, nobody owes anybody.");
    expect(first).not.toContain("<h2>Shares</h2>");
    expect(first).not.toContain("You’re even");
    expect(first).not.toContain("/paid");
    expect(first).toContain(`<form class="card" method="post" action="/s/${token}/mine">`);
    expect(first).toContain('<b class="q">What did you have?</b><i>Tick everything you had, shared things too.</i>');
    expect(first).toContain('<input type="checkbox" name="item" value="l1"><span>Margherita<small>Ana</small></span><b>€12</b>');
    expect(first).toContain('<input type="checkbox" name="item" value="l2"><span>Diavola</span><b>€14</b>');
    expect(first).toContain('<button class="button main" type="submit">Done</button>');
    expect(first.split("not ticked").length - 1).toBe(2);
    expect(first).toContain("✓ ticked");

    const res = await tick(friend, ["l2", "l3"]);
    expect([res.status, res.headers.get("location")]).toEqual([303, `/s/${token}?me=${friend}`]);
    const second = (await page(`?me=${friend}`)).html;
    // What they said stands ticked, and can be said again while the other one is waited for.
    expect(second).toContain('value="l2" checked><span>Diavola</span>');
    expect(second).toContain('value="l3" checked><span>Water<small>Ana</small></span>');
    expect(second).toContain("Your items are ticked. You can change them while the split waits.");
    expect(second).toContain('type="submit">Save changes</button>');
    expect(second.split("not ticked").length - 1).toBe(1);
    // That button is for changes. The form says that it is the one, and the page's script keeps it off while every box is as it was saved:
    // here the script is run on the boxes of the page, with no more of a browser than it asks for.
    expect(second).toContain(`<form class="card" method="post" action="/s/${token}/mine" data-again>`);
    expect(second).toContain(TICKS);
    const boxes = [...second.matchAll(/<input type="checkbox" name="item" value="([^"]*)"( checked)?>/g)].map(([, id, on]) => ({ id, checked: on !== undefined, defaultChecked: on !== undefined }));
    expect(boxes.map(({ id, checked }) => [id, checked])).toEqual([["l1", false], ["l2", true], ["l3", true]]);
    const button = { disabled: false };
    const heard: Record<string, () => void> = {};
    const form = { querySelector: () => button, querySelectorAll: () => boxes, addEventListener: (name: string, run: () => void) => { heard[name] = run; } };
    const watch = (found: typeof form | null) => new Function("document", "window", TICKS)(
      { querySelector: (what: string) => (what === "form[data-again]" ? found : null) }, { addEventListener: (name: string, run: () => void) => { heard[`window ${name}`] = run; } });
    const box = (id: string) => boxes.find((one) => one.id === id)!;
    watch(form);
    expect(button.disabled).toBe(true);
    box("l1").checked = true;
    heard.change!();
    expect(button.disabled).toBe(false);
    // Ticked and unticked again, nothing has changed.
    box("l1").checked = false;
    heard.change!();
    expect(button.disabled).toBe(true);
    box("l2").checked = false;
    heard.change!();
    expect(button.disabled).toBe(false);
    // A browser that comes back to the page with its boxes as they were left is asked once more.
    box("l2").checked = true;
    heard["window pageshow"]!();
    expect(button.disabled).toBe(true);
    // The first ticks are an answer whatever they are, "nothing here is mine" too: that form has no such mark, and its button is left alone.
    expect(first).not.toContain(" data-again>");
    expect(() => watch(null)).not.toThrow();
    // The other one sees them next to what they took.
    expect((await page(`?me=${other}`)).html).toContain("<span>Diavola<small>&#60;b&#62;Mila&#60;/b&#62; &#38; &#34;Co&#34;</small></span>");

    // The last ticks: shared out by the items, and whoever made it hears what it comes to at once.
    expect((await tick(other, ["l1"])).status).toBe(303);
    await app.settle();
    const done = (await page(`?me=${friend}`)).html;
    expect(done).toContain("You owe Ana <b>€16</b>");
    expect(done).toContain("<h2>Shares</h2>");
    expect(done).not.toContain("/mine");
    expect(telegram.map(({ params }) => [params.chat_id, params.text])).toEqual([[1001, "🍕 Everyone ticked their items in “Dinner”, €30 in total.\nYou get back €22."]]);
    // Said once more after that: the page as it is now, and nothing else happens.
    const late = await tick(friend, []);
    expect([late.status, late.headers.get("location")]).toEqual([303, `/s/${token}?me=${friend}`]);
    expect((await page(`?me=${friend}`)).html).toContain("You owe Ana <b>€16</b>");
    // And by nobody the split knows: back to the page.
    expect((await tick("u1001", ["l1"])).headers.get("location")).toBe(`/s/${token}`);
    expect((await app.fetch(new Request(`${web}/mine`))).status).toBe(404);
  });

  it("says so when the link is not one, and when the split is gone", async () => {
    const { app, page } = await shared();
    for (const path of ["x".repeat(22), "%3Cscript%3E", "short"]) {
      const res = await app.fetch(new Request(`https://non-bank.app/s/${path}`));
      expect([res.status, res.headers.get("content-type")], path).toEqual([404, "text/html; charset=utf-8"]);
      const html = await res.text();
      expect(html).toContain("This link doesn’t work any more");
      expect(html).not.toContain("<script");
    }
    await app.call(ana, "split_delete", { id: "split0000001", base: 1 });
    expect((await page()).status).toBe(404);
  });

  it("answers only the page and its form, and nothing without a bot", async () => {
    const { app, web, token } = await shared();
    const status = async (path: string, method = "GET") => (await app.fetch(new Request(`https://non-bank.app${path}`, { method }))).status;
    expect(await status(`/s/${token}`, "POST")).toBe(404);
    expect(await status(`/s/${token}/paid`)).toBe(404);
    expect(await status(`/s/${token}/other`)).toBe(404);
    expect(await status("/s/")).toBe(404);
    expect(await status(`/s/${token}`, "HEAD")).toBe(200);
    const off = await setup({ TELEGRAM_BOT_TOKEN: undefined }).fetch(new Request(web));
    expect([off.status, await off.json()]).toMatchObject([404, { error: "not_found" }]);
  });

  it("can't be asked for too often from one address", async () => {
    const { page } = await shared({ PER_IP_SHARE_PER_MINUTE_LIMIT: "2" } as Partial<Env>);
    expect([(await page()).status, (await page()).status]).toEqual([200, 200]);
    const third = await page();
    expect(third.status).toBe(429);
    expect(third.html).toContain("Too many requests");
  });
});

describe("the page of everything shared with a friend, in a browser", () => {
  const ana = initData(1001, "Ana");
  const TITLE = "<img src=x onerror=alert(1)>";
  const NAME = `<b>Mila</b> & "Co"`;

  /** Ana's two splits with a friend who has no Telegram, and the address of the page of all of it. */
  async function shared(overrides: Partial<Env> = {}) {
    const app = setup(overrides);
    const friend = (await app.call(ana, "person_save", { name: NAME })).body.result.id as string;
    const split = (title: string, total: number, date: number) => ({
      kind: "expense", mode: "amounts", title, emoji: "🍕", category: "food", note: "", currency: "EUR",
      total, date, members: [{ id: "u1001", paid: total, owed: total / 3 }, { id: friend, paid: 0, owed: (total / 3) * 2 }],
    });
    await app.call(ana, "split_save", { id: "split0000001", base: 0, split: split(TITLE, 3000, NOW - 120) });
    await app.call(ana, "split_save", { id: "split0000002", base: 0, split: split("Taxi", 900, NOW - 60) });
    const link = (await app.call(ana, "debts_link", { person: friend })).body.result as { token: string; web: string; url: string };
    await app.settle();
    telegram = [];
    const page = async (path = "") => {
      const res = await app.fetch(new Request(link.web + path));
      return { status: res.status, headers: res.headers, html: await res.text() };
    };
    const pay = (fields: Record<string, string> = { currency: "EUR", amount: "2600" }) => app.fetch(new Request(`${link.web}/paid`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields),
    }));
    return { app, friend, ...link, page, pay };
  }

  it("speaks the language the visitor's browser reads, on the page of everything and on a split opened from it", async () => {
    const { app, web, token } = await shared();
    const read = async (path = "") => (await app.fetch(new Request(web + path, { headers: { "accept-language": "ru-RU,ru;q=0.9" } }))).text();
    const html = await read();
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain("<h1>Вы и Ana</h1>");
    expect(html).toContain('<p class="sum-label">Ana ждёт от вас</p><b class="sum-amount">26\u00a0€</b>');
    expect(html).toContain("<h2>Общие сплиты</h2>");
    expect(html).toContain("Открыть в Telegram");
    const one = await read("/split0000002");
    expect(one).toContain('<html lang="ru">');
    expect(one).toContain(`<a class="back" href="/d/${token}">‹ Всё общее: вы и Ana</a>`);
    expect(one).toContain(`<a class="button quiet above" href="/d/${token}">Оплатить вместе с остальным</a>`);
  });

  it("comes to a chat with a picture of what stands between the two, and each split with its own", async () => {
    const { app, web, page } = await shared();
    for (const [path, is] of [["", `${web}/card.png?v=${NOW * 1000}`], ["/split0000002", `${web}/split0000002/card.png?v=1`]] as const) {
      const shown = shownWith((await page(path)).html);
      expect(shown).toMatchObject({ image: is, card: "summary_large_image" });
      const picture = await app.fetch(new Request(shown.image!));
      expect([picture.status, picture.headers.get("content-type")]).toEqual([200, "image/png"]);
      expect(sizeOf(await picture.arrayBuffer())).toEqual([1200, 630]);
    }
    for (const path of ["/nosuchsplit/card.png", "/paid/card.png", "/split0000002/card.png/card.png"]) expect((await page(path)).status, path).toBe(404);
  });

  it("shows what the friend owes, what it comes from and the way into Telegram", async () => {
    const { token, web, url, page } = await shared();
    expect([web, url]).toEqual([`https://non-bank.app/d/${token}`, `https://t.me/test_bot?startapp=i_${token}`]);
    const { status, headers, html } = await page();
    expect(status).toBe(200);
    expect(html).toContain("<h1>You and Ana</h1>");
    expect(html).toContain('<p class="sum-label">You owe Ana</p><b class="sum-amount">€26</b>');
    expect(html).toContain(`<form method="post" action="/d/${token}/paid">`);
    expect(html).toContain('<input type="hidden" name="currency" value="EUR"><input type="hidden" name="amount" value="2600">');
    expect(html).toContain("Yes, I paid €26");
    // The newest first, each a way to its own page.
    expect(html.indexOf(`href="/d/${token}/split0000002"`)).toBeGreaterThan(0);
    expect(html.indexOf(`href="/d/${token}/split0000002"`)).toBeLessThan(html.indexOf(`href="/d/${token}/split0000001"`));
    expect(html).toContain('<span class="money minus">€6<small>you owe</small></span>');
    expect(html).toContain(`href="https://t.me/test_bot?startapp=i_${token}"`);
    // No amounts where a messenger shows a preview of the link.
    expect(html).toContain('<meta property="og:title" content="You and Ana · Non Bank">');
    expect(/<meta[^>]*€/.test(html)).toBe(false);
    // The address is the key: the page is not kept, not indexed, and tells no other site where the visitor came from.
    expect(headers.get("cache-control")).toBe("no-store");
    expect(headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(headers.get("referrer-policy")).toBe("no-referrer");
    expect(headers.get("access-control-allow-origin")).toBeNull();
    const nonce = /<script nonce="([^"]+)">/.exec(html)![1];
    expect(headers.get("content-security-policy")).toContain(`script-src 'nonce-${nonce}'`);
    expect(headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("writes names and titles as text, whatever is in them", async () => {
    const { html } = await (await shared()).page();
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>Mila");
    expect(html).toContain("&#60;img src=x onerror=alert(1)&#62;");
    expect(html).toContain("Hi &#60;b&#62;Mila&#60;/b&#62; &#38; &#34;Co&#34;! This is everything you and Ana have split.");
  });

  it("says where to pay, in the words of the one who is owed, as text", async () => {
    const { app, page } = await shared();
    expect((await page()).html).not.toContain("Where to pay");
    await app.call(ana, "details_save", { details: "Card 0000 0000\n<script>alert(1)</script>" });
    for (const path of ["", "/split0000002"]) {
      const { html } = await page(path);
      expect(html, path).toContain('<p class="sum-label">Where to pay Ana</p><p class="where-text">Card 0000 0000\n&#60;script&#62;alert(1)&#60;/script&#62;</p>');
      expect(html, path).not.toContain("<script>alert");
    }
  });

  it("opens one of the splits to read, with the way back and nothing to mark there", async () => {
    const { token, page } = await shared();
    const { status, html } = await page("/split0000002");
    expect(status).toBe(200);
    expect(html).toContain(`<a class="back" href="/d/${token}">‹ Everything you and Ana share</a>`);
    expect(html).toContain("<h1>Taxi</h1>");
    expect(html).toContain("You owe Ana <b>€6</b>");
    // It is paid with everything else, on the page above.
    expect(html).not.toContain("<form");
    expect(html).toContain(`<a class="button quiet above" href="/d/${token}">Pay it with everything else</a>`);
    expect(html).not.toContain("Who are you?");
    for (const other of ["/split0000009", "/nosuchsplit", "/%3Cscript%3E"]) expect((await page(other)).status, other).toBe(404);
  });

  it("lets the friend tick what was theirs of a receipt that waits for it, on the page of that split", async () => {
    const { app, friend, token, page } = await shared();
    const lines = [
      { id: "l1", name: "Margherita", amount: 1200, kind: "item", assignees: ["u1001"] },
      { id: "l2", name: "Diavola", amount: 1400, kind: "item", assignees: [] },
    ];
    const split = {
      kind: "expense", mode: "items", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR", total: 2600, date: NOW - 30,
      members: [{ id: "u1001", paid: 2600, owed: 2600 }, { id: friend, paid: 0, owed: 0 }], lines, waiting: { todo: [friend] },
    };
    expect((await app.call(ana, "split_save", { id: "split0000003", base: 0, split })).status).toBe(200);
    await app.settle();
    telegram = [];
    // Among everything shared it is neither a debt nor "even": it waits.
    const all = (await page()).html;
    expect(all).toMatch(new RegExp(`href="/d/${token}/split0000003">.*?<span class="money"><small>waiting for ticks</small></span></a>`));
    const one = (await page("/split0000003")).html;
    expect(one).toContain(`<form class="card" method="post" action="/d/${token}/split0000003/mine">`);
    expect(one).toContain('<input type="checkbox" name="item" value="l2"><span>Diavola</span><b>€14</b>');
    // The same page as by the link to one split, with the same script for the button that saves changed ticks.
    expect(one).toContain(TICKS);
    expect(one).not.toContain("Not you?");
    expect(one).not.toContain("Pay it with everything else");

    const tick = (path: string, items: string[]) => app.fetch(new Request(`https://non-bank.app/d/${token}${path}`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(items.map((id): [string, string] => ["item", id])),
    }));
    const res = await tick("/split0000003/mine", ["l2"]);
    expect([res.status, res.headers.get("location")]).toEqual([303, `/d/${token}/split0000003`]);
    await app.settle();
    expect(telegram.map(({ params }) => [params.chat_id, params.text])).toEqual([[1001, "🍕 Everyone ticked their items in “Dinner”, €26 in total.\nYou get back €14."]]);
    const done = (await page("/split0000003")).html;
    expect(done).toContain("You owe Ana <b>€14</b>");
    expect(done).not.toContain("/mine");
    expect((await page()).html).not.toContain("waiting for ticks");
    // Once more: it waits no longer, and the page says how it stands. Of a split that never waited there is nothing to tick.
    expect((await tick("/split0000003/mine", [])).headers.get("location")).toBe(`/d/${token}/split0000003`);
    expect((await tick("/split0000002/mine", ["l1"])).headers.get("location")).toBe(`/d/${token}/split0000002`);
    // Only of a split that is among them, and only by the form.
    expect((await tick("/split0000009/mine", ["l1"])).status).toBe(404);
    expect((await tick("/mine", ["l1"])).status).toBe(404);
    expect((await tick("/paid/mine", ["l1"])).status).toBe(404);
    expect((await app.fetch(new Request(`https://non-bank.app/d/${token}/split0000003/mine`))).status).toBe(404);
  });

  it("marks everything as paid by a form, and tells the one who gets the money", async () => {
    const { app, token, page, pay } = await shared();
    const res = await pay();
    expect([res.status, res.headers.get("location")]).toEqual([303, `/d/${token}`]);
    await app.settle();
    expect(telegram).toHaveLength(1);
    expect(telegram[0]).toMatchObject({ method: "sendMessage", params: { chat_id: 1001 } });
    expect(telegram[0]!.params.text).toBe(
      "💸 <b>&lt;b&gt;Mila&lt;/b&gt; &amp; \"Co\"</b> marked €26 as paid back, on the web page of everything you share.");
    const { html } = await page();
    expect(html).toContain("✓ You marked €26 as paid to Ana");
    expect(html).toContain("Ana can undo it if the money hasn’t arrived.");
    expect(html).not.toContain("<form");
    expect(html).toContain('<span class="money">€26<small>you paid</small></span>');
    // Again, by a reload of the answer or a second tap: nothing more happens.
    expect((await pay()).status).toBe(303);
    await app.settle();
    expect(telegram).toHaveLength(1);
    expect((await app.call(ana, "sync")).body.result.splits.filter((s: { kind: string }) => s.kind === "payback")).toHaveLength(1);
  });

  it("goes back to the page when the form says nothing that can be marked", async () => {
    const { token, pay, page } = await shared();
    for (const fields of [{}, { currency: "USD", amount: "2600" }, { currency: "EUR", amount: "lots" }, { currency: "EUR", amount: "-5" }, { currency: "<script>", amount: "1" }]) {
      const res = await pay(fields as Record<string, string>);
      expect([res.status, res.headers.get("location")], JSON.stringify(fields)).toEqual([303, `/d/${token}`]);
    }
    expect(telegram).toEqual([]);
    expect((await page()).html).toContain('<b class="sum-amount">€26</b>');
  });

  it("says that all is in the app once the friend is on Telegram", async () => {
    const { app, token, friend, page } = await shared();
    const mila = initData(1002, "Mila");
    expect((await app.call(mila, "invite_open", { token })).body.result).toMatchObject({ joined: false, people: [{ id: friend }] });
    expect((await app.call(mila, "invite_accept", { token, person: friend })).status).toBe(200);
    const { status, html } = await page();
    expect(status).toBe(200);
    expect(html).toContain("is on Telegram now");
    expect(html).toContain('href="https://t.me/test_bot?startapp=home"');
    expect(html).not.toContain("€");
    expect((await page("/split0000002")).status).toBe(404);
  });

  it("says so when the link is not one, and answers only its pages and its form", async () => {
    const { app, web, token, page } = await shared();
    for (const path of ["x".repeat(22), "%3Cscript%3E", "short"]) {
      const res = await app.fetch(new Request(`https://non-bank.app/d/${path}`));
      expect([res.status, res.headers.get("content-type")], path).toEqual([404, "text/html; charset=utf-8"]);
      const html = await res.text();
      expect(html).toContain("This link doesn’t work any more");
      expect(html).not.toContain("<script");
    }
    // The link of a split is another thing, and so is this one where a split's is expected.
    const split = (await app.call(ana, "invite_create", { split: "split0000001" })).body.result as { token: string };
    expect((await app.fetch(new Request(`https://non-bank.app/d/${split.token}`))).status).toBe(404);
    expect((await app.fetch(new Request(`https://non-bank.app/s/${token}`))).status).toBe(404);

    const status = async (path: string, method = "GET") => (await app.fetch(new Request(`https://non-bank.app${path}`, { method }))).status;
    expect(await status(`/d/${token}`, "POST")).toBe(404);
    expect(await status(`/d/${token}/paid`)).toBe(404);
    expect(await status(`/d/${token}/split0000002`, "POST")).toBe(404);
    expect(await status(`/d/${token}/split0000002/more`)).toBe(404);
    expect(await status("/d/")).toBe(404);
    expect(await status(`/d/${token}`, "HEAD")).toBe(200);
    const off = await setup({ TELEGRAM_BOT_TOKEN: undefined }).fetch(new Request(web));
    expect([off.status, await off.json()]).toMatchObject([404, { error: "not_found" }]);
    expect((await page()).status).toBe(200);
  });

  it("can't be asked for too often from one address", async () => {
    const { page } = await shared({ PER_IP_SHARE_PER_MINUTE_LIMIT: "2" } as Partial<Env>);
    expect([(await page()).status, (await page("/split0000002")).status]).toEqual([200, 200]);
    const third = await page();
    expect(third.status).toBe(429);
    expect(third.html).toContain("Too many requests");
  });
});

describe("scanning a receipt from the Mini App", () => {
  const scan = (authorization?: string, deviceId?: string) => {
    const form = new FormData();
    form.set("image", new File([new Uint8Array(10)], "receipt.jpg", { type: "image/jpeg" }));
    if (deviceId) form.set("device_id", deviceId);
    return new Request("https://non-bank.app/v1/parse-receipt", { method: "POST", headers: authorization ? { authorization } : {}, body: form });
  };

  it("takes the Telegram user in place of App Attest and a device id, with a limit per user", async () => {
    const app = setup();
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) statuses.push((await app.fetch(scan(`tma ${initData(7, "Vera")}`))).status);
    // No provider has a key here, so an accepted scan ends with 503.
    expect(statuses).toEqual([503, 503, 429]);
    expect((await app.fetch(scan(`tma ${initData(8, "Goran")}`))).status).toBe(503);
    const devices = app.raw.prepare("SELECT device_id FROM device_quotas").all() as { device_id: string }[];
    expect(devices).toHaveLength(2);
    for (const { device_id } of devices) expect(device_id).toMatch(/^tg-[0-9a-f]{16}$/);
  });

  it("doesn't fall back to a device id when the init data is wrong", async () => {
    const app = setup({ APP_ATTEST_REQUIRED: "0" });
    expect((await app.fetch(scan("tma user=1", "device-0000001"))).status).toBe(401);
    expect((await app.fetch(scan(undefined, "device-0000001"))).status).toBe(503);
    const off = setup({ APP_ATTEST_REQUIRED: "0", TELEGRAM_BOT_TOKEN: undefined });
    expect((await off.fetch(scan(`tma ${initData(7, "Vera")}`, "device-0000001"))).status).toBe(401);
  });

  it("still asks the iPhone app for App Attest", async () => {
    expect((await setup().fetch(scan(undefined, "device-0000001"))).status).toBe(403);
  });
});

describe("POST /v2/wallet_moves", () => {
  const anna = initData(1, "Anna");
  const ME = "0x1111111111111111111111111111111111111111";
  const KEY = "a-key_of-the-project-0123456789";
  const none = { transfers: [] };
  /** The index: what it is asked and how, and what it says to each network. */
  let asked: { at: number; url: string; headers: Record<string, string>; body: { id: number; method: string }[] }[];
  let says: (node: string, body: { id: number }[], time: number) => Response;
  const all = (body: { id: number }[]) => Response.json(body.map(({ id }) => ({ jsonrpc: "2.0", id, result: none })));
  /** Moves the clock on whenever there is nothing left to do but wait for it, until the work is done. Says how long that was by the clock, in seconds. */
  const through = async <T>(work: () => Promise<T>): Promise<[T, number]> => {
    // Only the date is held still in the other tests, and a clock that is held can't be held otherwise.
    vi.useRealTimers();
    const reallyLater = setTimeout;
    vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date", "setTimeout"] });
    let over = false;
    const going = work().finally(() => { over = true; });
    while (!over) {
      await new Promise((resolve) => reallyLater(resolve, 8));
      if (vi.getTimerCount() > 0) await vi.advanceTimersToNextTimerAsync();
    }
    const took = (Date.now() - NOW * 1000) / 1000;
    vi.useRealTimers();
    return [await going, took];
  };
  beforeEach(() => {
    asked = [];
    spent.length = 0;
    says = (_, body) => all(body);
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      const node = /^https:\/\/([a-z]+)-mainnet\.g\.alchemy\.com\/v2$/.exec(url)?.[1];
      if (!node) throw new Error(`unexpected request to ${url}`);
      const body = JSON.parse(String(init.body));
      asked.push({ at: Date.now(), url, headers: init.headers as Record<string, string>, body });
      return says(node, body, asked.filter((one) => one.url === url).length);
    });
  });

  it("asks the index of each network with the project's key in a header, and tells what happened there", async () => {
    says = (node, body) => Response.json(body.map(({ id }) => ({
      jsonrpc: "2.0", id,
      result: node !== "arb" || id !== 2 ? none : { transfers: [{
        hash: "0xa", uniqueId: "0xa:external", category: "external", from: ME, to: "0x2222222222222222222222222222222222222222", value: 0.5,
        rawContract: { value: "0x6f05b59d3b20000", address: null, decimal: "0x12" }, metadata: { blockTimestamp: "2026-12-20T10:00:00.000Z" },
      }] },
    })).reverse());
    const app = setup({ ALCHEMY_KEY: KEY });
    const { status, body } = await app.call(anna, "wallet_moves", { address: ME, networks: ["base", "arbitrum", "optimism", "polygon", "bnb", "gnosis", "robinhood"] });
    expect(status).toBe(200);
    expect(body.result).toMatchObject({ silent: [], unread: [], moves: [{ network: "arbitrum", hash: "0xa", currency: "ETH", from: [{ address: ME, amount: 500_000 }], time: Date.UTC(2026, 11, 20, 10) / 1000 }] });
    expect(asked.map(({ url }) => /\/\/([a-z]+)-/.exec(url)![1])).toEqual(["base", "arb", "opt", "polygon", "bnb", "gnosis", "robinhood"]);
    for (const { url, headers, body } of asked) {
      expect([url.includes(KEY), headers.authorization, headers["content-type"], body.map(({ id }) => id)]).toEqual([false, `Bearer ${KEY}`, "application/json", [1, 2]]);
    }
  });

  it("tells a network the key doesn't open from one that is busy or fails, and logs why without the key or the address", async () => {
    const lines: string[] = [];
    const log = vi.spyOn(console, "error").mockImplementation((line: string) => void lines.push(line));
    says = (node, body) => {
      if (node === "polygon") return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32600, message: "MATIC_MAINNET is not enabled for this app. Visit this page to enable the network: https://dashboard.alchemy.com/apps/ab12cd34ef/networks" } }, { status: 403 });
      if (node === "bnb") return new Response(`Must be authenticated! ${KEY}`, { status: 401 });
      if (node === "opt") return Response.json(body.map(({ id }) => (id === 1 ? { jsonrpc: "2.0", id, result: none } : { jsonrpc: "2.0", id, error: { code: -32000, message: "took too long" } })));
      return all(body);
    };
    const app = setup({ LOG_LEVEL: "info", ALCHEMY_KEY: KEY });
    const { body } = await app.call(anna, "wallet_moves", { address: ME, networks: ["base", "polygon", "bnb", "optimism"] });
    log.mockRestore();
    // What answered says how far back it was read: nothing more there (`null`). What didn't says nothing of that.
    expect(body).toEqual({ result: { moves: [], silent: ["bnb", "optimism"], unread: ["polygon"], read: { base: null } } });
    expect(lines.map((line) => JSON.parse(line)).sort((a, b) => (a.network < b.network ? -1 : 1))).toMatchObject([
      { level: "warn", route: "transfers", network: "bnb", error: "401 Must be authenticated! ***" },
      { level: "warn", route: "transfers", network: "optimism", error: expect.stringContaining("took too long") },
      { level: "warn", route: "transfers", network: "polygon", error: expect.stringContaining("apps/***/networks") },
    ]);
    expect(lines.join("\n")).not.toMatch(new RegExp(`${KEY}|${ME}|ab12cd34ef`));
  });

  it("asks again a moment later when it is told that it asks too often, of the whole or of one of the questions: twice, and later the second time", async () => {
    says = (node, body, time) => (time > ({ base: 1, arb: 2 }[node] ?? 9) ? all(body)
      : node === "base" ? Response.json(body.map(({ id }) => ({ jsonrpc: "2.0", id, error: { code: 429, message: "exceeded its compute units per second capacity" } }))) : new Response("slow down", { status: 429 }));
    const app = setup({ ALCHEMY_KEY: KEY });
    const [{ body }] = await through(() => app.call(anna, "wallet_moves", { address: ME, networks: ["base", "arbitrum", "gnosis"] }));
    expect(body).toEqual({ result: { moves: [], silent: ["gnosis"], unread: [], read: { base: null, arbitrum: null } } });
    const when = (node: string) => asked.filter(({ url }) => url.includes(`//${node}-`)).map(({ at }) => at - NOW * 1000);
    expect([when("base").length, when("arb").length, when("gnosis").length]).toEqual([2, 3, 3]);
    const [first, second, third] = when("gnosis") as [number, number, number];
    expect([second - first >= 1200, second - first < 2500, third - second >= 3000, third - second < 6100]).toEqual([true, true, true, true]);
  });

  it("asks no faster than the key allows, whoever wants to know: what doesn't fit waits for its turn, and what would come too late isn't asked at all", async () => {
    const eight = NETWORKS.filter((one) => one.byServer && one.family === "evm").map(({ id }) => id);
    const app = setup({ ALCHEMY_KEY: KEY });
    const look = (user: string, digit: string) => app.call(user, "wallet_moves", { address: `0x${digit.repeat(40)}`, networks: eight }).then(({ body }) => body.result.silent as string[]);
    /** The most that was spent within any ten seconds. */
    const most = () => Math.max(...asked.map(({ at }) => asked.filter((one) => one.at >= at && one.at < at + 10_000).reduce((all, { body }) => all + costOf(body), 0)));

    // One wallet is asked about at once.
    const [alone, soon] = await through(() => look(anna, "1"));
    expect([eight.length, alone, asked.length, soon < 1]).toEqual([8, [], 8, true]);

    // Of two at the same time, a part of the second waits: the app hasn't given up by then.
    [asked, spent.length] = [[], 0];
    const [both, later] = await through(() => Promise.all([look(anna, "1"), look(initData(2, "Boris"), "2")]));
    expect([both, asked.length, most() <= 3000, later > 10, later < 14]).toEqual([[[], []], 16, true, true, true]);

    // Of four, not all have a turn in time. Those are told of as they always are: another time.
    [asked, spent.length] = [[], 0];
    const [four, last] = await through(() => Promise.all(["1", "2", "3", "4"].map((digit, i) => look(initData(i + 1, "Vera"), digit))));
    const missed = four.flat().length;
    expect([missed > 0, asked.length + missed, most() <= 3000, last < 14]).toEqual([true, 32, true, true]);
  });

  it("asks nobody without a key, and says of every network that nobody reads it", async () => {
    const app = setup({ ALCHEMY_KEY: undefined });
    expect(await app.call(anna, "wallet_moves", { address: ME, networks: ["base", "unichain"] })).toMatchObject({ status: 200, body: { result: { moves: [], silent: [], unread: ["base", "unichain"] } } });
    expect(asked).toEqual([]);
    expect((await app.call(null, "wallet_moves", { address: ME, networks: ["base"] })).status).toBe(401);
  });

  it("knows a node for every network the app leaves to it", async () => {
    const app = setup({ ALCHEMY_KEY: KEY });
    for (const [address, family] of [[ME, "evm"], ["5mg1LQUQjrqp5GN7dT5L98ZbdWhbR5GJtzKz1fMjSTjZ", "sol"]]) {
      const networks = NETWORKS.filter((one) => one.byServer && one.family === family).map(({ id }) => id);
      asked = [];
      expect((await app.call(anna, "wallet_moves", { address, networks })).body.result.unread).toEqual([]);
      expect(asked).toHaveLength(networks.length);
    }
    expect(asked.map(({ url, body }) => [url, body.map(({ method }) => method)])).toEqual([["https://solana-mainnet.g.alchemy.com/v2", ["getTransactionsForAddress"]]]);
    // None is left without one: whoever asks the server for any of them, asks for an address of its kind.
    expect(NETWORKS.filter(({ byServer, family }) => byServer && family !== "evm").map(({ id }) => id)).toEqual(["sol"]);
  });

  it("asks for what happened before a place the way each index takes it: up to a block, or from where the last list ended", async () => {
    const app = setup({ ALCHEMY_KEY: KEY });
    const SOL = "5mg1LQUQjrqp5GN7dT5L98ZbdWhbR5GJtzKz1fMjSTjZ";
    // Solana's index answers with a list of its own shape, and with where the one before it begins: nowhere, at the end.
    says = (node, body) => (node === "solana" ? Response.json(body.map(({ id }) => ({ jsonrpc: "2.0", id, result: { data: [], paginationToken: null } }))) : all(body));
    expect((await app.call(anna, "wallet_moves", { address: ME, networks: ["base"], before: "0x1f4" })).body.result).toEqual({ moves: [], silent: [], unread: [], read: { base: null } });
    expect((await app.call(anna, "wallet_moves", { address: SOL, networks: ["sol"], before: "301234567:12" })).body.result).toEqual({ moves: [], silent: [], unread: [], read: { sol: null } });
    const params = asked.map(({ body }) => (body as unknown as { params: Record<string, unknown>[] }[]).map((one) => one.params));
    // Both ways at once, two hundred each, nothing after the block that was named.
    expect(params[0]!.map(([how]) => [how!.toBlock, how!.maxCount, how!.order])).toEqual([["0x1f4", "0xc8", "desc"], ["0x1f4", "0xc8", "desc"]]);
    expect(JSON.stringify(params[1])).toContain('"paginationToken":"301234567:12"');
    // A place of the other kind, one for several networks, or anything else in its stead, is asked of nobody.
    asked = [];
    for (const wrong of [{ address: ME, networks: ["base"], before: "301234567:12" }, { address: SOL, networks: ["sol"], before: "0x1f4" },
      { address: ME, networks: ["base", "polygon"], before: "0x1f4" }, { address: ME, networks: ["base"], before: "latest" }, { address: ME, networks: ["base"], before: 500 }]) {
      expect((await app.call(anna, "wallet_moves", wrong)).status).toBe(400);
    }
    expect(asked).toEqual([]);
  });
});

describe("POST /v2/category_guess", () => {
  const anna = initData(1, "Anna");
  const ask = { title: "Ноћни аутобус", categories: ["Groceries", "Food", "Transport"] };
  /** A Workers AI binding that remembers what it was asked and says what a test tells it to. */
  const mind = (say: (model: string, input: any) => unknown = () => ({ choices: [{ message: { content: "3" } }] })) => {
    const asked: { model: string; input: any }[] = [];
    return { asked, AI: { run: async (model: string, input: any) => { asked.push({ model, input }); return say(model, input); } } as unknown as Ai };
  };

  it("asks Cloudflare's own model, with the title and the user's categories and nothing else, and says which of them it is", async () => {
    const { asked, AI } = mind();
    const app = setup({ AI });
    expect(await app.call(anna, "category_guess", ask)).toMatchObject({ status: 200, body: { result: { category: 2 } } });
    expect(asked).toHaveLength(1);
    expect(asked[0]!.model).toBe("@cf/google/gemma-4-26b-a4b-it");
    const { messages, ...how } = asked[0]!.input;
    // A number is all it may say, and it is not to think aloud.
    expect(how).toEqual({ temperature: 0, max_completion_tokens: 12, chat_template_kwargs: { enable_thinking: false } });
    expect(messages.map(({ role }: { role: string }) => role)).toEqual(["system", "user"]);
    expect(messages[1].content).toBe('Expense: "Ноћни аутобус"\n\nCategories:\n1. Groceries\n2. Food\n3. Transport');
    // Nothing about who asks: not their name, not their id.
    expect(JSON.stringify(asked[0]!.input)).not.toMatch(/Anna|"1"|user_id/);
  });

  it("reads an answer in the older shape too, and one with the model's thoughts before it", async () => {
    const old = setup({ AI: mind(() => ({ response: " 2 " })).AI });
    expect((await old.call(anna, "category_guess", ask)).body).toEqual({ result: { category: 1 } });
    const aloud = setup({ AI: mind(() => ({ choices: [{ message: { content: "<think>3 looks right, or 1?</think>\n1" } }] })).AI });
    expect((await aloud.call(anna, "category_guess", ask)).body).toEqual({ result: { category: 0 } });
  });

  it("has no guess, and no error for the app, when the model fails, says nothing, or isn't there", async () => {
    const lines: string[] = [];
    const log = vi.spyOn(console, "error").mockImplementation((line: string) => void lines.push(line));
    const failing = setup({ LOG_LEVEL: "info", AI: mind(() => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); }).AI });
    expect(await failing.call(anna, "category_guess", ask)).toMatchObject({ status: 200, body: { result: { category: null } } });
    const mute = setup({ LOG_LEVEL: "info", AI: mind(() => ({})).AI });
    expect(await mute.call(anna, "category_guess", ask)).toMatchObject({ status: 200, body: { result: { category: null } } });
    log.mockRestore();
    // Why there was none is in the log for us, without the title.
    expect(lines.map((line) => JSON.parse(line))).toMatchObject([
      { level: "warn", route: "think", error: expect.stringContaining("neurons") },
      { level: "warn", route: "think", error: expect.stringContaining("no answer") },
    ]);
    expect(lines.join("\n")).not.toContain("аутобус");

    const without = setup({ AI: undefined });
    expect(await without.call(anna, "category_guess", ask)).toMatchObject({ status: 200, body: { result: { category: null } } });
  });

  it("is for nobody without Telegram's signature, and refuses what is not a title and a list of names", async () => {
    const { asked, AI } = mind();
    const app = setup({ AI });
    expect((await app.call(null, "category_guess", ask)).status).toBe(401);
    expect(await app.call(anna, "category_guess", { ...ask, title: "" })).toMatchObject({ status: 400, body: { error: "bad_request", detail: "title" } });
    expect(await app.call(anna, "category_guess", { title: "Bus" })).toMatchObject({ status: 400, body: { error: "bad_request", detail: "categories" } });
    expect(asked).toEqual([]);
  });

  it("asks the database a handful of times, far from what one run may", async () => {
    const app = setup({ AI: mind().AI });
    await app.call(anna, "category_guess", ask);
    await app.settle();
    const before = app.asked();
    await app.call(anna, "category_guess", ask);
    await app.settle();
    // Who it is, the day's count, the user's pace and the count of this one; the rest is the bot looking for messages to send.
    expect(app.asked() - before).toBeLessThanOrEqual(8);
    expect(app.asked() - before).toBeLessThan(DB_CALLS_PER_RUN / 4);
  });
});

describe("a group and the link to it", () => {
  const [anna, vera] = [initData(1001, "Anna"), initData(1002, "Vera")];
  const inGroup = async (overrides: Partial<Env> = {}) => {
    const app = setup(overrides);
    const dan = (await app.call(anna, "person_save", { name: "Dan" })).body.result.id as string;
    await app.call(anna, "group_create", { id: "flat0001", name: "Flat", people: [dan] });
    await app.settle();
    telegram = [];
    return { app, dan };
  };
  const typed = (query = "") => ({ inline_query: { id: "77", from: { id: 1001, first_name: "Anna" }, query, offset: "", chat_type: "group" } });

  it("is offered where the bot's name is typed, with a picture that is there and a button that lets others in", async () => {
    const { app, dan } = await inGroup();
    const before = app.asked();
    expect((await app.webhook(typed())).status).toBe(200);
    // It is asked with every letter: who it is, their groups, the links they have, and once a new link.
    expect(app.asked() - before).toBeLessThanOrEqual(4 + 2);
    const [{ method, params }] = telegram as [{ method: string; params: Record<string, any> }];
    expect(method).toBe("answerInlineQuery");
    expect(params).toMatchObject({ inline_query_id: "77", is_personal: true, results: [{ type: "article", title: "Flat", description: "2 people" }, { type: "article", title: "Invite to Non Bank" }] });
    const { input_message_content: content, reply_markup: markup } = params.results[0];
    const picture = await app.fetch(new Request(content.link_preview_options.url));
    expect([picture.status, picture.headers.get("content-type")]).toEqual([200, "image/png"]);
    expect(sizeOf(await picture.arrayBuffer())).toEqual([1200, 630]);

    const token = /^https:\/\/t\.me\/test_bot\?startapp=j_(\w+)$/.exec(markup.inline_keyboard[0][0].url)![1]!;
    expect((await app.call(vera, "group_join", { token })).body.result).toMatchObject({ group: { name: "Flat" }, from: { id: "u1001", name: "Anna" }, which: [{ id: dan, name: "Dan" }] });
    expect((await app.call(vera, "group_join", { token, person: dan })).body.result).toMatchObject({ which: [], fresh: true });
    expect((await app.call(vera, "sync")).body.result.groups).toMatchObject([{ id: "flat0001", joined: ["u1001"] }]);
  });

  it("has no picture where the link leads nowhere, and no page at all", async () => {
    const { app } = await inGroup();
    const { token } = (await app.call(anna, "group_invite", { id: "flat0001" })).body.result as { token: string };
    const get = async (path: string, method = "GET") => { const res = await app.fetch(new Request(`https://non-bank.app${path}`, { method })); return [res.status, res.headers.get("content-type")]; };
    expect(await get(`/g/${token}/card.png`)).toEqual([200, "image/png"]);
    expect(await get(`/g/${token}/card.png`, "HEAD")).toEqual([200, "image/png"]);
    for (const path of ["/g/nothing-here/card.png", `/g/${token}`, `/g/${token}/card.png/card.png`]) expect((await get(path))[0], path).toBe(404);
    expect((await get(`/g/${token}/card.png`, "POST"))[0]).toBe(404);
    const off = setup({ TELEGRAM_BOT_TOKEN: undefined });
    expect((await off.fetch(new Request(`https://non-bank.app/g/${token}/card.png`))).status).toBe(404);
  });

  it("answers Telegram with a 200 even when the answer came too late, or something is wrong with us", async () => {
    const { app } = await inGroup({ LOG_LEVEL: "info" });
    const lines: string[] = [];
    const log = vi.spyOn(console, "error").mockImplementation((line: string) => void lines.push(line));
    answer = () => Response.json({ ok: false, error_code: 400, description: "Bad Request: query is too old and response timeout expired or query ID is invalid" }, { status: 400 });
    expect((await app.webhook(typed("fl"))).status).toBe(200);
    app.raw.exec("DROP TABLE group_people");
    expect((await app.webhook(typed("fla"))).status).toBe(200);
    log.mockRestore();
    expect(lines.map((line) => JSON.parse(line))).toMatchObject([{ level: "warn", route: "bot" }, { level: "error", route: "/tg/webhook", error: expect.stringContaining("group_people") }]);
  });
});

describe("a phone that tells of a payment with Apple Pay", () => {
  const anna = () => initData(5, "Anna");
  /** An address for Anna's phone, and what the phone sends there. */
  async function phone(overrides: Partial<Env> = {}) {
    const app = setup(overrides);
    const { body } = await app.call(anna(), "pay_link", { set: "on" });
    const { url } = body.result as { url: string };
    const tell = async (init: RequestInit = {}, more = "") => {
      const res = await app.fetch(new Request(`${url}${more}`, { method: "POST", ...init }));
      return [res.status, await res.text()] as const;
    };
    const json = (fields: unknown) => tell({ headers: { "content-type": "application/json" }, body: JSON.stringify(fields) });
    const kept = () => app.raw.prepare("SELECT shop, sum FROM purchases ORDER BY rowid").all().map((row) => Object.values(row as object).join(" | "));
    return { ...app, url, tell, json, kept };
  }

  it("is heard at the address its owner was given, and the bot writes of it at once", async () => {
    const app = await phone();
    expect(app.url).toMatch(/^https:\/\/non-bank\.app\/pay\/[0-9A-Za-z]{22}$/);
    expect(await app.json({ shop: "Maxi", sum: "RSD\u00a01,240.00" })).toEqual([200, "Non Bank has this payment."]);
    await app.settle();
    expect(telegram).toMatchObject([{ method: "sendMessage", params: { chat_id: 5, disable_notification: true, text: "💳 <b>Maxi</b>, RSD\u00a01,240.00\nIt’s with your expenses now." } }]);
    const { body } = await app.call(anna(), "sync");
    expect(body.result.purchases).toMatchObject([{ shop: "Maxi", sum: "RSD\u00a01,240.00", at: NOW }]);
  });

  it("is understood however it was put together", async () => {
    const app = await phone();
    const form = new FormData();
    form.set("Merchant", "Form");
    form.set("Amount", "€3.00");
    const ways: [RequestInit, string?][] = [
      // JSON, named by us; by Shortcuts' own names; with a number; without saying that it is JSON.
      [{ headers: { "content-type": "application/json" }, body: '{"shop":"One","sum":"€1.00"}' }],
      [{ headers: { "content-type": "application/json" }, body: '{"Card or Pass":"Visa 1234","Merchant":"Two","Amount":"€2.00"}' }],
      [{ method: "PUT", headers: { "content-type": "application/json" }, body: '{"shop":"Three","sum":3.5}' }],
      [{ headers: { "content-type": "text/plain" }, body: '{"shop":"Four","sum":"€4.00"}' }],
      // A form of either kind, lines of text, and the address itself.
      [{ body: form }],
      [{ body: new URLSearchParams({ shop: "Coded", sum: "€5.00" }) }],
      [{ headers: { "content-type": "text/plain" }, body: "Merchant: Text\nAmount: €6.00\nCard or Pass: Visa" }],
      [{ method: "GET" }, "?shop=Address&sum=%E2%82%AC7.00"],
    ];
    for (const [init, more] of ways) expect((await app.tell(init, more))[0], JSON.stringify(init)).toBe(200);
    expect(app.kept()).toEqual(["One | €1.00", "Two | €2.00", "Three | 3.5", "Four | €4.00", "Form | €3.00", "Coded | €5.00", "Text | €6.00", "Address | €7.00"]);
  });

  it("answers whoever tries it by hand in a line of their language", async () => {
    const app = await phone();
    const heard = async () => (await app.call(anna(), "pay_link")).body.result.heard;
    // Run by hand there is no payment: both are empty.
    for (const nothing of [{ shop: "", sum: "" }, { shop: null, sum: null }]) {
      expect(await app.json(nothing)).toEqual([200, "It works. Now pay for something in a shop, with the iPhone held to the terminal: it adds itself to Non Bank."]);
    }
    expect(await heard()).toBe("trial");
    const ru = { "accept-language": "ru-RU,ru;q=0.9" };
    // A step was left out: opened as a page, or sent with nothing in it, or too much of something else.
    for (const init of [{ method: "GET" }, {}, { body: "x".repeat(5000) }, { headers: { "content-type": "application/json" }, body: "[]" }] as RequestInit[]) {
      const [status, text] = await app.tell({ ...init, headers: { ...init.headers as Record<string, string>, ...ru } });
      expect([status, text]).toEqual([400, "Non Bank получил сообщение без магазина и суммы. Метод должен быть POST, тело запроса — JSON с двумя текстовыми полями: shop и sum. Если всё так и есть, проверьте настоящей оплатой на кассе."]);
    }
    expect(await heard()).toBe("bare");
    expect(app.kept()).toEqual([]);
    await app.settle();
    expect(telegram).toEqual([]);
  });

  it("is not taken for one when a chat only looks where the link leads", async () => {
    const app = await phone();
    expect((await app.tell({ method: "HEAD" }))[0]).toBe(200);
    expect(await app.tell({ method: "GET", headers: { "user-agent": "TelegramBot (like TwitterBot)" } })).toEqual([200, ""]);
    expect((await app.call(anna(), "pay_link")).body.result.heard).toBeNull();
  });

  it("finds nobody at an address that was changed or never was, and the address is in no log", async () => {
    const app = await phone({ LOG_LEVEL: "debug" } as Partial<Env>);
    const token = app.url.slice(-22);
    const lines: string[] = [];
    for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((...args) => { lines.push(args.map(String).join(" ")); });
    for (const set of ["off", "on"]) await app.call(anna(), "pay_link", { set });
    expect(await app.json({ shop: "Maxi", sum: "€1.00" })).toEqual([404, "This address doesn’t work any more. Copy the new one in Non Bank: Settings → Apple Pay."]);
    for (const path of ["/pay/short", `/pay/${"a".repeat(23)}`, `/pay/${"a".repeat(22)}/more`, "/pays", "/pay//"]) {
      expect((await app.fetch(new Request(`https://non-bank.app${path}`, { method: "POST", body: "{}" }))).status, path).toBe(404);
    }
    // The database is gone for a moment: said, and logged without the address.
    const real = app.env.DB.batch.bind(app.env.DB);
    app.env.DB.batch = async () => { throw new Error("D1 is away"); };
    const now = (await app.call(anna(), "pay_link")).body.result.url as string;
    const res = await app.fetch(new Request(now, { method: "POST", headers: { "content-type": "application/json" }, body: '{"shop":"Maxi","sum":"€1.00"}' }));
    expect([res.status, await res.text()]).toEqual([500, "Something went wrong. Try again in a minute."]);
    app.env.DB.batch = real;
    expect(lines.some((line) => line.includes("D1 is away"))).toBe(true);
    expect(lines.filter((line) => line.includes(token) || line.includes(now.slice(-22)) || line.includes("Maxi"))).toEqual([]);
    vi.restoreAllMocks();
  });

  it("comes from a shortcut that is the same for everybody as well: run by hand it is answered with a link to the app, and that is what it goes by", async () => {
    const app = setup({ LOG_LEVEL: "debug" } as Partial<Env>);
    const lines: string[] = [];
    for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((...args) => { lines.push(args.map(String).join(" ")); });
    const run = async (me: string, shop = "", sum = "", language = "ru-RU,ru;q=0.9") => {
      const res = await app.fetch(new Request("https://non-bank.app/pay", {
        method: "POST", headers: { "content-type": "application/json", "accept-language": language }, body: JSON.stringify({ me, shop, sum }),
      }));
      return [res.status, await res.text(), res.headers.get("content-type")] as const;
    };
    const [status, link, type] = await run("");
    expect([status, type]).toEqual([200, "text/plain; charset=utf-8"]);
    expect(link).toMatch(/^https:\/\/t\.me\/test_bot\?startapp=a_[0-9A-Za-z]{22}$/);
    const token = link.slice(-22);
    // Nobody has said yet that it is theirs.
    expect((await run(link, "Maxi", "€5.00")).slice(0, 2)).toEqual([404, "Этот iPhone не подключён к Non Bank. Нажмите ▶ в команде один раз."]);
    expect((await app.call(anna(), "pay_link", { set: "on", phone: token })).body.result).toMatchObject({ phone: "new", heard: null });
    expect((await app.call(anna(), "pay_link", { set: "on", phone: token, join: true })).body.result).toMatchObject({ phone: "mine", heard: "trial" });
    expect((await run(link, "Maxi", "€6.00")).slice(0, 2)).toEqual([200, "Эта оплата уже в Non Bank."]);
    await app.settle();
    expect(telegram).toMatchObject([{ method: "sendMessage", params: { chat_id: 5 } }]);
    expect((await app.call(anna(), "sync")).body.result.purchases).toMatchObject([{ shop: "Maxi", sum: "€6.00", at: NOW }]);
    // By hand once more: the same link, and so the same phone.
    expect((await run(link))[1]).toBe(link);
    // Not finished yet, opened as a page, or only looked at.
    const bare = [400, "Non Bank got a message with no shop and no sum in it. The method has to be POST and the request body JSON, with two text fields: shop and sum. If that’s how it is, try a real payment in a shop."];
    for (const init of [{ method: "POST", body: "{}" }, { method: "GET" }, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ me: link }) }]) {
      const res = await app.fetch(new Request("https://non-bank.app/pay/", init));
      expect([res.status, await res.text()]).toEqual(bare);
    }
    for (const init of [{ method: "HEAD" }, { headers: { "user-agent": "TelegramBot (like TwitterBot)" } }]) {
      const res = await app.fetch(new Request("https://non-bank.app/pay", init));
      expect([res.status, await res.text()]).toEqual([200, ""]);
    }
    expect(lines.filter((line) => line.includes(token) || line.includes("Maxi"))).toEqual([]);
    vi.restoreAllMocks();
  });

  it("is answered with a link only where that is to be opened: the shortcut tells one by the sign that every link has", () => {
    for (const [language, { phone: said }] of Object.entries(WEB_WORDS)) {
      for (const [name, text] of Object.entries(said)) expect(text, `${language}: ${name}`).not.toContain("://");
    }
  });

  it("can't be asked without end from one place, and is off where there is no bot", async () => {
    const app = await phone({ PER_IP_SHARE_PER_MINUTE_LIMIT: "3" } as Partial<Env>);
    const answers = [];
    for (let i = 0; i < 4; i += 1) answers.push(await app.json({ shop: `Shop ${i}`, sum: "€1.00" }));
    expect(answers.map(([status]) => status)).toEqual([200, 200, 200, 429]);
    expect(answers[3]![1]).toBe("Too many payments at once. Try again in a few minutes.");
    const off = setup({ TELEGRAM_BOT_TOKEN: undefined });
    for (const url of [app.url, "https://non-bank.app/pay"]) expect((await off.fetch(new Request(url, { method: "POST", body: "{}" }))).status).toBe(404);
  });
});
