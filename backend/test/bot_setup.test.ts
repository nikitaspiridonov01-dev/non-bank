import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// scripts/bot.mjs against a stand-in for the Bot API.

const SCRIPT = fileURLToPath(new URL("../scripts/bot.mjs", import.meta.url));
const TOKEN = `12345678:${"a".repeat(35)}`;

let server: Server;
let calls: { method: string; type: string; body: Buffer }[];
/** How many pictures the bot has, whether it answers in other chats, and what Telegram says no to, by the method. */
let pictures: number;
let inline: boolean;
let refused: Record<string, string>;
/** The names it answers to: the one from @BotFather, and one bought next to it. */
let names: string[];

beforeEach(async () => {
  calls = [];
  pictures = 0;
  inline = false;
  refused = {};
  names = ["test_bot"];
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const method = req.url!.replace(`/bot${TOKEN}/`, "");
    calls.push({ method, type: req.headers["content-type"] ?? "", body: Buffer.concat(chunks) });
    if (method === "setMySettings" && !(method in refused)) inline = true;
    const result = method === "getMe" ? { id: 12345678, username: "test_bot", has_main_web_app: true, supports_inline_queries: inline }
      : method === "getUserProfilePhotos" ? { total_count: pictures, photos: [] }
      : method === "getWebhookInfo" ? { url: "https://site.test/tg/webhook", pending_update_count: 0 }
      : method === "getChat" ? { id: 12345678, type: "private", active_usernames: names }
      : true;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(method in refused ? { ok: false, description: refused[method] } : { ok: true, result }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});
afterEach(() => new Promise((resolve) => server.close(resolve)));

const setup = async (...flags: string[]) => {
  const { stdout } = await promisify(execFile)("node", [SCRIPT, "setup", "https://site.test", ...flags], {
    env: { PATH: process.env.PATH, TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_WEBHOOK_SECRET: "s".repeat(32), TELEGRAM_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` },
  });
  return stdout;
};
const of = (method: string) => calls.filter((call) => call.method === method);
const sent = (method: string) => of(method).map(({ body }) => JSON.parse(body.toString()));

describe("setting the bot up", () => {
  it("tells Telegram where its updates go and what it says of itself in every language", async () => {
    expect(await setup()).toContain("@test_bot is set up for https://site.test");
    expect(sent("setWebhook")).toMatchObject([{ url: "https://site.test/tg/webhook", secret_token: "s".repeat(32) }]);
    expect(sent("setMyDescription").map(({ language_code: code = "" }) => code)).toEqual(["", "de", "es", "fr", "ru"]);
    // As long as Telegram takes them.
    expect(sent("setMyDescription").every(({ description }) => description.length <= 512)).toBe(true);
    expect(sent("setMyShortDescription").every(({ short_description: short }) => short.length <= 120)).toBe(true);
    // The commands Telegram lists next to the field for a message: the same ones in every language, each with a word on what it is for.
    expect(sent("setMyCommands").map(({ language_code: code = "" }) => code)).toEqual(["", "de", "es", "fr", "ru"]);
    for (const { commands } of sent("setMyCommands") as { commands: { command: string; description: string }[] }[]) {
      expect(commands.map(({ command }) => command)).toEqual(["start", "help", "stickers", "paysupport"]);
      expect(commands.every(({ description }) => description.length >= 3 && description.length <= 256)).toBe(true);
    }
    expect(sent("setChatMenuButton")).toEqual([{ menu_button: { type: "web_app", text: "Open", web_app: { url: "https://site.test/app/" } } }]);
  });

  it("gives it the icon of the app for a picture, once, and again when it is asked to", async () => {
    expect(await setup()).toContain("@test_bot has its picture");
    const [given] = of("setMyProfilePhoto");
    expect(given!.type).toMatch(/^multipart\/form-data; boundary=/);
    expect(given!.body.toString("latin1")).toContain('{"type":"static","photo":"attach://picture"}');
    expect(given!.body.includes(readFileSync(new URL("../scripts/bot.jpg", import.meta.url)))).toBe(true);

    pictures = 1;
    calls = [];
    expect(await setup()).not.toContain("has its picture");
    expect(of("setMyProfilePhoto")).toEqual([]);
    await setup("--photo");
    expect(of("setMyProfilePhoto")).toHaveLength(1);
  });

  it("lets it answer in any chat, and says who else can when Telegram doesn't take that from here", async () => {
    const done = await setup();
    expect(done).not.toContain("::warning::");
    expect(done).toContain("In other chats it offers its user's groups to invite to.");
    expect(sent("setMySettings")).toEqual([{ supports_inline_queries: true, inline_query_placeholder: "Invite friends to a group" }]);
    expect(sent("setWebhook")[0]!.allowed_updates).toContain("inline_query");
    refused = { setMySettings: "Not Found: method not found" };
    inline = false;
    const said = await setup();
    expect(said).toContain("In other chats it doesn't answer: send /setinline to @BotFather");
    expect(said).toContain("::warning::The bot doesn't answer in other chats yet: send /setinline to @BotFather. setMySettings: Not Found: method not found");
    expect(said).toContain("@test_bot is set up for https://site.test");
  });

  it("says which other names the bot answers to, and only when it has them", async () => {
    expect(await setup()).not.toContain("as well");
    names = ["test", "test_bot"];
    expect(await setup()).toContain("It answers to @test, @test_bot as well.");
    // A Telegram that doesn't tell is no reason to stop.
    refused = { getChat: "Bad Request: chat not found" };
    expect(await setup()).toContain("@test_bot is set up for https://site.test");
  });

  it("goes on without a picture that Telegram doesn't take, and says so", async () => {
    refused = { setMyProfilePhoto: "Bad Request: PHOTO_INVALID" };
    const said = await setup();
    expect(said).toContain("::warning::The bot's picture is not set. setMyProfilePhoto: Bad Request: PHOTO_INVALID");
    expect(said).toContain("@test_bot is set up for https://site.test");
    expect(said).not.toContain(TOKEN);
  });
});
