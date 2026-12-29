import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { type Caller, SECRET, given } from "../../packages/server/test/access.fixture.ts";
import worker, { type Env } from "../src/index.ts";
import { testDatabase } from "./d1.ts";

const TOKEN = "123456:test-token";
const NOW = Date.UTC(2026, 11, 22, 12);

beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ["Date"] }); });
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** What Telegram signs the app in with. */
function initData(id: number): string {
  const fields: Record<string, string> = { user: JSON.stringify({ id, first_name: "Anna" }), auth_date: String(NOW / 1000 - 10), query_id: "AAE" };
  const text = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = createHmac("sha256", "WebAppData").update(TOKEN).digest();
  return new URLSearchParams({ ...fields, hash: createHmac("sha256", secret).update(text).digest("hex") }).toString();
}

/** The Worker with Anna's expenses at a link. */
async function setup(overrides: Partial<Env> = {}, filled = true) {
  const { d1, raw } = testDatabase();
  const env = { DB: d1, ENV: "test", LOG_LEVEL: "silent", TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_BOT_USERNAME: "test_bot", ...overrides } as unknown as Env;
  const ctx = { waitUntil: () => {} } as unknown as ExecutionContext;
  const fetch = (path: string, init: RequestInit = {}) => worker.fetch(new Request(`https://non-bank.app${path}`, init), env, ctx);
  const anna: Caller = {
    id: "u5",
    call: async (method, input = {}) => {
      const res = await fetch(`/v2/${method}`, { method: "POST", headers: { "content-type": "application/json", authorization: `tma ${initData(5)}` }, body: JSON.stringify(input) });
      const body = await res.json() as { result: unknown; error?: string };
      if (body.error) throw new Error(body.error);
      return body.result;
    },
  };
  if (filled) expect(await given(anna)).toBe(`https://non-bank.app/api/${SECRET}`);
  return { env, raw, anna, fetch, at: (path = "", init: RequestInit = {}) => fetch(`/api/${SECRET}${path}`, init) };
}

describe("the link the user's expenses are read by", () => {
  it("tells them as a text to whoever has it, and keeps the answer nowhere", async () => {
    const { at } = await setup();
    const res = await at();
    expect([res.status, res.headers.get("content-type"), res.headers.get("cache-control"), res.headers.get("x-robots-tag"), res.headers.get("referrer-policy")])
      .toEqual([200, "text/plain; charset=utf-8", "no-store", "noindex", "no-referrer"]);
    const text = await res.text();
    expect(text).toMatch(/^# My expenses in Non Bank\n/);
    expect(text).toContain("\n2026-12-22 09:05 | -12.50 EUR | Maxi | Groceries |\n");
    // Every address on it is one that is there.
    for (const [address] of text.matchAll(/https:\S+/g)) expect((await at(address.slice(`https://non-bank.app/api/${SECRET}`.length))).status, address).toBe(200);
    expect(await (await at("/spent/today")).text()).toBe("Spent today: €12.50\n");
    // The language is the one of whose expenses they are, not of who reads them.
    expect(await (await at("/spent/today", { headers: { "accept-language": "ru-RU,ru;q=0.9" } })).text()).toBe("Spent today: €12.50\n");
  });

  it("gives each what it asks for: a program data, a spreadsheet a table, somebody in a browser a page", async () => {
    const { at } = await setup();
    const json = await at("/expenses/month.json");
    expect([json.headers.get("content-type"), (await json.json() as { count: number }).count]).toEqual(["application/json; charset=utf-8", 5]);
    const csv = await at("/expenses/all.csv");
    expect([csv.headers.get("content-type"), (await csv.text()).split("\r\n")[0]]).toEqual(["text/csv; charset=utf-8", "date,type,title,category,amount,currency,main_amount,main_currency,total,paid_by,with,group,note"]);
    const page = await at("", { headers: { "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", accept: "text/html,*/*" } });
    expect([page.headers.get("content-type"), page.headers.get("content-security-policy")]).toEqual(["text/html; charset=utf-8", expect.stringContaining("default-src 'none'")]);
    expect(await page.text()).toContain("<h1>My expenses in Non Bank</h1>");
    // An AI's reader asks for a page too, and does better with a text.
    expect((await at("", { headers: { accept: "text/html,application/xhtml+xml", "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot" } })).headers.get("content-type")).toBe("text/plain; charset=utf-8");
    const some = await at(`/expenses/all?category=${encodeURIComponent("кот ёлкин")}`);
    expect(await some.text()).toContain("Кофе ещё");
  });

  it("only reads, and pages of other sites may read it too", async () => {
    const { at, fetch } = await setup();
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      const res = await at("/expenses/month", { method });
      expect([res.status, res.headers.get("allow"), await res.text()], method).toEqual([405, "GET, HEAD, OPTIONS", "This link is only for reading.\n"]);
    }
    const head = await at("", { method: "HEAD" });
    expect([head.status, await head.text()]).toEqual([200, ""]);
    expect((await fetch("/api/wrongwrongwrongwrongwr", { method: "HEAD" })).status).toBe(404);
    const asked = await at("/mcp", { method: "OPTIONS", headers: { origin: "https://ai.example", "access-control-request-method": "POST" } });
    expect([asked.status, asked.headers.get("access-control-allow-origin")]).toEqual([204, "*"]);
    expect(asked.headers.get("access-control-allow-headers")).toContain("mcp-protocol-version");
    expect((await at()).headers.get("access-control-allow-origin")).toBe("*");
  });

  it("shows nothing of them in a chat it is sent in", async () => {
    const { at, anna } = await setup();
    for (const agent of ["TelegramBot (like TwitterBot)", "WhatsApp/2.24", "facebookexternalhit/1.1 Facebot Twitterbot/1.0", "Mozilla/5.0 (compatible; Discordbot/2.0)", "Slackbot-LinkExpanding 1.0"]) {
      for (const path of ["", "/expenses/month", "/mcp"]) expect(await (await at(path, { headers: { "user-agent": agent } })).text(), agent).toBe("A private link of Non Bank\n");
    }
    expect((await anna.call("access_link")).readAt).toBe(0);
  });

  it("says what to do when there is nothing, in the language of who asks", async () => {
    const { fetch, at, anna } = await setup();
    for (const path of ["/api/wrongwrongwrongwrongwr", "/api/x", "/api/x/expenses/month", `/api/${SECRET.toLowerCase()}`]) {
      const res = await fetch(path, { headers: { "accept-language": "de-DE,de;q=0.9" } });
      expect([res.status, await res.text()], path).toEqual([404, "Hinter diesem Link gibt es nichts, oder nicht mehr. Der richtige steht in Non Bank: Einstellungen → KI und API.\n"]);
    }
    for (const path of ["/api", "/api/"]) {
      const res = await fetch(path);
      expect([res.status, await res.text()], path).toEqual([200, expect.stringContaining("The link for that is in the app: Settings → AI and API.")]);
    }
    expect((await at("/expenses/soon")).status).toBe(400);
    await anna.call("access_link", { set: "off" });
    expect((await at()).status).toBe(404);
    // What isn't ours is somebody else's.
    expect(await (await fetch("/apix")).text()).not.toContain("Non Bank: ");
  });

  it("is off where there is no bot", async () => {
    const { fetch } = await setup({ TELEGRAM_BOT_TOKEN: undefined } as Partial<Env>, false);
    expect((await fetch(`/api/${SECRET}`)).status).toBe(404);
  });

  it("is in no log when something breaks", async () => {
    const { env, at, fetch } = await setup({ LOG_LEVEL: "debug" } as Partial<Env>);
    const lines: string[] = [];
    for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((...args) => { lines.push(args.map(String).join(" ")); });
    env.DB.prepare = () => { throw new Error("D1 is away"); };
    const res = await at("/expenses/month?search=wine");
    expect([res.status, await res.text()]).toEqual([500, "Something went wrong here. Try again in a minute.\n"]);
    const connector = await fetch(`/api/${SECRET}/mcp`, { method: "POST", body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
    expect([connector.status, await connector.json()]).toMatchObject([500, { error: { code: -32603 } }]);
    expect(lines.map((line) => JSON.parse(line))).toMatchObject([{ route: "/api", error: "D1 is away" }, { route: "/api/mcp", error: "D1 is away" }]);
    expect(lines.filter((line) => line.includes(SECRET) || line.includes("wine"))).toEqual([]);
  });
});

describe("the connector for an AI service", () => {
  const post = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body),
  });

  it("is spoken to in one message at a time, by clients of today and of before", async () => {
    const { at } = await setup();
    const meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} };
    const modern = await at("/mcp", post(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "spent", arguments: { period: "today" }, _meta: meta } },
      { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "spent" },
    ));
    expect([modern.status, modern.headers.get("content-type")]).toEqual([200, "application/json; charset=utf-8"]);
    expect(await modern.json()).toEqual({ jsonrpc: "2.0", id: 1, result: { resultType: "complete", content: [{ type: "text", text: "Spent today: €12.50" }], isError: false } });
    const earlier = await at("/mcp", post({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "1" } } }));
    expect(await earlier.json()).toMatchObject({ id: 0, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } } });
    const told = await at("/mcp", post({ jsonrpc: "2.0", method: "notifications/initialized" }, { "mcp-protocol-version": "2025-06-18" }));
    expect([told.status, await told.text()]).toEqual([202, ""]);
  });

  it("is told apart by what it calls itself, in a message or in a header", async () => {
    const { at, anna } = await setup();
    const linked = async () => (await anna.call("access_link") as { linked: object }).linked;
    expect(await linked()).toEqual({});
    await at("/mcp", post({ jsonrpc: "2.0", id: 0, method: "tools/list" }, { "user-agent": "Claude-User" }));
    expect(await linked()).toEqual({ claude: NOW / 1000 });
    await at("/mcp", post({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "openai-mcp" } } }, { "user-agent": "python-httpx/0.28" }));
    expect(await linked()).toEqual({ claude: NOW / 1000, chatgpt: NOW / 1000 });
  });

  it("refuses what is no message, and what is no question", async () => {
    const { at, fetch } = await setup();
    for (const method of ["GET", "DELETE"]) {
      const res = await at("/mcp", { method });
      const says = "This link is for connecting an AI (MCP). To read the same in a browser, open it without /mcp at the end.\n";
      expect([res.status, res.headers.get("allow"), await res.text()], method).toEqual([405, "POST, OPTIONS", says]);
    }
    expect([(await at("/mcp", post("not json"))).status, (await at("/mcp", post(`"${"x".repeat(70_000)}"`))).status]).toEqual([400, 413]);
    expect(await (await at("/mcp", post({ id: 1 }))).json()).toMatchObject({ error: { code: -32600 } });
    expect((await fetch("/api/wrongwrongwrongwrongwr/mcp", post({ jsonrpc: "2.0", id: 1, method: "tools/list" }))).status).toBe(404);
  });
});
