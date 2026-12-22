import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import worker, { type Env } from "../src/index.ts";
import { verifyInitData } from "../src/telegram.ts";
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
  const { d1, raw } = testDatabase();
  const env = {
    DB: d1, ENV: "test", LOG_LEVEL: "silent", PER_DEVICE_DAILY_LIMIT: "2", APP_ATTEST_REQUIRED: "1",
    TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_BOT_USERNAME: "test_bot", TELEGRAM_WEBHOOK_SECRET: WEBHOOK,
    TELEGRAM_OWNER_IDS: "1, 7", ...overrides,
  } as unknown as Env;
  const background: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => background.push(p) } as unknown as ExecutionContext;
  return {
    env, raw,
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

beforeEach(() => {
  vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
  telegram = [];
  answer = () => Response.json({ ok: true, result: { message_id: 1 } });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const [, token, method] = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url) ?? [];
    if (token !== TOKEN || !method) throw new Error(`unexpected request to ${url}`);
    telegram.push({ method, params: JSON.parse(init.body as string) });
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

describe("the bot", () => {
  const start = { message: { from: { id: 7, first_name: "Vera" }, chat: { id: 7, type: "private" }, text: "/start" } };

  it("answers /start and remembers it may write", async () => {
    const app = setup();
    expect((await app.webhook(start)).status).toBe(200);
    expect(telegram[0]).toMatchObject({ method: "sendMessage", params: { chat_id: 7 } });
    expect(app.raw.prepare("SELECT id, can_write FROM users").all()).toEqual([{ id: 7, can_write: 1 }]);
  });

  it("gives statistics to the owners only", async () => {
    const app = setup();
    await app.webhook({ message: { ...start.message, text: "/stats" } });
    expect(telegram[0]!.params.text).toContain("Users: 1");
    telegram.length = 0;
    await app.webhook({ message: { from: { id: 8, first_name: "Goran" }, chat: { id: 8, type: "private" }, text: "/stats" } });
    expect(telegram).toEqual([]);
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
    return { app, friend, ...invite, page, pay };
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
