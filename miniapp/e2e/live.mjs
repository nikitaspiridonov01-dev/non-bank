// The built app against a local Worker with its own database, inside a
// stand-in for Telegram: npm run build && npm run e2e:live. Needs the
// dependencies of backend/ as well.

import { execFileSync, spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { catStickers } from "../../packages/core/src/stickers/index.ts";
import { becomes, before, debtsOf, finish, open, ownClipboard, run, same, toasted } from "./browser.mjs";
import { signedIn, standIn } from "./telegram.mjs";

const TOKEN = "123456:local-test-token";
const PORT = 8822;
const BOT_API_PORT = 8823;
const INDEX_PORT = 8824;
/** What opens the index of transfers: only the server is to know it. */
const INDEX_KEY = "a-key-only-for-this-local-test-000";
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const BACKEND = fileURLToPath(new URL("../../backend/", import.meta.url));

// The Bot API: a stand-in that remembers what the bot was asked to send.

/** @type {{ method: string, params: Record<string, any> }[]} */
const botCalls = [];
/** The sets of stickers the bot has made: how many stickers each has, by its name. */
const stickerSets = new Map();
/** Whom the bot may not write to yet, by their id: Telegram makes no set for such a one, and says so once. */
const strangers = new Set();
/** What Telegram refuses about stickers, in its own words. Nothing for what it does. */
const refusal = (method, params) => {
  if (method === "getStickerSet" && !stickerSets.has(params.name)) return "Bad Request: STICKERSET_INVALID";
  if (method === "createNewStickerSet" && strangers.delete(String(params.user_id))) return "Bad Request: PEER_ID_INVALID";
  return null;
};
/** A picture Telegram keeps for the bot: the smallest there is, one grey dot. */
const PICTURE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==", "base64");
const botApi = createServer(async (req, res) => {
  // A file is fetched from an address of its own.
  const [, owner, path] = /^\/file\/bot([^/]+)\/(.+)$/.exec(req.url ?? "") ?? [];
  if (path !== undefined) {
    const there = owner === TOKEN && path === "photos/receipt.png";
    res.writeHead(there ? 200 : 404, { "content-type": "application/octet-stream" });
    return res.end(there ? PICTURE : "Not Found");
  }
  const [, token, method] = /^\/bot([^/]+)\/(\w+)$/.exec(req.url ?? "") ?? [];
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const type = req.headers["content-type"] ?? "";
  const sent = new Request("http://bot.test/", { method: "POST", headers: { "content-type": type }, body: Buffer.concat(chunks) });
  let params = {};
  if (type.startsWith("multipart/form-data")) {
    // A call with a file in it comes as a form.
    for (const [key, value] of await sent.formData()) {
      params[key] = typeof value === "string" ? value : { name: value.name, type: value.type, text: await value.text() };
    }
  } else {
    params = await sent.json();
  }
  const ok = token === TOKEN && Boolean(method);
  if (ok) botCalls.push({ method, params });
  const refused = ok ? refusal(method, params) : null;
  if (refused) {
    res.writeHead(400, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: false, error_code: 400, description: refused }));
  }
  if (ok && method === "createNewStickerSet") stickerSets.set(params.name, JSON.parse(params.stickers).length);
  res.writeHead(ok ? 200 : 404, { "content-type": "application/json" });
  const result = method === "getFile" ? { file_id: params.file_id, file_size: PICTURE.length, file_path: "photos/receipt.png" }
    // A set of stickers, as far as the bot looks into one: that it is there, and the files in it.
    : method === "getStickerSet" ? { name: params.name, stickers: Array.from({ length: stickerSets.get(params.name) }, (_, at) => ({ file_id: `${params.name}#${at}` })) }
    // A payment form is a link of Telegram's own.
    : method === "createInvoiceLink" ? `https://t.me/$form${botCalls.filter((call) => call.method === method).length}`
    // A message left for someone to send has an id they find it by.
    : method === "savePreparedInlineMessage" ? { id: `ready${botCalls.length}`, expiration_date: 0 }
    : { message_id: botCalls.length };
  res.end(JSON.stringify(ok ? { ok: true, result } : { ok: false, description: "Not Found" }));
});
await new Promise((resolve) => botApi.listen(BOT_API_PORT, "127.0.0.1", resolve));
const documents = (chat) => botCalls.filter(({ method, params }) => method === "sendDocument" && params.chat_id === String(chat)).map(({ params }) => params);

// The index of transfers the server asks: about one address, on three networks, each with an answer of its own kind.

const WATCHED = "0x3333333333333333333333333333333333333333";
/** And one of Solana, with where it keeps its dollars: made up, nobody has a key to it. */
const [SOLANA, PURSE, DOLLARS] = ["5mg1LQUQjrqp5GN7dT5L98ZbdWhbR5GJtzKz1fMjSTjZ", "AaZjPmYu6r8XwzHXcMhnpPM4on5pK8mMY5NWxM7My2j1", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"];
/** @type {{ url: string, key: string, body: string }[]} */
const indexCalls = [];
const index = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  indexCalls.push({ url: req.url ?? "", key: req.headers.authorization ?? "", body });
  const say = (status, said) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(said));
  };
  // One the key doesn't open, and one that has a bad day.
  if (req.url === "/polygon") return say(403, { jsonrpc: "2.0", id: 1, error: { code: -32600, message: "MATIC_MAINNET is not enabled for this app." } });
  if (req.url === "/solana") {
    // A list of whole transactions, the wallet's own or that of the place where its dollars are: in one it paid somebody, in the other dollars came.
    const [{ id, params: [account] }] = JSON.parse(body);
    const purses = (theirs, own) => [["J5friend", theirs], [SOLANA, own]].map(([owner, amount], i) => ({ accountIndex: i + 1, owner, mint: DOLLARS, uiTokenAmount: { amount: String(amount), decimals: 6 } }));
    const [paid, came] = [
      { keys: [SOLANA, "7Cafe"], fee: 5000, before: [900_000_000, 0], after: [649_995_000, 250_000_000] },
      { keys: ["J5friend", "J5purse", PURSE], fee: 5000, before: [9e9, 2_039_280, 2_039_280], after: [9e9 - 5000, 2_039_280, 2_039_280], tokens: [purses(80_000_000, 0), purses(0, 80_000_000)] },
    ].map(({ keys, fee, before, after, tokens = [[], []] }, i) => ({
      blockTime: Math.floor(Date.now() / 1000) - (i + 1) * 86_400, slot: 9 - i, version: 0,
      transaction: { signatures: [String(i + 1).repeat(88)], message: { accountKeys: keys, instructions: [] } },
      meta: { err: null, fee, preBalances: before, postBalances: after, preTokenBalances: tokens[0], postTokenBalances: tokens[1], loadedAddresses: { writable: [], readonly: [] } },
    }));
    return say(200, [{ jsonrpc: "2.0", id, result: { data: account === SOLANA ? [paid] : account === PURSE ? [came] : [], paginationToken: null } }]);
  }
  if (req.url !== "/base") return say(500, { error: "out of order" });
  const dollars = (n, days, from, to, amount) => ({
    hash: `0x${String(n).repeat(64)}`, uniqueId: `0x${String(n).repeat(64)}:log:${n}`, category: "erc20", from, to, value: amount,
    rawContract: { value: `0x${(amount * 1e6).toString(16)}`, address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", decimal: "0x6" }, metadata: { blockTimestamp: new Date(Date.now() - days * 86_400_000).toISOString() },
  });
  const [came, left] = [[dollars(1, 3, `0x${"4".repeat(40)}`, WATCHED, 200)], [dollars(2, 2, WATCHED, `0x${"5".repeat(40)}`, 50)]];
  say(200, JSON.parse(body).map(({ id, params: [{ toAddress }] }) => ({ jsonrpc: "2.0", id, result: { transfers: toAddress ? came : left } })));
});
await new Promise((resolve) => index.listen(INDEX_PORT, "127.0.0.1", resolve));

// The Worker

const folder = mkdtempSync(join(tmpdir(), "nonbank-e2e-"));
// The app as it was built, but for the time its opening picture is there to be looked at: every one of these checks opens the app, some more than once.
cpSync(DIST, join(folder, "site"), { recursive: true });
const first = join(folder, "site/app/index.html");
writeFileSync(first, readFileSync(first, "utf8").replace(/data-least="\d+"/, 'data-least="0"'));
const config = join(folder, "wrangler.toml");
writeFileSync(config, `
name = "nonbank-e2e"
main = "${BACKEND}src/index.ts"
compatibility_date = "2024-12-01"
compatibility_flags = ["nodejs_compat"]
[[d1_databases]]
binding = "DB"
database_name = "e2e"
database_id = "00000000-0000-0000-0000-000000000000"
migrations_dir = "${BACKEND}migrations"
[assets]
directory = "${join(folder, "site")}"
[vars]
ENV = "e2e"
PER_DEVICE_DAILY_LIMIT = "60"
LOG_LEVEL = "error"
TELEGRAM_BOT_TOKEN = "${TOKEN}"
TELEGRAM_BOT_USERNAME = "test_bot"
TELEGRAM_WEBHOOK_SECRET = "a-secret-only-for-this-local-test-00"
TELEGRAM_API_URL = "http://127.0.0.1:${BOT_API_PORT}"
ALCHEMY_KEY = "${INDEX_KEY}"
ALCHEMY_URL = "http://127.0.0.1:${INDEX_PORT}"
`);
const wrangler = [join(BACKEND, "node_modules/wrangler/bin/wrangler.js")];
const options = { cwd: BACKEND, env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"] };
execFileSync("node", [...wrangler, "d1", "migrations", "apply", "e2e", "--local", "--config", config, "--persist-to", folder], options);
const worker = spawn("node", [...wrangler, "dev", "--config", config, "--persist-to", folder, "--port", String(PORT), "--ip", "127.0.0.1"], { ...options, detached: true });
let output = "";
for (const stream of [worker.stdout, worker.stderr]) stream.on("data", (data) => { output += data; });
const stop = () => {
  botApi.close();
  index.close();
  try { process.kill(-worker.pid); } catch { /* already gone */ }
};
process.on("exit", stop);

const site = `http://127.0.0.1:${PORT}`;
const url = `${site}/app/`;
for (let i = 0; ; i++) {
  if (await fetch(`${site}/v1/health`).then((r) => r.ok, () => false)) break;
  if (i > 120) throw new Error(`The Worker didn't start:\n${output}`);
  await new Promise((resolve) => setTimeout(resolve, 250));
}

/** A person of a check by their number in Telegram. The server keeps whom it has met: when the check is run once more, it is somebody else. */
const who = (id) => id + 10_000 * before();
/** Who of them has a username in Telegram: most have none here, as many have none there. */
const USERNAMES = { 5201: "alex_nb" };
/** The app opened by someone in Telegram; with `phone`, in Telegram on that kind of phone. */
const enter = (id, first_name, start, onCall, onRates = (route) => route.abort(), phone = undefined) => open(url, {
  before: async (page) => {
    if (onCall) await page.route("**/v2/**", onCall);
    await page.route("https://telegram.org/**", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
    await page.route(/^https:\/\/currency-backend\./, onRates);
    await page.addInitScript(standIn, { ...signedIn(TOKEN, { id: who(id), first_name, language_code: "en", ...(USERNAMES[id] && { username: USERNAMES[id] }) }, start), phone });
  },
});
/** The market's rates as CC gives them, a few of them: a dollar is 1.36141 Gram. */
const someRates = (route) => route.fulfill({
  contentType: "application/json", headers: { "access-control-allow-origin": "*" },
  body: JSON.stringify({ base: "USD", updated_at: new Date().toISOString(), rates: { USD: 1, EUR: 0.9, GRAM: 1.36141 } }),
});
const calls = (page) => page.evaluate(() => window.telegramCalls);
/**
 * Sends the split on the page in Telegram: the app shows the choice of a chat
 * for the message the bot has made ready. Where its button leads, and its
 * picture.
 */
const send = async (page) => {
  const before = (await calls(page)).filter(([name]) => name === "shareMessage").length;
  await page.getByRole("button", { name: "Send in Telegram" }).click();
  await page.waitForFunction((n) => window.telegramCalls.filter(([name]) => name === "shareMessage").length > n, before);
  const [, id] = (await calls(page)).findLast(([name]) => name === "shareMessage");
  const { result } = botCalls[Number(id.replace("ready", "")) - 1].params;
  return {
    start: new URL(result.reply_markup.inline_keyboard[0][0].url).searchParams.get("startapp"), text: result.input_message_content.message_text,
    picture: result.input_message_content.link_preview_options.url,
  };
};
/** A line of the settings by its title. */
const setting = (page, title) => page.locator(".settings .row", { has: page.getByText(title, { exact: true }) });
const text = (locator) => async () => (await locator.innerText()).replace(/\s+/g, " ").trim();
/** The step in front: the one before it waits under it on the page. */
const step = (page) => page.locator(".flow").last().locator(":scope > .layer:not([inert])");
/** What the server has for somebody, asked by hand: the setting they have for each of their groups, and each split with the group a hand has put it into. */
const onServer = (who) => () => who.evaluate(async () => {
  const response = await fetch("/v2/sync", {
    method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: "{}",
  });
  const { result } = await response.json();
  const names = Object.fromEntries((result.groups ?? []).map(({ id, name }) => [id, name]));
  return [(result.groups ?? []).map(({ name, rule }) => `${name}: ${rule}`).sort(), result.splits.map(({ title, group }) => `${title}: ${group ? names[group] ?? "a group unknown" : "no group"}`).sort()];
});
/** The sheet a receipt is asked for on, at the bottom of the expense. */
const scanner = (page) => page.locator(".sheet", { has: page.locator(".scan-sheet") });
/** A way of sharing: its scene is brought to the middle of the expense by its dot, and a tap on it there begins its steps. */
const way = async (page, name) => {
  await page.locator(".compose .scenes-dots").getByRole("tab", { name, exact: true }).click();
  await page.locator(".compose .way-name", { hasText: name }).waitFor();
  await page.locator(".compose .scenes-slide.on .who").click();
};
/** A friend typed in on the screen that is theirs, once it is open; it goes when they are added. */
const befriend = async (page, name) => {
  await page.locator("#new-person").fill(name);
  await page.locator(".newfriend-form .button").click();
  await page.locator(".newfriend").waitFor({ state: "detached" });
};
/** A first split with a friend who is typed in on the way: evenly, paid by the user. It begins where a newcomer's page says to. */
const split = async (page, friend, amount, title) => {
  await page.locator(".starts .row", { hasText: "Split a bill" }).click();
  await way(page, "Split evenly");
  // With nobody to pick yet the way to a friend is a row of its own; later it is a line over the list.
  await step(page).locator(".add-friend, .row:has(.add-friend-tile)").first().click();
  await befriend(page, friend);
  await step(page).locator(".roster .row.on", { hasText: friend }).waitFor();
  await step(page).locator(".step-foot .button").click();
  await step(page).locator(".roster .row", { hasText: "You" }).click();
  await page.locator(".flow").waitFor({ state: "detached" });
  await page.keyboard.type(amount);
  await page.locator(".compose-title").click();
  await page.locator("#expense-title").fill(title);
  await page.getByRole("button", { name: "Done" }).click();
  await page.locator(".sheet").waitFor({ state: "detached" });
  await page.locator(".compose .keypad-done").click();
  // It has slid away before anything else is done: the next expense opened would be a second one on the page.
  await page.locator(".compose").waitFor({ state: "detached" });
};

await run({
  "two people split a taxi and settle it": async () => {
    const alex = await enter(5001, "Alex");
    await split(alex, "Dan", "48.50", "Taxi");
    await becomes(debtsOf(alex), ["Dan You $24.25"], "the split is saved");

    const names = (await calls(alex)).map(([name]) => name);
    for (const name of ["ready", "disableVerticalSwipes", "back.show", "enableClosingConfirmation"]) same(names.includes(name), true, name);
    same((await calls(alex)).find(([name]) => name === "setHeaderColor"), ["setHeaderColor", "#cfbdf5"], "the header is lavender");

    // Dan is only a name so far: the card says so over the button that sends it to him.
    await becomes(text(alex.locator(".send-note > span")), "Dan can’t see this yet", "who it waits for");
    const { start, picture, text: line } = await send(alex);
    same(line, "“Taxi” is split in Non Bank. Open it to see your share.", "the line it comes to the chat with");
    // Telegram asks for the picture itself, from where the link leads.
    const drawn = await fetch(picture);
    same([drawn.status, drawn.headers.get("content-type")], [200, "image/png"], "the picture over it");
    same([...new Uint8Array(await drawn.arrayBuffer())].slice(16, 24), [0, 0, 4, 176, 0, 0, 2, 118], "1200 by 630");

    // There is nobody but Dan it could be for: the app says who he is here, and doesn't ask.
    const dan = await enter(5004, "Dan", start);
    await becomes(text(dan.locator(".invite-page h2")), "Here you’re Dan", "he is taken for who he is");
    await becomes(text(dan.locator(".split-head h1")), "Taxi", "and the split opens by itself");
    await becomes(debtsOf(dan), ["You Alex $24.25"], "Dan sees what he owes");
    same((await calls(dan)).some(([name]) => name === "requestWriteAccess"), true, "the bot asked to write");
    await dan.evaluate(() => window.telegramBack());
    await dan.locator(".home-page .row", { hasText: "Alex" }).first().click();
    await dan.getByRole("button", { name: "Settle up" }).click();
    await dan.waitForTimeout(1400);
    await dan.locator(".coin").focus();
    await dan.keyboard.press("Enter");
    await becomes(text(dan.locator(".friend-head")), "You’re all square", "Dan paid");
    // His screen shows it at once; the server has it when the app says so.
    await toasted(dan, "You paid Alex back");

    await alex.evaluate(() => window.telegramBack());
    await alex.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(text(alex.locator(".hero-head h1").first()), "All square", "Alex sees it without reopening");
    same([...alex.errors, ...dan.errors], [], "errors");
  },

  "a link that reached somebody else is given back by them, and still works for the one it is for": async () => {
    const alex = await enter(5271, "Alex");
    await split(alex, "Dan", "48.50", "Taxi");
    await becomes(debtsOf(alex), ["Dan You $24.25"], "the split is saved");
    const { start } = await send(alex);

    // Passed on in a chat, it is opened by Vera: she is taken for Dan, and says that she isn't.
    const vera = await enter(5273, "Vera", start);
    await vera.locator(".invite-page").getByRole("button", { name: "That’s not me" }).click();
    await becomes(text(vera.locator(".empty h2")), "Then this split isn’t yours", "it is taken back at once");
    same(await text(vera.locator(".empty p"))(), "The link was for Dan. The split is off your list.", "and she is told whose it was");
    // Opened once more on her phone, the link asks: this phone has said that it isn't Dan's.
    await vera.reload();
    await becomes(async () => [await text(vera.locator(".invite-page h2"))(), await vera.locator(".invite-cat").count()], ["Which one are you?", 1], "not taken for him a second time");
    await vera.evaluate(() => window.telegramBack());
    same(await vera.locator(".seesaw-seat").count(), 0, "and nothing of it is hers");

    // The one it is for comes later, by the same link.
    const dan = await enter(5274, "Dan", start);
    await becomes(text(dan.locator(".split-head h1")), "Taxi", "the split, in his app");
    await becomes(debtsOf(dan), ["You Alex $24.25"], "with what he owes");
    await alex.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(() => alex.locator(".send-card").count(), 0, "Alex has nobody left to send it to");
    same(await debtsOf(alex)(), ["Dan You $24.25"], "and it is Dan who owes");
    same([...alex.errors, ...vera.errors, ...dan.errors], [], "errors");
  },

  "a split goes as a plain link where Telegram can't show the message with its picture, and nowhere when the choice of a chat is closed": async () => {
    const alex = await enter(7101, "Alex");
    await split(alex, "Dan", "48.50", "Taxi");
    const links = async () => (await calls(alex)).filter(([name]) => name === "openTelegramLink").map(([, link]) => new URL(link));
    const says = (what) => alex.evaluate((error) => { window.telegramShares = error; }, what);
    await says("USER_DECLINED");
    const { start } = await send(alex);
    // One more time, and it is the first that would have come by now.
    await says("UNSUPPORTED");
    await send(alex);
    await becomes(async () => (await links()).length, 1, "only the one that couldn't be shown");
    const [link] = await links();
    same([link.origin + link.pathname, link.searchParams.get("url"), link.searchParams.get("text")],
      ["https://t.me/share/url", `https://t.me/test_bot?startapp=${start}`, "“Taxi” is split in Non Bank. Open it to see your share."], "the same link, with the same words next to it");
    same(alex.errors, [], "errors");
  },

  "friends come into a group by one link, sent from its page or by the bot in any chat, and land on its page": async () => {
    const alex = await enter(5301, "Alex");
    await split(alex, "Dan", "48.50", "Taxi");
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".layer.split").waitFor({ state: "detached" });
    await alex.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    await alex.locator(".group-add").click();
    await alex.locator("#group-name").fill("Trip");
    await alex.locator(".layer.group .roster .row", { hasText: "Dan" }).click();
    await alex.locator(".layer.group .footer .button").click();
    const page = (who) => who.locator(".layer:has(.group-scene)").last();
    const people = (who) => () => page(who).locator(".section").first().locator(".row:not(.group-me)").evaluateAll((rows) => rows.map((row) => row.innerText.replace(/\s+/g, " ").trim()));
    await page(alex).getByRole("button", { name: "Add an earlier split" }).click();
    await alex.getByRole("button", { name: "Add 1 split" }).click();
    await becomes(people(alex), ["Dan owes you $24.25"], "what was shared before is in it");

    // The bot makes the message ready, with a picture that Telegram asks our server for.
    await alex.getByRole("button", { name: "Invite" }).click();
    await becomes(async () => (await calls(alex)).filter(([name]) => name === "shareMessage").length, 1, "the choice of a chat");
    const [, ready] = (await calls(alex)).findLast(([name]) => name === "shareMessage");
    const { user_id, result, ...where } = botCalls[Number(ready.replace("ready", "")) - 1].params;
    const [[button]] = result.reply_markup.inline_keyboard;
    same([user_id, where, result.input_message_content.message_text, button.text], [who(5301), { allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true }, "“Trip” in Non Bank: what we share, and who owes whom.", "Join the group"], "for people and groups");
    const drawn = await fetch(result.input_message_content.link_preview_options.url);
    same([drawn.status, drawn.headers.get("content-type"), [...new Uint8Array(await drawn.arrayBuffer())].slice(16, 24)], [200, "image/png", [0, 0, 4, 176, 0, 0, 2, 118]], "the picture over it, 1200 by 630");
    const start = new URL(button.url).searchParams.get("startapp");
    same(/^j_\w{22}$/.test(start), true, "its button opens the app on the group");

    // Called by its name in a chat, the bot offers the same group with the same link.
    const typed = await fetch(`${site}/tg/webhook`, {
      method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "a-secret-only-for-this-local-test-00" },
      body: JSON.stringify({ update_id: 1, inline_query: { id: "typed-1", from: { id: who(5301), first_name: "Alex", language_code: "en" }, query: "", offset: "" } }),
    });
    same(typed.status, 200, "the bot took what was typed");
    const { results } = botCalls.findLast(({ method, params }) => method === "answerInlineQuery" && params.inline_query_id === "typed-1").params;
    same(results.map((one) => [one.title, one.description, new URL(one.reply_markup.inline_keyboard[0][0].url).searchParams.get("startapp")]),
      [["Trip", "2 people", start], ["Invite to Non Bank", "To the app itself, not to a group", "home"]], "what it offers");
    // The small pictures of that list are files next to the app, and so is the one over an invitation to it.
    const pictureOf = (one) => one.input_message_content.link_preview_options.url;
    for (const address of [...results.map((one) => one.thumbnail_url), pictureOf(results[1])]) {
      const file = await fetch(address);
      same([file.status, file.headers.get("content-type")], [200, "image/png"], address);
    }

    // Dan is only a name so far: he is asked, for a whole chat has the link.
    const dan = await enter(5304, "Dan", start);
    await becomes(text(dan.locator(".invite-page h2")), "Are you Dan?", "whether it is him");
    await dan.getByRole("button", { name: "I’m Dan" }).click();
    await becomes(people(dan), ["Alex you owe $24.25"], "the group, with what he owes in it");
    await becomes(async () => (await calls(dan)).some(([name]) => name === "requestWriteAccess"), true, "and the bot asks to write");
    // Mila is nobody they know. Now no name is left to ask for: she is in at once, with everyone of it for friends.
    const mila = await enter(5303, "Mila", start);
    await toasted(mila, "You’re in · 2 new friends");
    await becomes(async () => (await people(mila)()).sort(), ["Alex settled up", "Dan settled up"], "the group");
    await mila.evaluate(() => window.telegramBack());
    const first = mila.locator(".home-page .section").first();
    await becomes(async () => [await text(first.locator(".group-tile"))(), (await first.locator(".list .row .row-title").allInnerTexts()).sort()], ["Trip All square", ["Alex", "Dan"]], "and her first page begins with the group and them, not with how to begin");
    same(await mila.locator(".home-page .section").nth(1).locator(".starts").count(), 1, "which stands under it");

    await alex.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(async () => (await people(alex)()).sort(), ["Dan owes you $24.25", "Mila settled up"], "Alex has both of them in it, and it is Dan who owes");

    // The app makes the same invitation from its settings.
    await alex.evaluate(() => window.telegramBack());
    await page(alex).waitFor({ state: "detached" });
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".friends-page").waitFor({ state: "detached" });
    await alex.getByRole("button", { name: "Settings" }).click();
    await setting(alex, "Share Non Bank").click();
    await becomes(async () => (await calls(alex)).filter(([name]) => name === "shareMessage").length, 2, "the choice of a chat for the app itself");
    const [, invitation] = (await calls(alex)).findLast(([name]) => name === "shareMessage");
    const { params: sent } = botCalls[Number(invitation.replace("ready", "")) - 1];
    same([sent.result.reply_markup, pictureOf(sent.result)], [results[1].reply_markup, pictureOf(results[1])], "the one the bot offers");
    same([alex.errors, dan.errors, mila.errors], [[], [], []], "errors");
  },

  // The setting is the group's, one for everyone in it, and the server keeps it with the group; which group a split stands in is worked out by the app.
  // The statements behind it, and the one that leaves word for the others with the bot, are tried here on the real database, which reads SQL more
  // strictly than the SQLite of the other tests.
  "a group takes the splits of its people by the setting it has, kept on the server and one for everyone in it: the ones before, each new one, for the friend who comes into it, and for both when either of them sets another": async () => {
    const alex = await enter(5351, "Alex");
    await split(alex, "Dan", "48.50", "Taxi");
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".layer.split").waitFor({ state: "detached" });
    await alex.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    await alex.locator(".group-add").click();
    await alex.locator("#group-name").fill("Flat");
    await alex.locator(".layer.group .roster .row", { hasText: "Dan" }).click();
    await alex.locator(".layer.group .footer .button").click();
    const page = (who) => who.locator(".layer:has(.group-scene)").last();
    /** What the page of the group lists as shared in it. */
    const shared = (who) => async () => (await page(who).locator(".section").nth(1).locator(".row .row-title").allInnerTexts()).sort();
    await becomes(onServer(alex), [["Flat: marked"], ["Taxi: no group"]], "the group takes nothing by itself yet, and what they shared is of no group");

    // Between two people one setting takes anything: with it, what they shared before is in the group. Nothing of that is written into the split:
    // the server keeps the setting, and the app works out the rest.
    await page(alex).locator(".group-rule").click();
    same(await alex.locator(".group-rules .row-title").allInnerTexts(), ["Off", "Splits with Dan"], "the settings to choose from");
    await alex.locator(".group-rules [data-rule=exact]").click();
    await becomes(text(alex.locator(".group-rules ~ .button")), "Save and add 1 split", "how much comes with it");
    await alex.locator(".group-rules ~ .button").click();
    await toasted(alex, "1 split added to the group");
    await becomes(async () => [await onServer(alex)(), await shared(alex)()], [[["Flat: exact"], ["Taxi: no group"]], ["Taxi"]], "the server has the setting with the group, and the page of the group has the split");

    /** A split with the friend who is known already, from the first page: the group that takes it is lit where the friend is ticked. */
    const another = async (who, friend, amount, title) => {
      await who.locator(".fab").click();
      await way(who, "Split evenly");
      await step(who).locator(".roster .row", { hasText: friend }).click();
      await becomes(() => step(who).locator(".recent-group.on").allInnerTexts(), ["Flat"], "the group it will be in, lit among the people before it is saved");
      await step(who).locator(".step-foot .button").click();
      await step(who).locator(".roster .row", { hasText: "You" }).click();
      await who.locator(".flow").waitFor({ state: "detached" });
      same(await who.locator(".compose .way-group").count(), 0, "nothing about a group stands under the header");
      await who.keyboard.type(amount);
      await who.locator(".compose-title").click();
      await who.locator("#expense-title").fill(title);
      await who.getByRole("button", { name: "Done" }).click();
      await who.locator(".sheet").waitFor({ state: "detached" });
      await who.locator(".compose .keypad-done").click();
      await who.locator(".compose").waitFor({ state: "detached" });
      await becomes(text(who.locator(".layer.split").last().locator(".split-group")), "Flat", "and its card says the group");
      await who.evaluate(() => window.telegramBack());
      await who.locator(".layer.split").waitFor({ state: "detached" });
    };
    await alex.evaluate(() => window.telegramBack());
    await page(alex).waitFor({ state: "detached" });
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".friends-page").waitFor({ state: "detached" });
    await another(alex, "Dan", "20", "Bread");
    await becomes(onServer(alex), [["Flat: exact"], ["Bread: no group", "Taxi: no group"]], "a new split is in the group by the setting alone: the server keeps nothing of a group with it");

    // Dan comes by the link of the group and finds its setting: what it takes is in the group for him as well, and so is a split that he makes.
    await alex.locator(".home-page .group-tile", { hasText: "Flat" }).click();
    await page(alex).getByRole("button", { name: "Invite" }).click();
    await becomes(async () => (await calls(alex)).filter(([name]) => name === "shareMessage").length, 1, "the choice of a chat");
    const [, ready] = (await calls(alex)).findLast(([name]) => name === "shareMessage");
    const start = new URL(botCalls[Number(ready.replace("ready", "")) - 1].params.result.reply_markup.inline_keyboard[0][0].url).searchParams.get("startapp");
    const dan = await enter(5354, "Dan", start);
    await dan.getByRole("button", { name: "I’m Dan" }).click();
    await page(dan).waitFor();
    await becomes(async () => [await onServer(dan)(), await shared(dan)()], [[["Flat: exact"], ["Bread: no group", "Taxi: no group"]], ["Bread", "Taxi"]],
      "Dan has the setting of the group, and both splits in it");
    await dan.evaluate(() => window.telegramBack());
    await page(dan).waitFor({ state: "detached" });
    await another(dan, "Alex", "10", "Eggs");

    // The setting is one for both. Alex looks again: the split that Dan made is in the group by it.
    const look = (who) => who.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await look(alex);
    await becomes(async () => [await text(page(alex).locator(".group-rule"))(), await shared(alex)()], ["Auto-add: splits with Dan", ["Bread", "Eggs", "Taxi"]], "Alex has all three in the group");
    // Dan switches it off: the group is empty for him, and for Alex with the next look. The word for Alex is left with the bot in the same step.
    await dan.locator(".home-page .group-tile", { hasText: "Flat" }).click();
    await page(dan).locator(".group-rule").click();
    await dan.locator(".group-rules [data-rule=marked]").click();
    await becomes(text(dan.locator(".group-rules ~ .button")), "Save and remove 3 splits", "all three would leave the group");
    await dan.locator(".group-rules ~ .button").click();
    await toasted(dan, "3 splits removed from the group");
    await becomes(onServer(dan), [["Flat: marked"], ["Bread: no group", "Eggs: no group", "Taxi: no group"]], "the server has what Dan set");
    await becomes(onServer(alex), [["Flat: marked"], ["Bread: no group", "Eggs: no group", "Taxi: no group"]], "and it is what Alex has as well");
    await look(alex);
    await becomes(async () => [await text(page(alex).locator(".group-rule"))(), await shared(alex)()], ["Auto-add: off", []], "the page of the group that Alex has open says so, and has let all three go");
    // Alex sets it again before anything was sent: the word that waited for Alex goes, and one for Dan is left.
    await page(alex).locator(".group-rule").click();
    await alex.locator(".group-rules [data-rule=exact]").click();
    await becomes(text(alex.locator(".group-rules ~ .button")), "Save and add 3 splits", "all three would come back");
    await alex.locator(".group-rules ~ .button").click();
    await toasted(alex, "3 splits added to the group");
    await look(dan);
    await becomes(async () => [await onServer(dan)(), await text(page(dan).locator(".group-rule"))(), await shared(dan)()],
      [[["Flat: exact"], ["Bread: no group", "Eggs: no group", "Taxi: no group"]], "Auto-add: splits with Alex", ["Bread", "Eggs", "Taxi"]], "Dan has them back in the group, by the setting Alex chose");
    same([alex.errors, dan.errors], [[], []], "errors");
  },

  // Whether debts are simplified is the group's to say, kept on the server with it. Each app says what stands in the group for it, and the server makes
  // one plan of that for everyone. The column, what the apps say and the plan read back all go through the real database here.
  "the debts of a group are simplified on the server for everyone in it: each app says what it has, all of them get one plan, and whoever turns the switch turns it for all": async () => {
    const alex = await enter(5451, "Alex");
    await split(alex, "Dan", "48.50", "Taxi");
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".layer.split").waitFor({ state: "detached" });
    await alex.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    await alex.locator(".group-add").click();
    await alex.locator("#group-name").fill("Trip");
    await alex.locator(".layer.group .roster .row", { hasText: "Dan" }).click();
    await alex.locator(".layer.group .footer .button").click();
    const page = (who) => who.locator(".layer:has(.group-scene)").last();
    const words = (rows) => rows.map((row) => row.innerText.replace(/\s+/g, " ").trim());
    const people = (who) => async () => (await page(who).locator(".section").first().locator(".row:not(.group-me)").evaluateAll(words)).sort();
    const plan = (who) => () => page(who).locator(".group-plan .row").evaluateAll(words);
    /** What the server has for somebody's groups: whether debts are simplified there, and how many transfers its plan has. */
    const kept = (who) => () => who.evaluate(async () => {
      const response = await fetch("/v2/sync", {
        method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: "{}",
      });
      const { result } = await response.json();
      return (result.groups ?? []).map(({ name, simple, plan }) => `${name}: ${simple ? "simple" : "as it is"}, ${plan ? `${plan.moves.length} to pay` : "no plan"}`);
    });
    await page(alex).getByRole("button", { name: "Add an earlier split" }).click();
    await alex.getByRole("button", { name: "Add 1 split" }).click();
    await becomes(people(alex), ["Dan owes you $24.25"], "what was shared before is in it");
    same([await page(alex).locator(".group-simple").count(), await kept(alex)()], [0, ["Trip: simple, no plan"]],
      "a group is simplified unless it is told otherwise; between two there is nothing to simplify, so it has no switch and no plan");

    // Two more come into it by its link, and Mila pays a dinner of all three there.
    await alex.getByRole("button", { name: "Invite" }).click();
    await becomes(async () => (await calls(alex)).filter(([name]) => name === "shareMessage").length, 1, "the choice of a chat");
    const [, ready] = (await calls(alex)).findLast(([name]) => name === "shareMessage");
    const start = new URL(botCalls[Number(ready.replace("ready", "")) - 1].params.result.reply_markup.inline_keyboard[0][0].url).searchParams.get("startapp");
    const dan = await enter(5454, "Dan", start);
    await dan.getByRole("button", { name: "I’m Dan" }).click();
    await becomes(people(dan), ["Alex you owe $24.25"], "Dan is in it, with what he owes");
    const mila = await enter(5453, "Mila", start);
    await toasted(mila, "You’re in · 2 new friends");
    await becomes(people(mila), ["Alex settled up", "Dan settled up"], "and Mila, who has shared nothing with them yet");
    await page(mila).getByRole("button", { name: "New split" }).click();
    await mila.locator(".compose").waitFor();
    await mila.keyboard.type("30");
    await mila.locator(".compose-title").click();
    await mila.locator("#expense-title").fill("Dinner");
    await mila.getByRole("button", { name: "Done" }).click();
    await mila.locator(".sheet").waitFor({ state: "detached" });
    await mila.locator(".compose .keypad-done").click();
    await mila.locator(".compose").waitFor({ state: "detached" });
    await mila.locator(".layer.split").last().waitFor();
    await mila.evaluate(() => window.telegramBack());
    await mila.locator(".layer.split").waitFor({ state: "detached" });

    // Dan owed Alex for the taxi, and Alex and Dan owe Mila for the dinner. With the plan Alex pays nobody: Dan pays Mila what Alex owed her as well.
    // Every app says what it has with its next look, and each of them is given the same plan.
    const look = (who) => who.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    const all = async () => {
      for (const who of [alex, dan, mila]) await look(who);
      return [await people(alex)(), await plan(alex)(), await people(mila)(), await plan(mila)(), await people(dan)(), await plan(dan)()];
    };
    const SIMPLE = [
      ["Dan owes you $14.25", "Mila settled up"], ["Dan pays Mila $20"],
      ["Alex settled up", "Dan owes you $20"], ["Dan pays Alex $14.25"],
      ["Alex you owe $14.25", "Mila you owe $20"], [],
    ];
    await becomes(all, SIMPLE, "one plan for the three of them: two transfers where there were three", 15_000);
    same([await kept(alex)(), await kept(dan)(), await text(page(dan).locator(".group-simple"))()], [["Trip: simple, 2 to pay"], ["Trip: simple, 2 to pay"], "Simplify debts: on"],
      "the server has the plan, the same for whoever asks, and the switch is there now");

    // Dan turns it off. It is off for all of them: everyone owes whoever they shared with, and the server has no plan.
    await page(dan).locator(".group-simple").click();
    await dan.locator('.sheet [role="switch"]').click();
    await becomes(async () => [await people(dan)(), await kept(dan)()], [["Alex you owe $24.25", "Mila you owe $10"], ["Trip: as it is, no plan"]], "off for Dan at once, and on the server");
    await dan.evaluate(() => window.telegramBack());
    await dan.locator(".sheet").waitFor({ state: "detached" });
    await becomes(async () => { await look(alex); return [await text(page(alex).locator(".group-simple"))(), await people(alex)(), await plan(alex)()]; },
      ["Simplify debts: off", ["Dan owes you $24.25", "Mila you owe $10"], []], "and for Alex with the next look", 15_000);
    // Mila turns it on again, and the plan is back for everyone.
    await becomes(async () => { await look(mila); return text(page(mila).locator(".group-simple"))(); }, "Simplify debts: off", "Mila has it off as well", 15_000);
    await page(mila).locator(".group-simple").click();
    await mila.locator('.sheet [role="switch"]').click();
    await mila.evaluate(() => window.telegramBack());
    await mila.locator(".sheet").waitFor({ state: "detached" });
    await becomes(all, SIMPLE, "turned on by Mila, it is simplified for all three again", 15_000);
    same([await kept(mila)(), alex.errors, dan.errors, mila.errors], [["Trip: simple, 2 to pay"], [], [], []], "the server has it so, and nothing went wrong");
  },

  // A group can be told its setting while it is made, and a split that two groups would have is put into one of them by hand: both go through the real database here.
  "a group that is made with its setting has what its people shared before, and a hand says which of two groups a split counts in, on the server too": async () => {
    const alex = await enter(5361, "Alex");
    await split(alex, "Dan", "12", "Lunch");
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".layer.split").waitFor({ state: "detached" });
    await alex.locator(".home-page .section header .link", { hasText: "Groups" }).click();
    const place = alex.locator(".layer:has(.group-scene)").last();
    /** A group with Dan that takes every split of the two, told so while it is made. */
    const make = async (name) => {
      await alex.locator(".header .group-add").click();
      await alex.locator("#group-name").fill(name);
      await alex.locator(".layer.group .roster .row", { hasText: "Dan" }).click();
      const key = alex.locator(".layer.group .group-rule");
      await becomes(text(key), "Auto-add: off", "a new group takes nothing by itself until it is told to");
      await key.click();
      same(await alex.locator(".group-rules .row-title").allInnerTexts(), ["Off", "Splits with Dan"], "the settings to choose from, before the group is there");
      await alex.locator(".group-rules [data-rule=exact]").click();
      await alex.locator(".group-rules ~ .button").click();
      await becomes(text(key), "Auto-add: splits with Dan", "the key says what was picked");
      await alex.locator(".layer.group .footer .button").click();
      await place.waitFor();
    };
    await make("Office");
    await toasted(alex, "1 split added to the group");
    await becomes(onServer(alex), [["Office: exact"], ["Lunch: no group"]], "the server has made the group with the setting of the one who made it, and keeps nothing of a group with the split");
    await becomes(async () => [await text(place.locator(".group-rule"))(), await place.locator(".section").nth(1).locator(".row .row-title").allInnerTexts()], ["Auto-add: splits with Dan", ["Lunch"]],
      "the page of the group says the setting, and has the split");
    await alex.evaluate(() => window.telegramBack());
    await place.waitFor({ state: "detached" });

    // A second group of the same two with the same setting: the older one is the nearer, and the split stays in it. Its card says that there is a choice.
    await make("Desk");
    await becomes(onServer(alex), [["Desk: exact", "Office: exact"], ["Lunch: no group"]], "both are there, and nothing was put anywhere by hand");
    await alex.evaluate(() => window.telegramBack());
    await place.waitFor({ state: "detached" });
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".friends-page").waitFor({ state: "detached" });
    await alex.locator(".home-page .row", { hasText: "Lunch" }).first().click();
    const card = alex.locator(".layer.split").last();
    await becomes(async () => [await text(card.locator(".split-group"))(), await text(card.locator(".split-among"))()], ["Office", "2 groups"], "the older group has it, and a key says two would");
    await card.locator(".split-among").click();
    const choice = alex.locator(".sheet", { hasText: "This split fits several groups" });
    await choice.locator('[role="radio"]', { hasText: "Desk" }).click();
    await toasted(alex, "Now counts in Desk");
    await becomes(async () => [await text(card.locator(".split-group"))(), await onServer(alex)()], ["Desk", [["Desk: exact", "Office: exact"], ["Lunch: Desk"]]],
      "the card says the group that was picked, and the server keeps what a hand has said");
    // Picking the one the settings give it takes the word back.
    await card.locator(".split-among").click();
    await choice.locator('[role="radio"]', { hasText: "Office" }).click();
    await toasted(alex, "Now counts in Office");
    await becomes(async () => [await text(card.locator(".split-group"))(), await onServer(alex)()], ["Office", [["Desk: exact", "Office: exact"], ["Lunch: no group"]]],
      "it is where the settings have it, and the server keeps nothing of a hand any more");
    same(alex.errors, [], "errors");
  },

  "a link that is no good any more says so, and one that is opened without a connection can be tried again": async () => {
    for (const [i, kind] of ["i", "j"].entries()) {
      let cut = true;
      const page = await enter(5311 + i, "Pavel", `${kind}_BBBBBBBBBBBBBBBBBBBBBB`, (route) => (cut && /(invite_open|group_join)$/.test(route.request().url()) ? route.abort() : route.continue()));
      await becomes(text(page.locator(".layer").last().locator(".empty")), "No connection This screen couldn’t be loaded. Try again, or close the app and open it again. Try again", `${kind}: nothing went out`);
      cut = false;
      await page.getByRole("button", { name: "Try again" }).click();
      await becomes(text(page.locator(".layer").last().locator(".empty")), "This link no longer works Ask your friend to send a new one.", `${kind}: the server knows nothing of it`);
      await page.evaluate(() => window.telegramBack());
      await becomes(text(page.locator(".hero-head h1").first()), "Who owes whom?", `${kind}: and under it is the app`);
      same(page.errors, [], "errors");
    }
  },

  "a debt is sent with the wallet of Telegram: its form is opened for the friend, with the sum in Gram": async () => {
    const alex = await enter(5201, "Alex", undefined, undefined, someRates);
    await split(alex, "Dan", "48.50", "Taxi");
    await becomes(debtsOf(alex), ["Dan You $24.25"], "the split is saved");
    const dan = await enter(5204, "Dan", (await send(alex)).start, undefined, someRates);
    await becomes(text(dan.locator(".split-head h1")), "Taxi", "the split, in his app");
    await becomes(debtsOf(dan), ["You Alex $24.25"], "Dan sees what he owes");
    await dan.evaluate(() => window.telegramBack());
    await dan.locator(".home-page .row", { hasText: "Alex" }).first().click();
    await dan.getByRole("button", { name: "Settle up" }).click();
    await dan.locator(".coin").waitFor();

    // Alex has a username in Telegram: the server keeps it from his visits and tells it to the friend who owes him. With the market's
    // rate for Gram the debt is 24.25 × 1.36141 of it.
    const row = dan.locator(".settle-wallet");
    await becomes(text(row), "Pay with Telegram wallet GRAM 33.01 at the market rate", "the way to pay, and what it would send");
    const links = async () => (await calls(dan)).filter(([name]) => name === "openTelegramLink").map(([, link]) => link);
    same(await links(), [], "nothing is opened before it is asked for");
    // Who Dan is here was said as the link opened: that has been read by now.
    await becomes(() => dan.locator(".toast").count(), 0, "nothing is said any more");
    await row.click();
    await becomes(links, ["https://t.me/sendgrams?to=%40alex_nb&amount=33.01"], "Telegram's form for sending, to Alex, with the sum");
    await becomes(text(dan.locator(".settle-note")), "Sent it? Slide the coin to count it: the transfer can’t be seen from here.", "what is left to do");
    same(await dan.locator(".toast").count(), 0, "in Telegram there is nothing to explain");
    // The debt is not paid by opening a form: it is, once Dan says so.
    same(await debtsOf(alex)(), ["Dan You $24.25"], "nothing counted yet");
    await dan.locator(".coin").focus();
    await dan.keyboard.press("Enter");
    await becomes(text(dan.locator(".friend-head")), "You’re all square", "Dan said it was sent");
    await toasted(dan, "You paid Alex back");

    // Alex is the one who is paid, and Dan has no username: nothing of the kind on his side.
    await alex.evaluate(() => window.telegramBack());
    await alex.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(text(alex.locator(".hero-head h1").first()), "All square", "Alex sees it");
    await alex.locator(".home-page .row", { hasText: "Dan" }).first().click();
    await alex.getByRole("button", { name: "Settle up" }).click();
    await alex.locator(".coin").waitFor();
    await alex.keyboard.type("5");
    same([await alex.locator(".settle-wallet").count(), await text(alex.locator(".coin-hint"))()], [0, "Slide to pay Dan"], "paying ahead to someone without a username: by hand");
    same([...alex.errors, ...dan.errors], [], "errors");
  },

  "a friend without Telegram sees their share in a browser and marks it as paid": async () => {
    const alex = await enter(5101, "Alex");
    const copied = await ownClipboard(alex);
    await split(alex, "Mila", "30", "Lunch");
    await becomes(debtsOf(alex), ["Mila You $15"], "the split is saved");

    await alex.getByRole("button", { name: "No Telegram?" }).click();
    await alex.getByText("Link copied").waitFor();
    const link = await copied();
    same(/^http:\/\/127\.0\.0\.1:\d+\/s\/[0-9A-Za-z]{22}$/.test(link), true, `the link: ${link}`);

    // An ordinary browser: no Telegram around the page.
    const mila = await open(link);
    await becomes(text(mila.locator(".hero h1")), "Lunch", "the split");
    await becomes(text(mila.locator(".me-sum")), "Mila, your share $15", "her share");
    await becomes(text(mila.locator(".debt .state")), "You owe Alex $15", "what she owes");
    await mila.locator(".pay summary").click();
    await mila.getByRole("button", { name: "Yes, I paid $15" }).click();
    await mila.locator(".debt .state.ok").waitFor();
    same((await text(mila.locator(".debt .state"))()).startsWith("✓ You marked $15 as paid to Alex"), true, "marked as paid");
    same(new URL(mila.url()).search.startsWith("?me=p"), true, "back on the page, as herself");
    same(await mila.locator(".pay").count(), 0, "nothing left to mark");

    await alex.evaluate(() => window.telegramBack());
    await alex.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(text(alex.locator(".hero-head h1").first()), "All square", "Alex sees it in the app");
    same([...alex.errors, ...mila.errors], [], "errors");

    const page = await fetch(link);
    same([page.status, page.headers.get("cache-control"), page.headers.get("x-robots-tag"), page.headers.get("referrer-policy")],
      [200, "no-store", "noindex, nofollow", "no-referrer"], "the page is not kept, indexed or passed on");
    same(/<meta property="og:title" content="[^"]*Lunch[^"]*\$30">/.test(await page.text()), true, "a preview for messengers");
    const wrong = await fetch(`${site}/s/${"x".repeat(22)}`);
    same([wrong.status, (await wrong.text()).includes("This link doesn’t work any more")], [404, true], "a link that isn't one");
    same((await fetch(`${link}/paid`)).status, 404, "paying is not a page");
  },

  "a friend without Telegram sees everything they share on one page, pays all of it, and joins later by the same link": async () => {
    const alex = await enter(5151, "Alex");
    const copied = await ownClipboard(alex);
    await split(alex, "Mila", "30", "Lunch");
    await becomes(debtsOf(alex), ["Mila You $15"], "the split is saved");
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".home-page .row", { hasText: "Mila" }).first().click();
    await alex.locator(".send-card .link", { hasText: "No Telegram? All of it in a browser" }).click();
    await alex.getByText("Link copied").waitFor();
    const link = await copied();
    same(/^http:\/\/127\.0\.0\.1:\d+\/d\/[0-9A-Za-z]{22}$/.test(link), true, `the link: ${link}`);

    // Alex lets the bot write, as the app asks on the first split that is sent.
    await alex.evaluate(() => fetch("/v2/me_save", {
      method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: JSON.stringify({ canWrite: true }),
    }));

    // An ordinary browser: no Telegram around the page, and nobody to pick: the link is hers.
    const mila = await open(link);
    await becomes(text(mila.locator(".hero h1")), "You and Alex", "whose page it is");
    await becomes(text(mila.locator(".debt")), "You owe Alex $15 I paid Alex", "what she owes");
    await becomes(text(mila.locator("a.row")), "Lunch " + await text(mila.locator("a.row time"))() + " $15 you owe", "what it comes from");
    // Its picture is in squares, as in the app, and not the emoji as this browser draws it.
    await becomes(() => mila.locator("a.row .pic").evaluate((pic) => [pic.getAttribute("role"), pic.getAttribute("aria-label"), pic.querySelectorAll("svg path").length > 0, pic.textContent]),
      ["img", "🍽️", true, ""], "the picture of the split, in squares");
    // The split itself, to read, and back.
    await mila.locator("a.row").click();
    await becomes(text(mila.locator(".hero h1")), "Lunch", "the split");
    await becomes(text(mila.locator(".me-sum")), "Mila, your share $15", "her share of it");
    same(await mila.locator("form").count(), 0, "paid with everything else, not here");
    await mila.locator(".back").click();
    await becomes(text(mila.locator(".hero h1")), "You and Alex", "back on her page");
    await mila.locator(".pay summary").click();
    await mila.getByRole("button", { name: "Yes, I paid $15" }).click();
    await mila.locator(".debt .state.ok").waitFor();
    same((await text(mila.locator(".debt .state"))()).startsWith("✓ You marked $15 as paid to Alex"), true, "marked as paid");
    same(await mila.locator(".pay").count(), 0, "nothing left to mark");
    same(new URL(mila.url()).pathname, new URL(link).pathname, "back on the page");

    await alex.evaluate(() => window.telegramBack());
    await alex.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(text(alex.locator(".hero-head h1").first()), "All square", "Alex sees it in the app");
    const told = async () => botCalls.filter(({ method, params }) => method === "sendMessage" && params.chat_id === who(5151)).map(({ params }) => params.text);
    await becomes(told, ["💸 <b>Mila</b> marked $15 as paid back, on the web page of everything you share."], "and hears of it from the bot");

    const page = await fetch(link);
    same([page.status, page.headers.get("cache-control"), page.headers.get("x-robots-tag"), page.headers.get("referrer-policy")],
      [200, "no-store", "noindex, nofollow", "no-referrer"], "the page is not kept, indexed or passed on");
    same(/<meta[^>]*\$/.test(await page.text()), false, "no amounts in the preview for messengers");
    same((await fetch(`${link}/paid`)).status, 404, "paying is not a page");
    same((await fetch(link.replace("/d/", "/s/"))).status, 404, "and it is not the link of a split");

    // She gets Telegram after all: the same link opens the app, and she is in.
    const joined = await enter(5152, "Mila", `i_${link.split("/d/")[1]}`);
    await becomes(text(joined.locator(".split-head h1")), "Lunch", "the split, in her app");
    const after = await fetch(link);
    same([after.status, (await after.text()).includes("is on Telegram now")], [200, true], "the page has nothing more to show");
    same([...alex.errors, ...mila.errors, ...joined.errors], [], "errors");
  },

  "a split and a payback made without a connection wait on the phone and go by themselves": async () => {
    const alex = await enter(5251, "Alex");
    await split(alex, "Dan", "10", "First");
    await becomes(debtsOf(alex), ["Dan You $5"], "a friend to split with");
    await alex.evaluate(() => window.telegramBack());
    /** What the server has of Alex's, asked for by hand. */
    const onServer = () => alex.evaluate(async () => {
      const response = await fetch("/v2/sync", {
        method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: "{}",
      });
      const { result } = await response.json();
      return result.splits.map(({ kind, title, total, version }) => `${kind} ${title} ${total} v${version}`).sort();
    });
    same(await onServer(), ["expense First 1000 v1"], "what the server has to begin with");

    // The connection is gone. A second split, with a friend typed in on the way.
    await alex.context().setOffline(true);
    await alex.locator(".fab").click();
    await way(alex, "Split evenly");
    await step(alex).locator(".add-friend").click();
    await befriend(alex, "Zoe");
    await step(alex).locator(".roster .row.on", { hasText: "Zoe" }).waitFor();
    await step(alex).locator(".step-foot .button").click();
    await step(alex).locator(".roster .row", { hasText: "You" }).click();
    await alex.locator(".flow").waitFor({ state: "detached" });
    await alex.keyboard.type("24");
    await alex.locator(".compose-title").click();
    await alex.locator("#expense-title").fill("Night bus");
    await alex.getByRole("button", { name: "Done" }).click();
    await alex.locator(".sheet").waitFor({ state: "detached" });
    await alex.locator(".compose .keypad-done").click();
    // Saved all the same: its card says where it is, and how it stands is counted at once.
    await becomes(debtsOf(alex), ["Zoe You $12"], "the split is on the screen");
    await becomes(text(alex.locator(".notice.unsent p")), "Saved on this phone. It goes to the server by itself when there is a connection.", "it waits");
    same(await alex.getByRole("button", { name: /^Send (to friends|in Telegram)$/ }).count(), 0, "not to be sent to friends before the server has it");
    await alex.evaluate(() => window.telegramBack());
    await becomes(() => alex.locator(".home-page .row", { hasText: "Night bus" }).locator(".tile-mark").getAttribute("aria-label"), "Not sent yet", "marked in the list");
    // Dan pays his five back, also without a connection.
    await alex.locator(".home-page .row", { hasText: "Dan" }).first().click();
    await alex.getByRole("button", { name: "Settle up" }).click();
    await alex.waitForTimeout(1400);
    await alex.locator(".coin").focus();
    await alex.keyboard.press("Enter");
    await toasted(alex, "Dan paid you back");
    await becomes(text(alex.locator(".friend-head")), "You’re all square", "it counts at once");
    await alex.locator(".sheet").waitFor({ state: "detached" });
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".friend-head").waitFor({ state: "detached" });
    await alex.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(text(alex.locator(".home-page .notice").first()), "No connection. 2 splits are saved on this phone and will be sent later.", "the home screen says what waits");

    // The connection is back: nothing to press.
    await alex.context().setOffline(false);
    await becomes(() => alex.locator(".home-page .notice").count(), 0, "nothing waits any more");
    same(await alex.locator(".tile-mark[aria-label='Not sent yet']").count(), 0, "no marks left");
    await becomes(onServer, ["expense First 1000 v1", "expense Night bus 2400 v1", "payback  500 v1"], "the server has all of it, once");
    // Its card is like any other now.
    await alex.locator(".toast").waitFor({ state: "detached" });
    await alex.locator(".home-page .row", { hasText: "Night bus" }).click();
    await alex.getByRole("button", { name: "Send in Telegram" }).waitFor();
    same(await alex.locator(".notice.unsent").count(), 0, "nothing to say about sending");
    await becomes(text(alex.locator(".history li p").first()), "You added it", "with its history from the server");
    same(alex.errors, [], "errors");
  },

  "an expense stays in the Telegram cloud, not on the server": async () => {
    const page = await enter(6001, "Vera");
    /** Everything the app asked of the server. */
    const sent = [];
    page.on("request", (request) => { if (request.url().includes("/v2/")) sent.push({ method: request.url().split("/v2/")[1], body: request.postData() ?? "" }); });
    const guesses = () => sent.filter(({ method }) => method === "category_guess");
    await page.locator(".fab").click();
    same(await page.locator(".flow").count(), 0, "a new expense is one's own: nothing is asked");
    await page.keyboard.type("3.47");
    const kind = () => page.locator(".compose-kind").getAttribute("aria-label");
    const called = async (name) => {
      await page.locator(".compose-title").click();
      await page.locator("#expense-title").fill(name);
      await page.getByRole("button", { name: "Done" }).click();
    };
    // What it is called says what it is, by words the app has with it: nobody is asked.
    await called("Taxi home");
    await becomes(kind, "Category: Transport, chosen by its name", "known on the phone");
    await page.waitForTimeout(400);
    same(guesses(), [], "and not told to the server");
    // A name those words don't know is the one thing the server is asked about: the name and the names of the kinds there are,
    // nothing else. This server has no model to ask, so nothing comes of it, and nothing is said about that.
    await called("Ужин дома");
    await becomes(async () => guesses().length, 1, "asked about, once");
    const asked = JSON.parse(guesses()[0].body);
    same([Object.keys(asked).sort(), asked.title, asked.income, asked.categories.slice(0, 3), asked.categories.includes("Other")],
      [["categories", "income", "title"], "Ужин дома", false, ["Groceries", "Food", "Transport"], false], "the name, and the kinds to choose from");
    await becomes(async () => [await page.locator(".kind-bubble.thinking").count(), await kind()], [0, "Category: Other"], "no answer leaves it nothing in particular");
    same(await page.locator(".toast").count(), 0, "and is no trouble to hear of");
    // The same name again is not asked about again.
    await called("Ужин");
    await becomes(async () => guesses().length, 2, "another name, another question");
    await called("Ужин дома");
    await page.waitForTimeout(600);
    same(guesses().length, 2, "what was asked before is remembered while the app is open");
    await page.locator(".compose .keypad-done").click();
    await becomes(() => page.evaluate(() => Object.keys(window.telegramStorage("cloud")).length), 2, "written to the cloud");
    await page.reload();
    await becomes(text(page.locator(".feed .row .money").first()), "$3.47", "there after a restart");
    same(sent.some(({ body }) => /347|3\.47/.test(body)), false, "the server never saw the amount");
    same(page.errors, [], "errors");
  },

  "a split the app was closed over waits on this phone as it stood, and nobody else has heard of it": async () => {
    const page = await enter(6501, "Nora");
    const sent = [];
    page.on("request", (request) => { if (request.url().includes("/v2/")) sent.push(request.postData() ?? ""); });
    /** What this phone keeps of it. */
    const kept = () => page.evaluate(() => Object.entries(window.telegramStorage("device")).filter(([key]) => key.endsWith(".unfinished")).map(([, value]) => value));
    const waits = () => page.locator(".unfinished-key").evaluateAll((keys) => keys.map((key) => key.getAttribute("aria-label").replace(/\s+/g, " ")));
    await page.locator(".starts .row", { hasText: "Split a bill" }).click();
    await page.keyboard.type("48.50");
    await way(page, "Split unevenly");
    await step(page).locator(".add-friend, .row:has(.add-friend-tile)").first().click();
    await befriend(page, "Zoe");
    await step(page).locator(".roster .row.on", { hasText: "Zoe" }).waitFor();
    await step(page).locator(".step-foot .button").click();
    await becomes(text(step(page).locator(".step-title")), "How much is each share?", "in the middle of it");
    await page.keyboard.type("20");
    // It is written down as it is typed, not only when the app says goodbye: a phone may end it without a word.
    await becomes(async () => (await kept()).map((text) => /"48\.50?"/.test(text) && /"20"/.test(text)), [true], "on the phone a moment later");
    same(sent.some((body) => /48\.5|4850|2000/.test(body)), false, "and nowhere else");
    await page.reload();
    await becomes(waits, ["Not finished: $48.50"], "it waits after a restart");
    await page.locator(".unfinished-key").click();
    await page.getByRole("button", { name: "Continue" }).last().click();
    await page.locator(".sheet").waitFor({ state: "detached" });
    same([await text(step(page).locator(".step-title"))(), (await step(page).locator(".share .share-sum").allInnerTexts()).map((sum) => sum.replace(/\s+/g, " "))], ["How much is each share?", ["$20", "$0"]], "on the same step, with the friend and what was typed");
    await step(page).locator(".share", { hasText: "Zoe" }).locator(".share-row").click();
    await step(page).locator(".share-status.left").click();
    await page.keyboard.press("Enter");
    await step(page).locator(".roster .row", { hasText: "You" }).click();
    await page.locator(".flow").waitFor({ state: "detached" });
    await page.locator(".compose .keypad-done").click();
    await page.locator(".compose").waitFor({ state: "detached" });
    await becomes(debtsOf(page), ["Zoe You $28.50"], "saved");
    await becomes(kept, [""], "and nothing of it is kept any more");
    await page.reload();
    await page.locator(".home-page .row", { hasText: "Zoe" }).first().waitFor();
    await page.locator("#splash").waitFor({ state: "detached" });
    await page.waitForTimeout(1500);
    same(await waits(), [], "nor after another restart");
    same(page.errors, [], "errors");
  },

  "a receipt is handed out as the one before it was, by what the server keeps of both: whose doing each line was comes back with it": async () => {
    const page = await enter(7701, "Lena");
    const receipt = {
      storeName: "Corner shop", date: null, totalAmount: 9, currency: "USD", suggestedCategory: null, language: "en",
      items: [{ name: "Oat milk", quantity: 1, price: 2.4, total: 2.4 }, { name: "Rye bread", quantity: 1, price: 3.1, total: 3.1 }, { name: "Dark chocolate", quantity: 2, price: 1.75, total: 3.5 }],
    };
    // Reading a photo is another service's part: here it answers with the same receipt each time.
    await page.route("**/v1/parse-receipt", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ receipt, provider: "a test", pool_remaining: 50, pool_low: false }) }));
    const picture = { name: "receipt.png", mimeType: "image/png", buffer: PICTURE };
    const pick = (name) => step(page).locator(".pick", { hasText: name });
    const next = () => step(page).locator(".step-foot .button").click();
    const title = text(page.locator(".flow").last().locator(":scope > .layer:not([inert]) .step-title"));
    /** What the server gives the app to learn from, asked by hand: each receipt's lines with how many people had each, and whose doing that was. */
    const learned = () => page.evaluate(async () => {
      const response = await fetch("/v2/split_habits", {
        method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: "{}",
      });
      const { result } = await response.json();
      return result.receipts.map(({ lines }) => lines.map(({ name, assignees, by }) => `${name}: ${assignees.length}${by ? ` ${by}` : ""}`));
    });
    /** The photo, and the receipt it becomes: as far as whose its items are. */
    const scan = async () => {
      await way(page, "Split by items in receipt");
      await scanner(page).locator("#scan-gallery").setInputFiles(picture);
      await page.locator(".flow .paper-line").first().waitFor();
      await becomes(() => page.locator(".flow .paper-line").count(), 3, "the three lines of it");
      await next();
    };
    /** Who paid, and the split saved. */
    const pay = async () => {
      await step(page).locator(".roster .row", { hasText: "You" }).click();
      await page.locator(".flow").waitFor({ state: "detached" });
      await page.locator(".compose .keypad-done, .compose-bottom .button").click();
      await page.locator(".compose").waitFor({ state: "detached" });
    };
    /** Its card opens over the list when it is saved, and is left again. */
    const leave = async () => {
      await page.evaluate(() => window.telegramBack());
      await page.locator(".split-page").waitFor({ state: "detached" });
    };

    // The first receipt with Zoe is ticked by hand, as ever: nothing is known of the two of them yet.
    await page.locator(".starts .row", { hasText: "Split a bill" }).click();
    await scan();
    await step(page).locator(".add-friend, .row:has(.add-friend-tile)").first().click();
    await befriend(page, "Zoe");
    await step(page).locator(".roster .row.on", { hasText: "Zoe" }).waitFor();
    await next();
    await becomes(title, "Which items did you have?", "the items, person by person");
    await page.waitForTimeout(600);
    same(await step(page).locator(".magic").count(), 0, "no offer where nothing was shared before");
    for (const name of ["Oat milk", "Dark chocolate"]) await pick(name).locator(".pick-main").click();
    await next();
    await becomes(title, "Which items did Zoe have?", "then Zoe");
    for (const name of ["Rye bread", "Dark chocolate"]) await pick(name).locator(".pick-main").click();
    await next();
    await becomes(title, "Review the split", "what it comes to");
    same(await step(page).locator(".review-receipt").count(), 1, "the receipt is one tap away, as it always was");
    await next();
    await pay();
    await becomes(debtsOf(page), ["Zoe You $4.85"], "saved");
    await becomes(learned, [["Oat milk: 1", "Rye bread: 1", "Dark chocolate: 2"]], "the server has whose each item was, and no word of the app's doing");
    await leave();

    // The next one like it: the app offers to hand it out, and does.
    await page.locator(".fab").click();
    await scan();
    await step(page).locator(".roster .row", { hasText: "Zoe" }).click();
    await next();
    await becomes(text(step(page).locator(".magic")), "Split automatically Based on your past expenses", "the offer", 10_000);
    await step(page).locator(".magic").click();
    await becomes(title, "Review the split", "straight to what it comes to");
    await becomes(() => step(page).locator(".review .row").allInnerTexts().then((rows) => rows.map((row) => row.replace(/\s+/g, " ").trim())), ["You 2 items · 46% $4.15", "Zoe 2 items · 54% $4.85"], "as the one before it");
    same([await step(page).locator(".handed .paper-line").count(), await step(page).locator(".handed .spark").count()], [3, 3], "the receipt on the page, every line the app's doing");
    // The bread was shared this time.
    await step(page).locator(".handed .paper-line", { hasText: "Rye bread" }).click();
    await becomes(title, "Rye bread", "the line");
    await step(page).locator(".share", { hasText: "You" }).locator(".share-row").click();
    await next();
    await becomes(() => step(page).locator(".handed .spark").count(), 2, "the line a hand put right has no star");
    await next();
    await pay();
    await becomes(debtsOf(page), ["Zoe You $3.30"], "saved");
    await leave();
    await becomes(text(page.locator(".home-page .row", { hasText: "Zoe" }).first()), "Zoe owes you $8.15", "what Zoe owes by now: 4.85 and 3.30");
    // The server keeps whose doing each line was: that is what the next receipt is handed out by, on any of the user's devices.
    await becomes(learned, [["Oat milk: 1 auto", "Rye bread: 2 fixed", "Dark chocolate: 2 auto"], ["Oat milk: 1", "Rye bread: 1", "Dark chocolate: 2"]], "the app's own ticks and the one a hand put right");

    // After a restart the third one is handed out as the second was put right.
    await page.reload();
    await page.locator("#splash").waitFor({ state: "detached" });
    await page.locator(".fab").click();
    await scan();
    await step(page).locator(".roster .row", { hasText: "Zoe" }).click();
    await next();
    await becomes(text(step(page).locator(".magic")), "Split automatically Based on your past expenses", "the offer again", 10_000);
    await step(page).locator(".magic").click();
    await becomes(() => step(page).locator(".review .row").allInnerTexts().then((rows) => rows.map((row) => row.replace(/\s+/g, " ").trim())), ["You 3 items · 63% $5.70", "Zoe 2 items · 37% $3.30"], "the bread is shared by the app's own doing now");
    same(page.errors, [], "errors");
  },

  "a receipt waits on the server for its people to tick their own items: one comes by the link and ticks in the app, one ticks on the web page, and the last of them shares it out for all": async () => {
    const nora = await enter(7801, "Nora");
    const copied = await ownClipboard(nora);
    const receipt = {
      storeName: "Corner shop", date: null, totalAmount: 9, currency: "USD", suggestedCategory: null, language: "en",
      items: [{ name: "Oat milk", quantity: 1, price: 2.4, total: 2.4 }, { name: "Rye bread", quantity: 1, price: 3.1, total: 3.1 }, { name: "Dark chocolate", quantity: 2, price: 1.75, total: 3.5 }],
    };
    await nora.route("**/v1/parse-receipt", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ receipt, provider: "a test", pool_remaining: 50, pool_low: false }) }));
    const told = (id) => async () => botCalls.filter(({ method, params }) => method === "sendMessage" && params.chat_id === who(id)).map(({ params }) => params.text.replace(/<\/?b>/g, "").replace(/^\S+ /, ""));
    const says = (page) => async () => [await text(page.locator(".split-stand"))(), await text(page.locator(".notice.waits p"))()];
    /** What the server has of it, asked by hand: who it waits for by name, and what each of its people owes. */
    const kept = () => nora.evaluate(async () => {
      const response = await fetch("/v2/sync", {
        method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: "{}",
      });
      const { result } = await response.json();
      const names = Object.fromEntries(result.people.map(({ id, name }) => [id, name]));
      return result.splits.map(({ waiting, members }) => [waiting ? waiting.todo.map((id) => names[id] ?? "Nora").sort() : null, members.map(({ owed }) => owed)]);
    });

    // Nora reads the receipt, ticks her own, and leaves the rest to the two she shares it with.
    await nora.locator(".starts .row", { hasText: "Split a bill" }).click();
    await way(nora, "Split by items in receipt");
    await scanner(nora).locator("#scan-gallery").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PICTURE });
    await becomes(() => nora.locator(".flow .paper-line").count(), 3, "the three lines of it");
    await step(nora).locator(".step-foot .button").click();
    for (const name of ["Finn", "Gleb"]) {
      await step(nora).locator(".add-friend, .row:has(.add-friend-tile)").first().click();
      await befriend(nora, name);
      await step(nora).locator(".roster .row.on", { hasText: name }).waitFor();
    }
    await step(nora).locator(".step-foot .button").click();
    await step(nora).locator(".pick", { hasText: "Oat milk" }).locator(".pick-main").click();
    await becomes(text(step(nora).locator(".step-foot")), "Continue Ask friends to tick their own", "the way to leave the rest to them");
    await step(nora).locator(".items-wait").click();
    await step(nora).locator(".roster .row", { hasText: "You" }).click();
    await nora.locator(".flow").waitFor({ state: "detached" });
    await becomes(text(nora.locator(".way-line")), "They tick their own items: Gleb and Finn", "what the expense says of it");
    await nora.locator(".compose .keypad-done, .compose-bottom .button").click();
    await nora.locator(".compose").waitFor({ state: "detached" });
    await becomes(says(nora), ["Waiting for everyone’s ticks", "Still to tick their items: Gleb and Finn. Until then nobody owes anything."], "it is saved to wait");
    // The bot is who tells her of their ticks: Telegram asks whether it may write to her.
    await becomes(async () => (await calls(nora)).filter(([name]) => name === "requestWriteAccess").length, 1, "she is asked whether the bot may write");
    same(await nora.locator(".debt").count(), 0, "with no debt in it");
    // The server keeps it so: all of it is Nora's own, who paid, until the others have said what was theirs.
    await becomes(kept, [[["Finn", "Gleb"], [900, 0, 0]]], "what the server has of it");

    // Sent to a chat, it asks for the ticks, and leads whoever opens it straight to them.
    const { start, text: line } = await send(nora);
    same(line, "“Corner shop” is in Non Bank. Tick which items were yours, and it works out who owes what.", "the line it comes to the chat with");
    const finn = await enter(7802, "Finn", start);
    await becomes(text(finn.locator(".invite-page h2")), "Which one are you?", "two could be meant: he says who he is");
    // Nobody has a share yet, and so none stands under the names.
    await becomes(() => finn.locator(".invite-cat").allInnerTexts().then((all) => all.map((one) => one.replace(/\s+/g, " ").trim())), ["Finn", "Gleb"], "the two it could be, by name alone");
    await finn.locator(".invite-cat", { hasText: "Finn" }).click();
    await finn.getByRole("button", { name: "I’m Finn" }).click();
    const mark = finn.locator(".layer.mark");
    await mark.locator(".picks").waitFor();
    same([await text(mark.locator(".step-title"))(), await text(mark.locator(".step-foot"))()], ["Which items did you have?", "Nothing here is mine"], "the receipt, for him to tick his own");
    for (const name of ["Rye bread", "Dark chocolate"]) await mark.locator(".pick", { hasText: name }).locator(".pick-main").click();
    await becomes(text(mark.locator(".step-foot")), "Done, 2 ticked", "the bread and the chocolate");
    await mark.locator(".step-foot .button").click();
    await toasted(finn, "Your items are ticked");
    await becomes(says(finn), ["Waiting for everyone’s ticks", "Still to tick their items: Gleb. Until then nobody owes anything."], "it waits for Gleb alone now");
    await becomes(kept, [[["Gleb"], [900, 0, 0]]], "and on the server");
    // Nora hears at once that he is in. Of his ticks the bot tells her a little later: by then there may be other news to tell instead (the
    // server's tests have that).
    await becomes(told(7801), ["Finn joined and now sees the splits you share."], "what Nora is told so far", 15_000);

    // Gleb has no Telegram: the page of the split in a browser asks him the same.
    await nora.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(says(nora), ["Waiting for everyone’s ticks", "Still to tick their items: Gleb. Until then nobody owes anything."], "Nora sees who is left");
    // Under the button that sends it in Telegram stand the ways that need none: the link, and the same as a code on the screen.
    const foot = nora.locator(".layer.split").last().locator(".footer");
    await becomes(text(foot), "Gleb can’t see this yet Send in Telegram Without Telegram: Link QR code", "what Nora can do for the one without the app");
    same(await text(nora.locator(".notice.waits .waits-skip"))(), "Don’t wait: tick for the others", "and the way not to wait, under what it waits for");
    await foot.locator(".waits-web .link:not(.code-key)").click();
    await nora.getByText("Link copied").waitFor();
    const link = await copied();
    const gleb = await open(link);
    await becomes(text(gleb.locator(".hero h1")), "Corner shop", "the split, in an ordinary browser");
    await becomes(text(gleb.locator(".me-sum")), "Gleb What did you have? Tick everything you had, shared things too.", "what he is asked");
    same(await gleb.locator(".debt").count(), 0, "nobody owes anybody on that page either");
    await gleb.locator(".ticks label", { hasText: "Dark chocolate" }).locator("input").check();
    await gleb.getByRole("button", { name: "Done" }).click();
    // His were the last ticks, and every line is somebody's: the receipt is shared out, there and for everyone.
    await becomes(text(gleb.locator(".debt .state")), "You owe Nora $1.75", "half of the chocolate is his");
    same(await gleb.locator(".ticks").count(), 0, "and there is nothing left to tick");
    await becomes(kept, [[null, [240, 175, 485]]], "the server has everyone's share");
    await nora.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(debtsOf(nora), ["Finn You $4.85", "Gleb You $1.75"], "Nora sees who owes her what");
    await finn.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(debtsOf(finn), ["You Nora $4.85", "Gleb Nora $1.75"], "and Finn what he owes, next to what Gleb does");
    // Whose ticks came from the web page is said in the history of the split, by the name they have there.
    await becomes(() => nora.locator(".split-page").innerText().then((all) => /Gleb changed it\s+Own items ticked/.test(all) && all.includes("On the web page, without Telegram")), true, "Gleb's ticks in its history");
    await becomes(told(7801), ["Finn joined and now sees the splits you share.", "Everyone ticked their items in “Corner shop”, $9 in total.\nYou get back $6.60."], "the bot tells Nora that it is done, and no more than that", 15_000);
    await becomes(told(7802), ["Everyone ticked their items in “Corner shop”, $9 in total.\nYou owe $4.85."], "and Finn", 15_000);
    // Said once more it changes nothing: the page is the split as it is.
    const late = await fetch(`${link}/mine`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "me=x&item=y" });
    same([late.status, (await fetch(`${link}/mine`)).status], [303, 404], "ticks that come too late lead back to the page, and ticking is no page of its own");
    await becomes(kept, [[null, [240, 175, 485]]], "nothing has changed by them");
    same([...nora.errors, ...finn.errors, ...gleb.errors], [], "errors");
  },

  "ticks said on the web page can be changed there while the split waits: the button that saves them is off until a tick is other than it was": async () => {
    const olga = await enter(7911, "Olga");
    const copied = await ownClipboard(olga);
    const receipt = {
      storeName: "Night kiosk", date: null, totalAmount: 6, currency: "USD", suggestedCategory: null, language: "en",
      items: [{ name: "Cola", quantity: 1, price: 2, total: 2 }, { name: "Chips", quantity: 1, price: 3, total: 3 }, { name: "Gum", quantity: 1, price: 1, total: 1 }],
    };
    await olga.route("**/v1/parse-receipt", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ receipt, provider: "a test", pool_remaining: 50, pool_low: false }) }));
    // A receipt left to two friends, neither of them on Telegram.
    await olga.locator(".starts .row", { hasText: "Split a bill" }).click();
    await way(olga, "Split by items in receipt");
    await scanner(olga).locator("#scan-gallery").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PICTURE });
    await becomes(() => olga.locator(".flow .paper-line").count(), 3, "the three lines of it");
    await step(olga).locator(".step-foot .button").click();
    for (const name of ["Pia", "Rolf"]) {
      await step(olga).locator(".add-friend, .row:has(.add-friend-tile)").first().click();
      await befriend(olga, name);
      await step(olga).locator(".roster .row.on", { hasText: name }).waitFor();
    }
    await step(olga).locator(".step-foot .button").click();
    await step(olga).locator(".pick", { hasText: "Cola" }).locator(".pick-main").click();
    await step(olga).locator(".items-wait").click();
    await step(olga).locator(".roster .row", { hasText: "You" }).click();
    await olga.locator(".flow").waitFor({ state: "detached" });
    await olga.locator(".compose .keypad-done, .compose-bottom .button").click();
    await olga.locator(".compose").waitFor({ state: "detached" });
    const web = olga.locator(".layer.split").last().locator(".footer .waits-web");
    await becomes(text(web), "Without Telegram: Link QR code", "the ways to it that need no Telegram");
    await web.locator(".link:not(.code-key)").click();
    await olga.getByText("Link copied").waitFor();

    // Pia opens it in an ordinary browser, and says which of the two she is.
    const pia = await open(await copied());
    await becomes(text(pia.locator(".hero h1")), "Night kiosk", "the split, in a browser");
    await pia.locator("a.row", { hasText: "Pia" }).click();
    const save = pia.locator(".mine form button");
    const box = (name) => pia.locator(".ticks label", { hasText: name }).locator("input");
    const heard = async () => (await text(pia.locator(".me-sum"))()).replace(/ ?Not you\?/, "");
    await becomes(heard, "Pia What did you have? Tick everything you had, shared things too.", "what she is asked");
    // The first answer is one whatever it is, "nothing here is mine" too: its button is on from the start.
    same([await text(save)(), await save.isEnabled()], ["Done", true], "the first button is on with nothing ticked");
    await box("Chips").check();
    await save.click();
    // Rolf is still to tick: the split waits, and what she said can be changed. While it is as she saved it, there is nothing to save.
    await becomes(heard, "Pia What did you have? Your items are ticked. You can change them while the split waits.", "back on the page, with her ticks");
    await becomes(async () => [await text(save)(), await save.isDisabled(), await box("Chips").isChecked()], ["Save changes", true, true], "nothing has changed: the button is off");
    await box("Gum").check();
    await becomes(() => save.isEnabled(), true, "one more ticked: now there is something to save");
    await box("Gum").uncheck();
    await becomes(() => save.isDisabled(), true, "unticked again, it is as it was saved");
    await box("Chips").uncheck();
    await box("Gum").check();
    await becomes(() => save.isEnabled(), true, "as many as before, but other ones");
    await save.click();
    await becomes(async () => [await save.isDisabled(), await box("Chips").isChecked(), await box("Gum").isChecked()], [true, false, true], "saved, and off again until the next change");
    same([...olga.errors, ...pia.errors], [], "errors");
  },

  "everything goes to the chat as a file, and comes back from it in another account": async () => {
    const her = who(6101);
    const vera = await enter(6101, "Vera");
    await vera.locator(".fab").click();
    await vera.keyboard.type("12.30");
    await vera.locator(".compose-title").click();
    await vera.locator("#expense-title").fill("Кофе, “два”");
    await vera.getByRole("button", { name: "Done" }).click();
    await vera.locator(".sheet").waitFor({ state: "detached" });
    await vera.locator(".compose .keypad-done").click();
    await becomes(text(vera.locator(".feed .row .money").first()), "$12.30", "the expense is saved");

    await vera.getByRole("button", { name: "Settings" }).click();
    await setting(vera, "Export").click();
    await vera.locator(".sheet .row", { hasText: "Everything" }).click();
    await toasted(vera, "The file is in your chat with the bot");
    // The bot had never written to her: Telegram asked first, and the file went after her yes.
    same((await calls(vera)).filter(([name]) => name === "requestWriteAccess").length, 1, "Telegram asked whether the bot may write");
    const [file, ...more] = documents(her);
    same(more, [], "one document");
    same([/^non-bank-\d{4}-\d\d-\d\d\.json$/.test(file.document.name), file.document.type, file.caption],
      [true, "application/json", "📦 Your Non Bank data, as you asked."], "the file and its caption");
    const copy = JSON.parse(file.document.text);
    same(copy.expenses.map(({ title, amount, currency }) => [title, amount, currency]), [["Кофе, “два”", 1230, "USD"]], "what the file holds");
    same([copy.app, copy.me], ["non-bank-telegram", { id: `u${her}`, name: "Vera" }], "whose it is");

    // The same moment, the other file: one at a time. On a slow machine the moment can be over before it is asked for, so the server is asked for one just ahead of it.
    let gone = 0;
    await vera.route("**/v2/file_send*", async (route) => {
      await route.fetch();
      gone = documents(her).length;
      await route.continue();
    });
    await setting(vera, "Export").click();
    await vera.locator(".sheet .row", { hasText: "Table" }).click();
    await toasted(vera, "One file at a time");
    same([gone > 0, documents(her).length], [true, gone], "the second one didn't go");

    // Another account with an empty cloud: the file brings the expense there.
    const nina = await enter(6102, "Nina");
    await nina.getByRole("button", { name: "Settings" }).click();
    await nina.locator("#ios-backup").setInputFiles({ name: file.document.name, mimeType: "application/json", buffer: Buffer.from(file.document.text) });
    const sheet = nina.locator(".sheet", { hasText: "Bring this copy back?" });
    await sheet.waitFor();
    const note = await text(sheet)();
    same([note.includes("1 expense."), note.includes("another Telegram account, Vera’s")], [true, true], `what she is asked: ${note}`);
    await sheet.getByRole("button", { name: "Bring back" }).click();
    await toasted(nina, "1 expense is back");
    await nina.evaluate(() => window.telegramBack());
    await becomes(text(nina.locator(".feed .row .money").first()), "$12.30", "Nina has the expense");
    same([...vera.errors, ...nina.errors], [], "errors");
  },

  "a name of one's own, the way to support, and an account deleted for good": async () => {
    const page = await enter(6301, "Petra");
    await split(page, "Mila", "30", "Lunch");
    await becomes(debtsOf(page), ["Mila You $15"], "a split of hers");
    await page.evaluate(() => window.telegramBack());
    await page.locator(".fab").click();
    await page.keyboard.type("5");
    await page.locator(".compose .keypad-done").click();
    await becomes(async () => Object.keys(await page.evaluate(() => window.telegramStorage("cloud"))).length >= 2, true, "an expense of her own, in the cloud");
    // One list for both. Made in the same minute, either may come first.
    await becomes(() => page.locator(".feed .row .row-title").allInnerTexts().then((titles) => titles.sort()), ["Lunch", "My expense"], "her own expense, called as nobody named it, and the split, in one list");

    await page.getByRole("button", { name: "Settings" }).click();
    await page.locator(".settings-name").click();
    await page.locator("#my-name").fill("Pet");
    await page.locator(".name-form").getByRole("button", { name: "Save" }).click();
    await becomes(text(page.locator(".settings-name")), "Pet", "the name she chose");
    await page.reload();
    await page.getByRole("button", { name: "Settings" }).click();
    await becomes(text(page.locator(".settings-name")), "Pet", "kept by the server");

    await setting(page, "Help and support").click();
    same((await calls(page)).find(([name]) => name === "openLink"), ["openLink", "https://non-bank.app/support"], "support is the site's page");

    await setting(page, "Delete account").click();
    await page.locator(".sheet", { hasText: "Delete everything?" }).getByRole("button", { name: "Delete", exact: true }).click();
    await becomes(async () => (await calls(page)).some(([name]) => name === "close"), true, "Telegram is asked to close the app");
    await page.getByText("Everything is deleted").waitFor();
    same(await page.evaluate(() => Object.keys(window.telegramStorage("cloud"))), [], "nothing is left in the Telegram cloud");
    same(await page.evaluate(() => Object.values(window.telegramStorage("device")).some((value) => String(value).includes("Lunch"))), false, "nor on the device");

    // The server has forgotten her: opening the app again is a first visit, under the name from Telegram.
    await page.reload();
    await becomes(text(page.locator(".hero-head h1")), "Who owes whom?", "no splits, and the example of a first visit");
    await page.getByRole("button", { name: "Settings" }).click();
    await becomes(text(page.locator(".settings-name")), "Petra", "the name from Telegram");
    await page.evaluate(() => window.telegramBack());
    same(await page.locator(".feed").count(), 0, "no expenses, and no list to show them in");
    same(page.errors, [], "errors");
  },

  "a thank-you in Stars: the bot makes Telegram's payment form, the app opens it, and the Stars can be had back": async () => {
    const zoe = await enter(5801, "Zoe");
    await zoe.getByRole("button", { name: "Settings" }).click();
    await setting(zoe, "Say thanks").click();
    const sheet = zoe.locator(".sheet");
    await sheet.locator(".tip-size").first().waitFor();
    const opened = async () => (await calls(zoe)).filter(([name]) => name === "openInvoice").map(([, link]) => link);
    // Nobody else here asks for these, and every form has a number of its own.
    const already = botCalls.length;
    const asked = (method) => botCalls.slice(already).filter((call) => call.method === method).map(({ params }) => params);
    const forms = () => asked("createInvoiceLink");
    const first = botCalls.filter(({ method }) => method === "createInvoiceLink").length + 1;
    const form = (n) => `https://t.me/$form${first + n}`;

    // The form is closed without a yes: it was the bot's own, and nothing else happened.
    await zoe.evaluate(() => { window.telegramPays = "cancelled"; });
    await sheet.getByRole("button", { name: "Send 50 Stars" }).click();
    await becomes(opened, [form(0)], "Telegram's form is opened on the link the bot was given");
    same(forms().map(({ title, currency, provider_token, payload, prices }) => [title, currency, provider_token, payload, prices]),
      [["Support Non Bank", "XTR", "", "tip", [{ label: "Thank you", amount: 50 }]]], "what the bot asked Telegram for: Stars, with no payment provider in between");
    await becomes(() => sheet.locator(".tip-size:disabled").count(), 0, "the sizes can be picked again");
    same([await sheet.locator(".tip-state.came").count(), await zoe.locator(".toast").count()], [0, 0], "no thanks, and no complaint");

    // Telegram couldn't take the payment: said, and no thanks.
    await zoe.evaluate(() => { window.telegramPays = "failed"; });
    await sheet.getByRole("button", { name: "Send 150 Stars" }).click();
    await toasted(zoe, "Telegram didn’t take the payment. Nothing was sent.");
    same(await sheet.locator(".tip-state.came").count(), 0, "no thanks for what didn't come");

    // Paid: the app says its thanks at once.
    await zoe.evaluate(() => { window.telegramPays = "paid"; });
    await becomes(() => sheet.locator(".tip-size:disabled").count(), 0, "the sizes can be picked once more");
    await sheet.getByRole("button", { name: "Send 500 Stars" }).click();
    await becomes(text(sheet.locator(".tip-state.came h2")), "Thank you!", "the app's thanks");
    same(await text(sheet.locator(".tip-state.came .tip-text"))(), "500 Stars help keep Non Bank free for everyone.", "for what was sent");
    same([await opened(), forms().map(({ prices }) => prices[0].amount)], [[form(0), form(1), form(2)], [50, 150, 500]], "a form of its own for every try");

    // The bot hears of the payment from Telegram, not from the app: first a question, then the Stars.
    const tell = async (update) => (await fetch(`${site}/tg/webhook`, {
      method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "a-secret-only-for-this-local-test-00" }, body: JSON.stringify(update),
    })).status;
    const from = { id: who(5801), first_name: "Zoe" };
    const chat = { id: from.id, type: "private" };
    const about = { currency: "XTR", total_amount: 500, invoice_payload: "tip" };
    const said = () => botCalls.filter(({ method, params }) => method === "sendMessage" && params.chat_id === chat.id).map(({ params }) => params.text);
    const heard = said().length;
    same(await tell({ pre_checkout_query: { id: "q-1", from, ...about } }), 200, "Telegram asks before it takes the Stars");
    same(await tell({ pre_checkout_query: { id: "q-2", from, ...about, invoice_payload: "something else" } }), 200, "and about a form that isn't ours");
    same(asked("answerPreCheckoutQuery").map(({ pre_checkout_query_id, ok }) => [pre_checkout_query_id, ok]), [["q-1", true], ["q-2", false]], "yes to a thank-you, no to anything else");
    const paid = { message: { message_id: 90, from, chat, successful_payment: { ...about, telegram_payment_charge_id: `charge-${from.id}` } } };
    same([await tell(paid), await tell(paid)], [200, 200], "Telegram says the Stars are taken, and says it again");
    same(said().slice(heard), ["⭐ Thank you! 500 Stars received: it helps keep Non Bank free for everyone."], "the bot's thanks, once");

    // Telegram wants a bot that is paid to answer this.
    await tell({ message: { message_id: 91, from, chat, text: "/paysupport" } });
    same(said().at(-1), "Stars sent to Non Bank are a donation, with nothing in return. If something went wrong with a payment, write to us: https://non-bank.app/support", "where to write about a payment");
    same(zoe.errors, [], "errors");
  },

  "a photo sent to the bot's chat is on the screen of the app one tap later, and only for its sender": async () => {
    // Telegram tells the bot of a photo; the bot answers with a button.
    const already = botCalls.length;
    const files = () => botCalls.slice(already).filter(({ method }) => method === "getFile").map(({ params }) => params.file_id);
    const update = { message: { message_id: 77, from: { id: who(5701), first_name: "Ira" }, chat: { id: who(5701), type: "private" }, photo: [{ file_id: "thumb", file_size: 800 }, { file_id: "receipt-full", file_size: 140_000 }] } };
    const told = await fetch(`${site}/tg/webhook`, {
      method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "a-secret-only-for-this-local-test-00" }, body: JSON.stringify(update),
    });
    same(told.status, 200, "the bot took the update");
    const answer = botCalls.find(({ method, params }) => method === "sendMessage" && params.chat_id === who(5701));
    same([answer.params.text, answer.params.reply_parameters.message_id, answer.params.reply_markup.inline_keyboard[0][0].text],
      ["🧾 A receipt? I’ll read what is on it, and you say who had what.", 77, "Split it"], "its answer, under the photo");
    const start = new URL(answer.params.reply_markup.inline_keyboard[0][0].url).searchParams.get("startapp");
    same(/^f_[0-9A-Za-z]{16}$/.test(start), true, "the button opens the app on that photo");

    // The tap: the app opens on the scanner, already holding the photo. Reading it is another service's part, which this test has none of.
    let asked = 0;
    const ira = await enter(5701, "Ira", start, async (route) => {
      if (route.request().url().endsWith("/v2/photo_get")) asked += 1;
      await route.continue();
    });
    const uploads = [];
    await ira.route("**/v1/parse-receipt", (route) => {
      uploads.push(route.request().headers()["content-type"] ?? "");
      return route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"no_provider"}' });
    });
    await becomes(text(scanner(ira).locator("h2")), "Scan a receipt", "straight to the scanner");
    await becomes(text(scanner(ira).locator(".scan-failed")), "The reader isn’t answering It’s not your photo. Try again in a minute, or type the lines in.", "the photo came; what reads it is not here, and the app says which it is", 20_000);
    same(asked, 1, "one photo, asked for once");
    // It was a picture the browser could open, and it went on to be read like one from the camera.
    same([uploads.length > 0, uploads.every((type) => type.startsWith("multipart/form-data"))], [true, true], "handed to the scanner");
    same(files(), ["receipt-full"], "Telegram was asked for the largest size of it");
    // From here it is the scanner as ever: another photo, or the lines by hand.
    same(await scanner(ira).locator(".scan-choose .button").count(), 2, "camera and gallery");
    // Other troubles have their own words: the day's scans used up, and no connection at all.
    const picture = { name: "receipt.png", mimeType: "image/png", buffer: PICTURE };
    await ira.unroute("**/v1/parse-receipt");
    await ira.route("**/v1/parse-receipt", (route) => route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "device_rate_limited", reset_at: Math.floor(Date.now() / 1000) + 86_400 }) }));
    await scanner(ira).locator("#scan-gallery").setInputFiles(picture);
    await becomes(text(scanner(ira).locator(".scan-failed b")), "No scans left for today", "the limit of the day");
    same((await text(scanner(ira).locator(".scan-failed p"))()).startsWith("There are more tomorrow."), true, "and when there are more");
    await ira.unroute("**/v1/parse-receipt");
    await ira.route("**/v1/parse-receipt", (route) => route.abort());
    await scanner(ira).locator("#scan-gallery").setInputFiles(picture);
    await becomes(text(scanner(ira).locator(".scan-failed b")), "No connection", "nothing went out");

    // Someone else with the same button gets nothing, and is told so in the app's words.
    const eve = await enter(5702, "Eve", start);
    await becomes(text(scanner(eve).locator(".scan-failed b")), "That photo is no longer here", "not hers to see");
    same(files().length, 1, "Telegram was not asked on her behalf");
    same([ira.errors, eve.errors], [[], []], "errors");
  },

  "a split that repeats is made by the server when its moment has come, and everyone in it hears of it": async () => {
    const alex = await enter(5601, "Alex");
    await split(alex, "Dan", "10", "First");
    await becomes(debtsOf(alex), ["Dan You $5"], "a friend to plan with");
    // The app plans for ten in the morning. Here the moment is three seconds away, so its request is made by hand.
    const plan = `planlive${who(5601)}`;
    const made = await alex.evaluate(async (plan) => {
      const call = (method, input) => fetch(`/v2/${method}`, {
        method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: JSON.stringify(input),
      }).then((response) => response.json());
      await call("me_save", { canWrite: true });
      const { result } = await call("sync", {});
      const at = Math.floor(Date.now() / 1000) + 3;
      const members = [{ id: result.me.id, paid: 3000, owed: 1500 }, { id: result.people.find(({ name }) => name === "Dan").id, paid: 0, owed: 1500 }];
      const cinema = { kind: "expense", mode: "equal", title: "Cinema", emoji: "🎬", category: "entertainment", note: "", currency: "USD", total: 3000, members };
      const saved = await call("plan_save", { id: plan, base: 0, rule: { every: "day", time: "10:00" }, split: cinema, at: [at, at + 86_400] });
      const { result: after } = await call("sync", {});
      return { saved, plans: after.plans.map(({ id, made: count, next }) => [id, count, next === at]) };
    }, plan);
    same(made, { saved: { result: { version: 1 } }, plans: [[plan, 0, true]] }, "the plan is taken, and its owner sees it");
    const told = () => botCalls.filter(({ method, params }) => method === "sendMessage" && params.chat_id === who(5601)).map(({ params }) => params.text);
    same(told(), [], "nothing before its moment");

    // The moment passes. The run comes by every minute, and with every request that changes something.
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await alex.evaluate(() => fetch("/v2/me_save", {
      method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: "{}",
    }));
    await becomes(async () => told(), ["🔁 “Cinema” is added again, $30 in total.\nYou get back $15."], "its owner is told");
    // The app has it at its next look, as a split like any other, whose card says that it comes back.
    await alex.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await alex.evaluate(() => window.telegramBack());
    await alex.locator(".home-page .row", { hasText: "Cinema" }).click();
    await becomes(text(alex.locator(".split-repeats")), "Repeats: Every day", "the card of what it made");
    await becomes(debtsOf(alex), ["Dan You $15"], "and the debt it brought");
    // Once, however often the run comes by.
    await alex.evaluate(() => fetch("/v2/me_save", {
      method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: "{}",
    }));
    await alex.waitForTimeout(800);
    same(told().length, 1, "one split, one message");
    await alex.locator(".split-repeats").click();
    await alex.locator(".sheet").getByRole("button", { name: "Stop repeating" }).click();
    await toasted(alex, "It won’t be added again");
    same(await alex.evaluate(() => fetch("/v2/sync", {
      method: "POST", headers: { "content-type": "application/json", authorization: `tma ${window.Telegram.WebApp.initData}` }, body: "{}",
    }).then((response) => response.json()).then(({ result }) => result.plans)), [], "stopped, on the server too");
    same(alex.errors, [], "errors");
  },

  "a month later the copy comes by itself": async () => {
    const page = await enter(6201, "Olga");
    await page.locator(".fab").click();
    await page.keyboard.type("8");
    await page.locator(".compose .keypad-done").click();
    await becomes(text(page.locator(".feed .row .money").first()), "$8", "the expense is saved");
    // The bot may write to her: she turns the monthly copy off and on again, and Telegram asks.
    await page.getByRole("button", { name: "Settings" }).click();
    const copies = page.getByRole("switch", { name: "Monthly copy" });
    same(await copies.getAttribute("aria-checked"), "false", "off until the bot may write");
    await copies.click();
    await becomes(() => copies.getAttribute("aria-checked"), "true", "on");
    // She looks away and comes back, as anyone does: that is when the app counts its days from.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(() => page.evaluate(() => JSON.stringify(window.telegramStorage("cloud")).includes("backupAt")), true, "the wait began");
    same(documents(who(6201)), [], "nothing on the first day");

    // Thirty-one days on, she opens the app again.
    await page.clock.setFixedTime(Date.now() + 31 * 86_400_000);
    await page.reload();
    await becomes(async () => documents(who(6201)).length, 1, "the copy came");
    const [{ document, caption }] = documents(who(6201));
    same([/^non-bank-copy-\d{4}-\d\d-\d\d\.json$/.test(document.name), caption.includes("every month")], [true, true], "named and explained as a copy");
    same(JSON.parse(document.text).expenses.map(({ amount }) => amount), [800], "with her expense in it");
    // And once: opening the app again the same day brings no second one.
    await page.reload();
    await becomes(text(page.locator(".hero-head h1")), "Who owes whom?", "open again");
    await page.waitForTimeout(700);
    same(documents(who(6201)).length, 1, "one copy");
    same(page.errors, [], "errors");
  },

  "an address is watched by the phone itself: it asks the public indexes, a busy one costs only the list of transfers, and the server hears of none of it": async () => {
    const rates = (route) => route.fulfill({
      contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ base: "USD", updated_at: new Date().toISOString(), rates: { USD: 1, EUR: 0.9, ETH: 0.0005, BTC: 0.00002 } }),
    });
    const page = await enter(7301, "Wanda", undefined, undefined, rates);
    /** Everything the app told the server. */
    const sent = [];
    page.on("request", (request) => { if (request.url().includes("/v2/")) sent.push(request.postData() ?? ""); });
    const ETH = "0x1111111111111111111111111111111111111111";
    const BTC = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";
    /** What the indexes were asked, and how: they stand in for the public ones, which this test leaves in peace. */
    const asked = [];
    const answer = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    // The nodes of Ethereum and its kin: a quarter of a coin on the first of them, and nothing anywhere else.
    await page.route(/^https:\/\/[a-z0-9-]+\.publicnode\.com\//, (route) => {
      const request = route.request();
      const host = new URL(request.url()).host;
      const parts = JSON.parse(request.postData());
      asked.push([host, request.method(), request.headers()["content-type"], parts.slice(0, 3).map(({ method }) => method).join(" ")]);
      const used = host === "ethereum-rpc.publicnode.com";
      return answer(route, parts.map(({ id }) => ({ jsonrpc: "2.0", id, result: used && id === 0 ? "0x3782dace9d90000" : used && id === 1 ? "0x5" : "0x0" })));
    });
    // The index that lists what happened there says it is asked too often, as it does to many at once.
    await page.route(/^https:\/\/api\.routescan\.io\//, (route) => {
      const url = new URL(route.request().url());
      asked.push([url.host, route.request().method(), url.searchParams.get("action")]);
      return answer(route, { message: "Too many requests" }, 429);
    });
    await page.route(/^https:\/\/mempool\.space\//, (route) => {
      const url = new URL(route.request().url());
      const list = url.pathname.endsWith("/txs");
      asked.push([url.host, route.request().method(), list ? "txs" : "address"]);
      return answer(route, list ? [{
        txid: "5f".repeat(32), fee: 500, status: { confirmed: true, block_time: Math.floor(Date.now() / 1000) - 3600 },
        vin: [{ prevout: { scriptpubkey_address: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", value: 200_000 } }],
        vout: [{ scriptpubkey_address: BTC, value: 150_000 }, { scriptpubkey_address: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", value: 49_500 }],
      }] : { address: BTC, chain_stats: { funded_txo_sum: 150_000, spent_txo_sum: 0 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 } });
    });

    // The wallets are a part of the app that comes in a file of its own, from Settings.
    await page.getByRole("button", { name: "Settings" }).click();
    await setting(page, "Crypto wallets").click();
    await becomes(text(page.locator(".wallets .empty h2")), "Watch a wallet", "the page of wallets, with none yet");
    same(asked, [], "nobody is asked anything before there is an address");
    const add = async (address) => {
      await page.getByRole("button", { name: "Add an address" }).click();
      const form = page.locator(".sheet .wallet-form");
      // In the place where the demo has addresses to try stand the coins of all six networks and their names: no room is left empty over the field for the name or under it.
      same([await form.locator(".wallet-kinds .coin-tile").count(), await form.locator(".wallet-kinds button").count(), await text(form.locator(".wallet-kinds small"))()],
        [6, 0, "TON, Bitcoin, Ethereum, TRON, Solana, Litecoin"], "whose addresses can be watched");
      const air = await form.evaluate((node) => {
        const box = (css) => node.querySelector(css).getBoundingClientRect();
        return [box(".wallet-kinds").top - box("#wallet-address").bottom, box("#wallet-name").top - box(".wallet-kinds small").bottom].map(Math.round);
      });
      same([Math.abs(air[0] - air[1]) <= 3, Math.max(...air) <= 24], [true, true], `as much air over them as under, and not much of it: ${air}`);
      await form.locator("#wallet-address").fill(address);
      await form.getByRole("button", { name: "Add", exact: true }).click();
    };
    await add(ETH);
    const wallet = page.locator(".layer.wallet");
    await becomes(text(wallet.locator(".card-amount")), "$500", "what it holds, as the nodes told the phone");
    const nodes = asked.filter(([host]) => host.endsWith(".publicnode.com"));
    same([nodes.length, [...new Set(nodes.map((one) => one.slice(1).join(" | ")))]], [10, ["POST | application/json | eth_getBalance eth_getTransactionCount eth_call"]],
      "each of the ten networks was asked once, the way a node is asked");
    // Twice refused, the index is left alone: the balance is there, and the page says what isn't.
    await becomes(text(wallet.locator(".wallet-says").first()), "Ethereum: the latest transfers couldn’t be fetched just now.", "what the busy index costs");
    same([asked.filter(([host]) => host === "api.routescan.io").map(([, , action]) => action), await wallet.getByRole("heading", { name: "Transfers", exact: true }).count()], [["txlist", "txlist"], 0],
      "it was asked once and once more, and no list of transfers is made up");

    // Another network, another index: what came to the address is an income among the expenses.
    await page.evaluate(() => window.telegramBack());
    await add(BTC);
    await becomes(text(wallet.locator(".card-amount")), "$75", "the second address");
    await becomes(() => wallet.locator(".move-row").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim())), ["🙂 From bc1qar…5mdq +BTC 0.0015 $75"], "what happened there");
    same(asked.filter(([host]) => host === "mempool.space").map((one) => one.slice(1).join(" ")), ["GET address", "GET txs"], "asked of Bitcoin's index, plainly");
    await page.evaluate(() => window.telegramBack());
    await page.evaluate(() => window.telegramBack());
    await page.evaluate(() => window.telegramBack());
    const near = page.locator(".home-page .section", { has: page.getByRole("heading", { name: "Wallets", exact: true }) });
    await becomes(() => near.locator(".row").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim())), ["Ethereum wallet 0x1111…1111 $500 ETH 0.25", "Bitcoin wallet bc1qxy…0wlh $75 BTC 0.0015"], "both on the first page");
    await becomes(text(page.locator(".feed .row").first()), "🙂 From bc1qar…5mdq +BTC 0.0015 $75", "and the transfer among the expenses");

    // The addresses are the user's own notes, in their Telegram cloud; the server is told nothing of them.
    await becomes(() => page.evaluate(([a, b]) => { const kept = JSON.stringify(window.telegramStorage("cloud")); return [kept.includes(a), kept.includes(b)]; }, [ETH, BTC]), [true, true], "kept in the cloud of Telegram");
    same(sent.some((body) => body.includes(ETH) || body.includes(BTC) || body.includes("wallet")), false, "the server never heard of them");

    // Opened again, the app shows what it saw last, and asks nobody again so soon.
    const before = asked.length;
    await page.reload();
    await becomes(() => near.locator(".row").count(), 2, "there after a restart");
    await becomes(text(page.locator(".feed .row").first()), "🙂 From bc1qar…5mdq +BTC 0.0015 $75", "with what happened");
    await page.waitForTimeout(600);
    same(asked.length, before, "from the phone's own memory");
    same(page.errors, [], "errors");
  },

  "what happened at an address long ago is read page after page and kept in the browser's own database: after a restart it is all there, and nobody is asked for it again": async () => {
    const page = await enter(7305, "Wendy", undefined, undefined, (route) => route.fulfill({
      contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ base: "USD", updated_at: new Date().toISOString(), rates: { USD: 1, EUR: 0.9, USDT: 1, TRX: 4 } }),
    }));
    const ME = "TM6eu67jyEXUd2Gz4s9jekJtEuZrbNszJP";
    const TETHER = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
    const SHOP = "TXrVsWu5hRVEs6yENeoGg5dkAuGX4bnPR6";
    // 430 payments in dollars, a day apart: the index gives fifty at once, and two hundred when it is asked what came before a moment.
    const now = Date.now();
    const all = Array.from({ length: 430 }, (_, n) => ({
      transaction_id: n.toString(16).padStart(64, "0"), block_timestamp: now - 3_600_000 - n * 86_400_000, from: n % 7 === 0 ? SHOP : ME, to: n % 7 === 0 ? ME : SHOP,
      value: String((n % 9 + 1) * 1_000_000), type: "Transfer", token_info: { address: TETHER, symbol: "USDT", decimals: 6 },
    }));
    /** What TRON's index was asked: which list, how many, and up to when. It stands in for the public one, which this test leaves in peace. */
    const asked = [];
    await page.route(/^https:\/\/api\.trongrid\.io\//, (route) => {
      const url = new URL(route.request().url());
      const list = url.pathname.endsWith("/trc20") ? "tokens" : url.pathname.endsWith("/transactions") ? "coin" : "account";
      const [limit, until] = [Number(url.searchParams.get("limit")), url.searchParams.get("max_timestamp")];
      asked.push([list, limit || "", until === null ? "" : "before"].join(" ").trim());
      const body = list === "account" ? { success: true, data: [{ balance: 5_000_000, trc20: [{ [TETHER]: "250000000" }] }] }
        : { success: true, data: list === "coin" ? [] : all.filter((row) => until === null || row.block_timestamp <= Number(until)).slice(0, limit) };
      return route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    });
    /** What the browser's database keeps of the wallets, and what Telegram's store on the device does. */
    const kept = () => page.evaluate(async () => {
      const device = Object.entries(window.telegramStorage("device")).filter(([key, value]) => key.includes(".wallet.") && value !== "").length;
      // Asking for a database that isn't there would make an empty one.
      if (!(await indexedDB.databases()).some(({ name }) => name === "nonbank")) return { database: null, device };
      return new Promise((resolve) => {
        const open = indexedDB.open("nonbank");
        open.onsuccess = () => {
          const store = open.result.transaction("kept").objectStore("kept");
          const [keys, values] = [store.getAllKeys(), store.getAll()];
          values.onsuccess = () => {
            open.result.close();
            resolve({ database: keys.result.map((key, i) => [String(key).split(".")[1], values.result[i].moves.length, Object.keys(values.result[i].back).join()]), device });
          };
        };
      });
    });

    await page.getByRole("button", { name: "Settings" }).click();
    await setting(page, "Crypto wallets").click();
    await page.getByRole("button", { name: "Add an address" }).click();
    const form = page.locator(".sheet .wallet-form");
    await form.locator("#wallet-address").fill(ME);
    await form.getByRole("button", { name: "Add", exact: true }).click();
    const wallet = page.locator(".layer.wallet");
    await becomes(text(wallet.locator(".card-amount")), "$251.25", "what it holds");
    // The latest fifty at once; then the rest by itself, two hundred at a time, until a page isn't full.
    await becomes(text(wallet.locator(".wallet-whole")), "That’s the whole history of this address.", "all of it has been read", 30_000);
    same(asked, ["account", "coin 50", "tokens 50", "coin 200 before", "tokens 200 before", "coin 200 before", "tokens 200 before"],
      "the index was asked for the latest, and twice for what came before");
    // Kept where there is room for it: in the browser's database, and not in the few megabytes Telegram gives a device.
    await becomes(kept, { database: [["wallet", 430, "tron"]], device: 0 }, "all 430 are kept in the database", 12_000);

    // Opened again so soon, the app shows all of it from there and asks nobody.
    const before = asked.length;
    await page.reload();
    const near = page.locator(".home-page .section", { has: page.getByRole("heading", { name: "Wallets", exact: true }) });
    await becomes(() => near.locator(".row").count(), 1, "the wallet is there after a restart");
    await near.locator(".row").click();
    await becomes(text(wallet.locator(".wallet-whole")), "That’s the whole history of this address.", "with its whole history");
    await wallet.locator(".scroll").evaluate((node) => node.scrollTo(0, node.scrollHeight));
    const oldest = () => wallet.locator(".day").last().evaluate((node, at) => new Date(Date.parse(node.innerText)).toDateString() === new Date(at).toDateString(), all.at(-1).block_timestamp);
    await becomes(oldest, true, "down to the first of them, 429 days ago");
    same(asked.length, before, "and the index wasn't asked again");

    // A phone that an earlier version of the app left its latest three hundred on, in Telegram's store: they are shown at once, the rest is read, and all of it moves to the database.
    await page.evaluate(() => new Promise((resolve) => {
      const open = indexedDB.open("nonbank");
      open.onsuccess = () => {
        const change = open.result.transaction("kept", "readwrite");
        const store = change.objectStore("kept");
        const keys = store.getAllKeys();
        keys.onsuccess = () => {
          const key = keys.result[0];
          const value = store.get(key);
          value.onsuccess = () => {
            const { back: _, ...was } = value.result;
            const device = JSON.parse(localStorage.getItem("device") ?? "{}");
            device[key] = JSON.stringify({ ...was, at: Date.now() - 60_000, moves: was.moves.slice(0, 300) });
            localStorage.setItem("device", JSON.stringify(device));
            store.delete(key);
          };
        };
        change.oncomplete = () => { open.result.close(); resolve(); };
      };
    }));
    same(await kept(), { database: [], device: 1 }, "as that version left it");
    await page.reload();
    await becomes(() => near.locator(".row").count(), 1, "the wallet is there");
    await becomes(kept, { database: [["wallet", 430, "tron"]], device: 0 }, "read to its beginning again, and moved to where there is room", 30_000);
    same(asked.slice(before), ["account", "coin 50", "tokens 50", "coin 200 before", "tokens 200 before", "coin 200 before", "tokens 200 before"], "asked once more, from the latest on");

    // The database is taken from under the app, as a system does with one that was out of sight for long: the next thing to keep opens it anew.
    await page.evaluate(() => new Promise((resolve, reject) => {
      const gone = indexedDB.deleteDatabase("nonbank");
      gone.onsuccess = () => resolve();
      gone.onerror = gone.onblocked = () => reject(new Error("the database is held and can't be taken away"));
    }));
    same(await kept(), { database: null, device: 0 }, "nothing is kept anywhere");
    await near.locator(".row").click();
    await wallet.getByRole("button", { name: "Refresh", exact: true }).first().click();
    await becomes(kept, { database: [["wallet", 430, "tron"]], device: 0 }, "what the app knows is kept again, in a database opened anew", 12_000);
    same(page.errors, [], "errors");
  },

  "what happened at an address on Base is asked by the server, whose key stays there: the phone is told, network by network, what came of it": async () => {
    const page = await enter(7302, "Walter", undefined, undefined, (route) => route.fulfill({
      contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ base: "USD", updated_at: new Date().toISOString(), rates: { USD: 1, EUR: 0.9, USDC: 1, ETH: 0.0005, POL: 4 } }),
    }));
    /** What the app asked the server about wallets, all that came back to it from anywhere, and how much the index had been asked before. */
    const [asked, answers, earlier] = [[], [], indexCalls.length];
    page.on("request", (request) => { if (request.url().endsWith("/v2/wallet_moves")) asked.push(JSON.parse(request.postData())); });
    page.on("response", (response) => { if (response.url().includes("/v2/")) answers.push(response.text().catch(() => "")); });
    // The nodes: used on three networks, of the ten; dollars on one of them, and only the network's own coin on the others.
    await page.route(/^https:\/\/[a-z0-9-]+\.publicnode\.com\//, (route) => {
      const node = new URL(route.request().url()).host.split(".")[0];
      const used = ["base-rpc", "polygon-bor-rpc", "arbitrum-one-rpc"].includes(node);
      const said = JSON.parse(route.request().postData()).map(({ id, method, params: [call] }) => ({
        jsonrpc: "2.0", id, result: !used ? "0x0" : method === "eth_getTransactionCount" ? "0x2" : method === "eth_getBalance" ? "0x16345785d8a0000" // a tenth of a coin
          : node === "base-rpc" && call.to === "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" ? `0x${(150e6).toString(16)}` : "0x0",
      }));
      return route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(said) });
    });
    await page.getByRole("button", { name: "Settings" }).click();
    await setting(page, "Crypto wallets").click();
    await page.getByRole("button", { name: "Add an address" }).click();
    await page.locator("#wallet-address").fill(WATCHED);
    await page.locator(".sheet .wallet-form").getByRole("button", { name: "Add", exact: true }).click();
    const wallet = page.locator(".layer.wallet");
    await becomes(() => wallet.locator(".move-row").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim())),
      ["🙂 To 0x5555…5555 Base −USDC 50 $50", "🙂 From 0x4444…4444 Base +USDC 200 $200"], "what happened on Base");
    same(await wallet.locator(".wallet-says").evaluateAll((all) => all.map((line) => line.innerText.replace(/\s+/g, " ").trim()).slice(0, 2)),
      ["Arbitrum: the latest transfers couldn’t be fetched just now.", "Polygon: only the balance is read for now, transfers aren’t."], "and what isn't known of the others, and why");

    // The app told the server the address and where it was used, once. The server had the key for the index, and nobody else has seen it.
    same(asked, [{ address: WATCHED, networks: ["base", "arbitrum", "polygon"] }], "what the server was asked");
    // Other checks ask it too, at the same time: about Solana.
    const calls = indexCalls.slice(earlier).filter(({ url }) => url !== "/solana");
    same([calls.map(({ url }) => url).sort(), calls.every(({ key }) => key === `Bearer ${INDEX_KEY}`)], [["/arb", "/base", "/polygon"], true], "what it asked in its turn, and with what");
    const heard = (await Promise.all(answers)).join("\n");
    same([heard.includes("0x4444"), heard.includes(INDEX_KEY), heard.includes(String(INDEX_PORT))], [true, false, false], "what the phone heard of it");

    // Looked at again, what may have come late is asked about once more, and after that nobody is troubled while nothing changes. The one with a bad day is asked each time.
    const refresh = wallet.locator(".wallet-fresh .link");
    for (const networks of [["base", "arbitrum", "polygon"], ["arbitrum"], ["arbitrum"]]) {
      const before = asked.length;
      await refresh.click();
      await becomes(async () => asked.length, before + 1, "asked again");
      await becomes(text(refresh), "Refresh", "and answered");
      same(asked.at(-1).networks, networks, "only about what may have something new");
    }
    same(await wallet.locator(".move-row").count(), 2, "what is known of Base stays");
    same(page.errors, [], "errors");
  },

  "what happened at an address of Solana is asked by the server, about the wallet and about the place where it keeps its dollars": async () => {
    const page = await enter(7303, "Wanda", undefined, undefined, (route) => route.fulfill({
      contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ base: "USD", updated_at: new Date().toISOString(), rates: { USD: 1, EUR: 0.9, USDC: 1, SOL: 0.02 } }),
    }));
    const [asked, nodes, earlier] = [[], [], indexCalls.length];
    page.on("request", (request) => { if (request.url().endsWith("/v2/wallet_moves")) asked.push(JSON.parse(request.postData())); });
    await page.route("https://solana-rpc.publicnode.com/**", (route) => {
      const { id, method, params: [accounts] } = JSON.parse(route.request().postData());
      nodes.push([method, accounts.length]);
      const value = accounts.map((account) => (account === SOLANA ? { lamports: 649_995_000, data: ["", "base64"] }
        : account === PURSE ? { lamports: 2_039_280, data: { parsed: { type: "account", info: { owner: SOLANA, tokenAmount: { amount: "80000000", decimals: 6 } } } } } : null));
      return route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ jsonrpc: "2.0", id, result: { context: { slot: 1 }, value } }) });
    });
    await page.getByRole("button", { name: "Settings" }).click();
    await setting(page, "Crypto wallets").click();
    await page.getByRole("button", { name: "Add an address" }).click();
    await page.locator("#wallet-address").fill(SOLANA);
    await page.locator(".sheet .wallet-form").getByRole("button", { name: "Add", exact: true }).click();
    const wallet = page.locator(".layer.wallet");
    await becomes(() => wallet.locator(".move-row").evaluateAll((all) => all.map((row) => row.innerText.replace(/\s+/g, " ").trim())), ["🙂 To 7Cafe −SOL 0.25 $12.50", "🙂 From J5friend +USDC 80 $80"], "what it paid, and what came to it");
    await becomes(text(wallet.locator(".card-amount")), "$112.50", "what it holds, the dollars with it");
    same(nodes, [["getMultipleAccounts", 10], ["getMultipleAccounts", 10]], "the phone asked a public node what is held");
    same(asked, [{ address: SOLANA, networks: ["sol"] }, { address: SOLANA, networks: ["sol"], account: PURSE }], "and our server what happened, of each place by itself");
    const calls = indexCalls.slice(earlier).filter(({ url }) => url === "/solana");
    same([calls.map(({ url, body }) => [url, JSON.parse(body)[0].params[0]]).sort((a, b) => (a[1] < b[1] ? -1 : 1)), calls.every(({ key }) => key === `Bearer ${INDEX_KEY}`)], [[["/solana", SOLANA], ["/solana", PURSE]], true], "which asked the index with its key");
    same(page.errors, [], "errors");
  },

  "the stickers are one's own cat, and the bot makes a set of them once it may write to their owner": async () => {
    const page = await enter(7901, "Tessa");
    await becomes(text(page.locator(".hero-head h1")), "Who owes whom?", "the app, for the first time");
    const id = who(7901);
    await page.getByRole("button", { name: "Settings" }).click();
    same(await text(setting(page, "Stickers with your cat"))(), "Stickers with your cat For any chat in Telegram", "the way to the stickers");
    // The pictures come in a file of their own, once the row is tapped. Should it not come, that is said, and the next tap asks for it again.
    let cut = true;
    const fetched = [];
    await page.route(/\/assets\/stickers-[^/]+\.js$/, (route) => { fetched.push(cut); return cut ? route.abort() : route.continue(); });
    await setting(page, "Stickers with your cat").click();
    await toasted(page, "No connection. Try again in a moment.");
    await becomes(() => setting(page, "Stickers with your cat").locator(".spinner").count(), 0, "the row waits for nothing");
    // The browser asks for such a file twice: ahead of its need, and when it is needed.
    same([await page.locator(".sheet").count(), fetched.length > 0, fetched.every((was) => was)], [0, true, true], "and no sheet stands there without its file, which was asked for");
    cut = false;
    await setting(page, "Stickers with your cat").click();
    const sheet = page.locator(".sheet");
    await becomes(text(sheet.locator(".sheet-grip h2")), "Your cat, in stickers", "the sheet, whose code and pictures came when they were asked for");
    const mine = catStickers(`u${id}`);
    await becomes(() => sheet.locator(".sticker img").evaluateAll((all) => all.filter((img) => img.complete && img.naturalWidth === 512).length), 14, "every picture is drawn");
    same(await sheet.locator(".sticker img").evaluateAll((all) => all.map((img) => img.src)), mine.map(({ png }) => `data:image/png;base64,${Buffer.from(png).toString("base64")}`), "her own stickers, as core draws them");

    // She has never written to the bot, and Telegram makes a set only for whom the bot may write to: it refuses, she is asked, and with her yes the set is made.
    strangers.add(String(id));
    const earlier = botCalls.length;
    await sheet.getByRole("button", { name: "Add to Telegram" }).click();
    const links = async () => (await calls(page)).filter(([name]) => name === "openTelegramLink").map(([, link]) => link);
    await becomes(async () => (await links()).length, 1, "Telegram is sent to the set");
    const asked = botCalls.slice(earlier).filter(({ method }) => method.includes("Sticker"));
    same(asked.map(({ method }) => method), ["createNewStickerSet", "createNewStickerSet"], "the bot asked twice: before her yes, and after it");
    same((await calls(page)).filter(([name]) => name === "requestWriteAccess").length, 1, "she was asked by Telegram, once");
    const { params } = asked[1];
    same([params.user_id, /^cat_[a-z0-9]{12}_by_test_bot$/.test(params.name), params.title], [String(id), true, "My cat · @test_bot"], "whose set it is, and what it is called");
    same(await links(), [`https://t.me/addstickers/${params.name}`], "where Telegram is sent");
    same(JSON.parse(params.stickers).map(({ sticker, format, emoji_list }) => [sticker, format, emoji_list.length > 0]), mine.map((_, at) => [`attach://s${at}`, "static", true]), "fourteen stickers, each with its signs");
    same(mine.map((_, at) => params[`s${at}`]), mine.map(({ name, png }) => ({ name: `${name}.png`, type: "image/png", text: new TextDecoder().decode(png) })), "and the very pictures she was shown");
    await sheet.waitFor({ state: "detached" });
    same(await page.evaluate(() => window.toasts), [], "with nothing more said on the way: no complaint");

    // Asked again, the bot looks whether the set is still there, and makes nothing new.
    const then = botCalls.length;
    await setting(page, "Stickers with your cat").click();
    await sheet.getByRole("button", { name: "Add to Telegram" }).click();
    await becomes(async () => (await links()).length, 2, "Telegram is sent there again");
    same((await links())[1], `https://t.me/addstickers/${params.name}`, "to the same set");
    same(botCalls.slice(then).filter(({ method }) => method.includes("Sticker")).map(({ method, params: asked }) => [method, asked.name]), [["getStickerSet", params.name]], "which the bot only looked up");
    same(page.errors, [], "errors");
  },

  "a first start without a connection offers to try again": async () => {
    let cut = true;
    const page = await enter(7001, "Goran", undefined, (route) => (cut ? route.abort() : route.continue()));
    await page.getByText("Couldn’t load your splits").waitFor();
    cut = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await becomes(text(page.locator(".hero-head h1")), "Who owes whom?", "loaded");
    same(page.errors, [], "errors");
  },

  "what the first screen can do without comes in files of its own: by itself once the app stands, and it is said if it can't": async () => {
    const fetched = [];
    let cut = true;
    const later = (route) => (cut ? route.abort() : route.continue());
    const page = await open(url, {
      before: async (page) => {
        page.on("request", (request) => {
          const [, name] = /\/assets\/([A-Za-z]+)[^/]*\.js$/.exec(request.url()) ?? [];
          if (name) fetched.push(name);
        });
        await page.route("**/assets/Settings-*.js", later);
        await page.route("**/assets/scanner-*.js", later);
        await page.route("**/assets/Flow-*.js", later);
        await page.route("https://telegram.org/**", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
        await page.route(/^https:\/\/currency-backend\./, (route) => route.abort());
        await page.addInitScript(standIn, signedIn(TOKEN, { id: who(7004), first_name: "Lena", language_code: "en" }));
      },
    });
    await becomes(text(page.locator(".hero-head h1")), "Who owes whom?", "the app stands");
    // One script is all the page asks for by itself: the first screen is whole in it.
    const served = await (await fetch(url)).text();
    same([served.match(/<script type="module"/g)?.length, served.includes("modulepreload")], [1, false], "the page starts from one script");
    same(fetched[0], "index", "and that is the app");
    // What comes later is asked for a moment after, by nobody's tap.
    await becomes(async () => ["Settings", "scanner", "Flow"].every((name) => fetched.includes(name)), true, "the settings, the reader of receipts and the steps of a split are fetched ahead");

    // They couldn't be fetched. Each says so in its own place, and the rest of the app is none the worse.
    await page.getByRole("button", { name: "Settings" }).click();
    await becomes(text(page.locator(".layer .empty h2").last()), "No connection", "no settings without their file");
    cut = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await becomes(text(page.locator(".settings-name")), "Lena", "the settings, once their file could be fetched");
    await page.evaluate(() => window.telegramBack());

    // The steps of a split: the expense stays as it is, and the notice leads to one more try.
    cut = true;
    await page.locator(".fab").click();
    await page.locator(".compose .keypad").getByRole("button", { name: "7", exact: true }).click();
    await way(page, "Split evenly");
    await becomes(text(page.locator(".toast")), "No connection Try again", "no steps without their file");
    same([await page.locator(".flow").count(), await page.locator(".compose .keypad").count(), (await text(page.locator(".compose-sum"))()).replace(" ", "")], [0, 1, "$7"], "the expense is as it was");
    cut = false;
    await page.locator(".toast").getByRole("button", { name: "Try again" }).click();
    await becomes(text(step(page).locator(".step-title")), "Who to split with", "the steps, once their file could be fetched");
    await page.evaluate(() => window.telegramBack());
    await page.locator(".flow").waitFor({ state: "detached" });
    await page.keyboard.press("Backspace");

    cut = true;
    const picture = { name: "receipt.png", mimeType: "image/png", buffer: PICTURE };
    await page.route("**/v1/parse-receipt", (route) => route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"no_provider"}' }));
    await page.locator(".compose .compose-tools").getByRole("button", { name: "Scan a receipt", exact: true }).click();
    await scanner(page).locator("#scan-gallery").setInputFiles(picture);
    await becomes(text(scanner(page).locator(".scan-failed b")), "No connection", "no reading without the reader");
    cut = false;
    await scanner(page).locator("#scan-gallery").setInputFiles(picture);
    await becomes(text(scanner(page).locator(".scan-failed b")), "The reader isn’t answering", "the reader came, and went to the server with the photo");
    same(page.errors, [], "errors");
  },

  "the app opens with a picture: a balloon that brings the user's cat, and leaves once there is something to show": async () => {
    /** What is asked for waits here until the check lets it go. */
    const gate = () => { let open; const opened = new Promise((resolve) => { open = resolve; }); return { open, opened }; };
    let [data, script, letters] = [gate(), gate(), gate()];
    script.open();
    const page = await open(url, {
      before: async (page) => {
        await page.route("**/v2/**", async (route) => { await data.opened; await route.continue(); });
        await page.route("**/assets/index-*.js", async (route) => { await script.opened; await route.continue(); });
        await page.route("**/*.woff2", async (route) => { await letters.opened; await route.continue(); });
        // Whether the letters of the page are there as the picture leaves.
        await page.addInitScript(() => new MutationObserver(() => { window.lettered ??= document.fonts.status; }).observe(document, { subtree: true, attributeFilter: ["data-over"] }));
        await page.route("https://telegram.org/**", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
        await page.route(/^https:\/\/currency-backend\./, (route) => route.abort());
        await page.addInitScript(standIn, signedIn(TOKEN, { id: who(7010), first_name: "Olga", language_code: "ru" }));
      },
    });
    const cat = page.locator("#splash .splash-cat > svg");
    const asked = async (name) => (await calls(page)).filter(([each]) => each === name);
    // While the server is waited for: the balloon with her cat on it, and Telegram was told to show that.
    await cat.waitFor();
    same([(await asked("ready")).length > 0, (await asked("setHeaderColor"))[0], await page.locator(".home").count()], [true, ["setHeaderColor", "#cfbdf5"], 0], "the picture alone");
    data.open();
    // The page is there before the letters it is written with: in others its heading may take two lines, and the cat would come to a place that isn't its own.
    await page.locator(".home-page").waitFor({ state: "attached" });
    letters.open();
    await page.locator("#splash").waitFor({ state: "detached" });
    same(await page.evaluate(() => window.lettered), "loaded", "the letters were waited for");
    same([await page.locator(".seesaw-me").evaluate((me) => getComputedStyle(me).visibility), (await page.locator(".home-page").innerText()) !== ""], ["visible", true], "the cat stands under the seesaw, the page is there");
    const stands = await page.locator(".seesaw-me").boundingBox();

    // The next time the page knows the cat and its place before the app has come at all.
    [data, script, letters] = [gate(), gate(), gate()];
    void page.reload({ waitUntil: "commit" });
    await page.waitForFunction(() => document.querySelector("#splash .splash-cat > svg") && document.querySelector("#root")?.childElementCount === 0);
    const place = await page.locator("#splash .splash-fly").evaluate((fly) => { fly.style.animation = "none"; return fly.getBoundingClientRect().top; });
    same(Math.abs(place - (stands.y + stands.height)) < 1, true, `over its own place: ${place} and ${stands.y + stands.height}`);
    script.open();
    data.open();
    // This time the letters don't come at all. They are not worth more than a moment.
    await page.locator("#splash").waitFor({ state: "detached" });
    same(await page.evaluate(() => window.lettered), "loading", "the app is there without them");
    letters.open();
    same(page.errors, [], "errors");
  },

  "the picture the app opens with holds still while Telegram makes the window taller, and nothing else comes to the page as it leaves": async () => {
    let [answer, opened] = [];
    const hold = () => { opened = new Promise((resolve) => { answer = resolve; }); };
    hold();
    // Telegram opens an app over the lower half of the screen, and pulls it up to the top once it is told to.
    const [low, tall] = [{ width: 390, height: 520 }, { width: 390, height: 780 }];
    const page = await open(url, {
      where: { locale: "en-US", timezoneId: "UTC", viewport: low },
      before: async (page) => {
        await page.route("**/v2/**", async (route) => { await opened; await route.continue(); });
        await page.route("https://telegram.org/**", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
        await page.route(/^https:\/\/currency-backend\./, (route) => route.abort());
        await page.addInitScript(standIn, signedIn(TOKEN, { id: who(7013), first_name: "Ines", language_code: "en" }));
        // What the first page can stand without comes to it later (`useAfterwards`), and must not come in the middle of the landing.
        await page.addInitScript(() => {
          window.meanwhile = [];
          new MutationObserver((changes) => {
            if (!document.querySelector("#splash[data-over]")) return;
            for (const { addedNodes } of changes) for (const node of addedNodes) if (node instanceof Element && node.matches(".air, .walk-cat")) window.meanwhile.push(node.className);
          }).observe(document, { subtree: true, childList: true });
        });
      },
    });
    /** Where the balloon and the name of the app stand before they move, how tall the picture takes the window to be, and how much of the window its sky covers. */
    const picture = () => page.evaluate(() => {
      const top = (name) => Math.round(parseFloat(getComputedStyle(document.querySelector(`#splash ${name}`)).top));
      return [top(".splash-fly"), top(".splash-name"), document.getElementById("splash").style.getPropertyValue("--h"), document.querySelector(".splash-sky").getBoundingClientRect().height >= innerHeight];
    });
    const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem("nb-splash")));
    await page.locator("#splash .splash-cat > svg").waitFor();
    same(await picture(), [250, 422, "520px", true], "in a window that is not yet as tall as it will be");
    await page.setViewportSize(tall);
    same(await picture(), [250, 422, "520px", true], "nothing of it has moved, and its sky covers the rest as well");
    // Safari's way to say that it will look at the size of something on the next frame. It takes it for an error, and nobody else should.
    await page.evaluate(() => dispatchEvent(new ErrorEvent("error", { message: "ResizeObserver loop completed with undelivered notifications." })));
    await page.waitForTimeout(1700);
    same(await text(page.locator(".splash-note"))(), "", "that is not a missing connection");
    answer();
    await page.locator("#splash").waitFor({ state: "detached" });
    await page.locator(".walk-cat").waitFor({ state: "attached" });
    same(await page.evaluate(() => window.meanwhile), [], "what comes later has waited for the landing to be over");
    const [me, first] = [await page.locator(".seesaw-me").boundingBox(), await kept()];
    same([first.tall, first.full, Math.abs(first.feet - me.y - me.height) < 1], [520, 780, true], "how tall the window begins, how tall it gets, and where the cat stands in it then");
    same(/\b(blinks|asleep|flicks)\b/.test(first.cat), false, "the cat is kept awake: this one never opens its eyes again");

    // The next time it is made for the tall window from its first frame, with the cat over its place.
    hold();
    await page.setViewportSize(low);
    void page.reload({ waitUntil: "commit" });
    await page.waitForFunction(() => document.querySelector("#splash .splash-cat > svg"));
    const soon = await picture();
    same(soon, [first.feet, 643, "780px", true], "as tall as it was in the end the last time");
    await page.setViewportSize(tall);
    same(await picture(), soon, "and nothing moves this time either");
    answer();
    await page.locator("#splash").waitFor({ state: "detached" });
    await page.locator(".walk-cat").waitFor({ state: "attached" });
    same([await page.evaluate(() => window.meanwhile), (await kept()).feet], [[], first.feet], "it lands where it hung");
    same(page.errors, [], "errors");
  },

  "a link opens under the picture, which waits until there is something to see": async () => {
    let open;
    const opened = new Promise((resolve) => { open = resolve; });
    const page = await enter(7011, "Pavel", "i_AAAAAAAAAAAAAAAAAAAAAAAA", async (route) => {
      if (route.request().url().endsWith("invite_open")) await opened;
      await route.continue();
    });
    // The app is there and asks who the link is from: an empty screen would be all there is to see.
    await page.locator(".app .layer[data-coming]").waitFor({ state: "attached" });
    await page.waitForTimeout(400);
    same(await page.locator("#splash:not([data-over])").count(), 1, "the picture is still over it");
    open();
    await page.locator("#splash").waitFor({ state: "detached" });
    await page.locator(".empty h2").waitFor();
    same(page.errors, [], "errors");
  },

  "an app that can't be fetched says so in the picture it opens with, and tries again": async () => {
    let cut = true;
    const page = await open(url, {
      before: async (page) => {
        await page.route("**/assets/index-*.js", (route) => (cut ? route.abort() : route.continue()));
        await page.route("https://telegram.org/**", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
        await page.route(/^https:\/\/currency-backend\./, (route) => route.abort());
        await page.addInitScript(standIn, signedIn(TOKEN, { id: who(7012), first_name: "Rosa", language_code: "es" }));
      },
    });
    await becomes(text(page.locator(".splash-note")), "Sin conexión Reintentar", "in the language of her Telegram");
    cut = false;
    await page.locator(".splash-note button").click();
    await page.locator(".app .hero-head h1").waitFor();
    await page.locator("#splash").waitFor({ state: "detached" });
    same(page.errors, [], "errors");
  },

  "the app opens in full while the service with the rates is silent": async () => {
    const asked = [];
    const started = Date.now();
    const page = await enter(7002, "Sasha", undefined, undefined, (route) => { asked.push(new URL(route.request().url()).pathname); });
    await becomes(text(page.locator(".hero-head h1")), "Who owes whom?", "the first screen");
    await becomes(async () => (await calls(page)).some(([name]) => name === "expand"), true, "in full height");
    // The app gives up on the rates after 10 seconds: it didn't wait for that.
    same(Date.now() - started < 8000, true, "soon");
    same(asked, ["/v1/rates"], "what it asked for");
    same(page.errors, [], "errors");
  },

  "a first visit has an example to play, kept nowhere but as played on the phone": async () => {
    const sent = [];
    const page = await enter(7003, "Nina Petrović", undefined, async (route) => { sent.push(new URL(route.request().url()).pathname); await route.continue(); });
    await becomes(text(page.locator(".hero-head h1")), "Who owes whom?", "the question");
    same(await text(page.locator(".hero-head p").first())(), "Hi, Nina!", "by the first name");
    // Without rates the example is twenty of the app's own default.
    const card = page.locator(".tryout");
    same((await text(card)()).includes("Your friend owes you $20 for pizza"), true, "what the example says");
    const before = sent.length;
    // The coin answers a keyboard as well as a finger.
    await card.locator(".coin").focus();
    await page.keyboard.press("Enter");
    await becomes(text(page.locator(".hero-head h1")), "All square", "settled");
    await card.waitFor({ state: "detached", timeout: 8000 });
    same(sent.slice(before).filter((path) => path !== "/v2/sync"), [], "the server heard nothing of it");
    same(await page.evaluate(() => Object.keys(window.telegramStorage("cloud"))), [], "nor did the Telegram cloud");
    // Open again: the app remembers on this phone that it was played.
    await page.reload();
    await becomes(text(page.locator(".hero-head h1")), "No debts yet", "open again");
    await page.locator(".starts .row").first().waitFor();
    same(await page.locator(".tryout").count(), 0, "no example a second time");
    same(page.errors, [], "errors");
  },

  "the field of categories ticks in the hand as bubbles pass through its middle": async () => {
    const page = await enter(6401, "Tina");
    const felt = () => page.evaluate(() => window.telegramHaptics);
    await page.locator(".fab").click();
    await page.keyboard.type("7");
    await page.locator(".compose-kind").click();
    const field = page.locator(".bubbles");
    await field.locator(".category").first().waitFor();
    await page.waitForTimeout(1000);
    // Opening it is silent: nothing has passed through the middle yet.
    const before = (await felt()).filter((kind) => kind === "tick").length;
    const view = await field.boundingBox();
    const [cx, cy] = [view.x + view.width / 2, view.y + view.height / 2];
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    // Across two bubbles and more, slowly enough for each to be felt.
    for (let step = 1; step <= 30; step += 1) {
      await page.mouse.move(cx - step * 9, cy);
      await page.waitForTimeout(20);
    }
    const during = (await felt()).filter((kind) => kind === "tick").length - before;
    same(during >= 2, true, `a tick for every bubble that came to the middle: ${during}`);
    await page.mouse.up();
    await page.waitForTimeout(700);
    // New here, nothing is used more than anything else: the categories lie in their own order, the first in the middle.
    const names = await field.locator(".category").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
    same([names[0], ...names.slice(-3)], ["Groceries", "Other", "Find", "New"], "the usual order, from the middle outwards, and after the kinds the ways to one looked up and to a new one");
    // The tap that chooses is a firmer one.
    // Any of those that are whole in the view where the field has come to rest.
    const { x, y, name } = await field.evaluate((box) => {
      const view = box.getBoundingClientRect();
      return [...box.querySelectorAll(".category")].map((one) => ({ name: one.getAttribute("aria-label"), at: one.getBoundingClientRect() }))
        .filter(({ name, at }) => !["Other", "Find", "New"].includes(name) && at.left > view.left && at.right < view.right && at.top > view.top && at.bottom < view.bottom)
        .map(({ name, at }) => ({ name, x: at.left + at.width / 2, y: at.top + at.height / 2 }))[0];
    });
    await page.mouse.click(x, y);
    await becomes(async () => (await felt()).includes("medium"), true, "the choice lands with weight");
    await becomes(async () => (await page.locator(".compose-kind").innerText()).replace(/\s+/g, " ").trim().endsWith(` ${name}`), true, `chosen: ${name}`);
    same(page.errors, [], "errors");
  },

  "on an iPhone a sheet that is typed into stands on the keyboard before it is there, and nothing else moves for it": async () => {
    const page = await enter(6701, "Nora", undefined, undefined, undefined, "ios");
    await page.locator(".fab").waitFor();
    const said = (name) => page.evaluate((property) => document.documentElement.style.getPropertyValue(property), name);
    await becomes(() => said("--safe-bottom"), "34px", "the room the phone keeps for itself at the bottom");
    await page.getByRole("button", { name: "Settings" }).click();
    await page.locator(".settings").waitFor();
    const lift = () => page.evaluate(() => document.querySelector(".sheet")?.style.getPropertyValue("--lift") ?? null);
    const places = () => page.evaluate(() => {
      const edge = (selector, side) => Math.round(document.querySelector(selector).getBoundingClientRect()[side]);
      return { app: document.querySelector(".app").offsetHeight, row: edge(".settings .row", "top"), sheet: edge(".sheet", "bottom"), save: edge(".name-form .button", "bottom") };
    });
    await page.locator(".settings-name").click();
    // No keyboard was ever seen on this phone: one of the usual height is expected, less the room for the phone's own bar that may go under it.
    same(await lift(), "308px", "the sheet is where the keys will be as soon as the field is taken");
    // Telegram says the keyboard is coming, how tall it is, and that the phone keeps no room under it. The window is still whole.
    await page.evaluate(() => window.telegramSays({ tall: innerHeight - 320, bottom: 0 }));
    await becomes(lift, "292px", "the sheet stands on the keys as tall as they are");
    same([await said("--safe-bottom"), (await places()).app], ["34px", 780], "the room at the bottom stays, and the app is as tall as it was");
    await page.waitForTimeout(350);
    const stood = await places();
    same(stood.save < 780 - 320, true, "the button of the sheet is over the keys");
    // 0.4 s later the window itself gets lower. Nothing moves.
    await page.setViewportSize({ width: 390, height: 460 });
    await page.waitForTimeout(300);
    same(await places(), stood, "the sheet, the screen under it and the app are where they were");
    // The window is whole again while Telegram still says the keyboard is up, as in the first moments of one: its word alone holds the sheet.
    await page.setViewportSize({ width: 390, height: 780 });
    await page.waitForTimeout(150);
    same(await lift(), "292px", "held by Telegram's word");
    // Saved: the sheet lets go of its field as it leaves, the keyboard goes, and Telegram says so while the sheet is still fading.
    // The sheet fades where it stands: it isn't seen dropping to the bottom of the screen on its way out.
    await page.locator("#my-name").fill("Nor");
    const fading = page.evaluate(() => new Promise((done) => {
      const watch = () => {
        if (!document.querySelector(".sheet-frame.leaving")) return requestAnimationFrame(watch);
        window.telegramSays({ tall: 780, bottom: 34 });
        requestAnimationFrame(() => done(document.querySelector(".sheet")?.style.getPropertyValue("--lift") ?? "gone"));
      };
      watch();
    }));
    await page.locator(".name-form").getByRole("button", { name: "Save" }).click();
    same(await fading, "292px", "the sheet on its way out stays where it stood");
    await page.locator(".sheet").waitFor({ state: "detached" });
    same(await page.evaluate(() => document.activeElement === document.body), true, "the field is let go with its sheet");
    await becomes(text(page.locator(".settings-name")), "Nor", "the name is saved");
    same([await said("--safe-bottom"), (await places().catch(() => null))], ["34px", null], "as before the keyboard");
    same(await page.evaluate(() => localStorage.getItem("nb.keys.390")), "320", "how tall the keyboard is, remembered");
    // The next time it is expected as tall as it was seen.
    await page.waitForTimeout(1200);
    await page.locator(".settings-name").click();
    same(await lift(), "292px", "the sheet is in its place at once");
    await page.evaluate(() => window.telegramBack());
    await page.locator(".sheet").waitFor({ state: "detached" });
    await page.waitForTimeout(1200);

    // A field whose spelling isn't checked has a keyboard without the bar of suggestions: lower by that, as long as it hasn't been seen, and remembered by itself.
    await setting(page, "Crypto wallets").click();
    await page.getByRole("button", { name: "Add an address" }).click();
    await becomes(() => page.evaluate(() => document.activeElement?.id), "wallet-address", "the address is typed at once");
    same(await lift(), "247px", "45 less than the keyboard that was seen");
    await page.evaluate(() => window.telegramSays({ tall: innerHeight - 270, bottom: 0 }));
    await becomes(lift, "242px", "the sheet stands on the keys as tall as they are");
    await page.locator("#wallet-name").click();
    await page.waitForTimeout(300);
    same([await page.evaluate(() => document.activeElement?.id), await lift()], ["wallet-name", "242px"], "the other field has the same keyboard, and the sheet stays where it is");
    same(await page.evaluate(() => [localStorage.getItem("nb.keys.390"), localStorage.getItem("nb.keys.390.bare")]), ["320", "270"], "both keyboards, each remembered");
    same(page.errors, [], "errors");
  },

  "on an iPhone what Telegram paints where a keyboard is has the colour of what stands right above it, and the app is drawn there as soon as the keyboard goes": async () => {
    const page = await enter(6702, "Olga", undefined, undefined, undefined, "ios");
    await page.locator(".fab").waitFor();
    const color = (name) => page.evaluate((name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(), name);
    const [paper, card, low] = [await color("--page"), await color("--card"), await color("--low")];
    same(new Set([paper, card, low]).size, 3, "a page, a sheet and the sky of the first page are of colours of their own");
    const painted = () => page.evaluate(() => window.telegramCalls.filter(([name]) => name === "setBackgroundColor").at(-1)?.[1]);
    const past = () => page.evaluate(() => {
      const [root, app] = [document.querySelector("#root"), document.querySelector(".app")];
      return { drawn: root.hasAttribute("data-whole"), app: app.offsetHeight, scrolled: scrollY + root.scrollTop };
    });
    const [covered, standing] = [{ drawn: false, app: 780, scrolled: 0 }, { drawn: true, app: 780, scrolled: 0 }];
    /** The keyboard comes: Telegram says so, and makes the window lower a moment later. */
    const comes = async () => {
      await page.evaluate(() => window.telegramSays({ tall: 780 - 320, bottom: 0 }));
      await page.waitForTimeout(200);
      await page.setViewportSize({ width: 390, height: 460 });
    };
    /** It has gone: the window is whole. */
    const gone = async () => {
      await page.evaluate(() => window.telegramSays({ tall: 780, bottom: 34 }));
      await page.setViewportSize({ width: 390, height: 780 });
    };
    await becomes(painted, low, "the first page is sky down to its lower edge");

    await page.getByRole("button", { name: "Settings" }).click();
    await page.locator(".settings").waitFor();
    await becomes(painted, paper, "a screen");
    await page.locator(".settings-name").click();
    await page.locator("#my-name").waitFor();
    await becomes(painted, card, "a sheet stands on the keyboard: at its round corners the sheet is seen");
    await comes();
    same(await past(), covered, "nothing is drawn under the keyboard: there would be something to scroll the page by");
    await page.locator("#my-name").press("Escape");
    await page.locator(".sheet").waitFor({ state: "detached" });
    // The window is still low: the keyboard is on its way out, and what it uncovers is the app. The sheet is gone, and nothing of its colour stays there.
    same([await painted(), await past()], [paper, standing], "the app is drawn past the end of the window, and the rest is of its colour");
    await gone();
    await becomes(async () => [await painted(), await past()], [paper, covered], "a moment later all is as before the keyboard");

    // A screen that is typed into: the sheet's colour under it is what was seen as something put there.
    await setting(page, "Categories").click();
    await page.locator(".layer").last().getByRole("button", { name: "New", exact: true }).click();
    const field = page.locator("#category-title");
    await becomes(() => page.evaluate(() => document.activeElement?.id), "category-title", "its name is typed at once");
    await comes();
    same([await painted(), await past()], [paper, covered], "the page goes on at the corners of the keyboard");
    await field.evaluate((one) => one.blur());
    await becomes(past, standing, "left: drawn whole while the keyboard goes");
    // Taken again before it has gone: the keyboard is back.
    await field.click();
    same(await past(), covered, "taken again, nothing is drawn under the keyboard");
    await field.evaluate((one) => one.blur());
    await gone();
    await becomes(past, covered, "and it is over");
    same(page.errors, [], "errors");
  },

  "an iPhone tells of a payment at its owner's address: the app says that it got through, the expense comes by itself, and the bot's message leads to it for good": async () => {
    const page = await enter(7401, "Nora");
    const copied = await ownClipboard(page);
    /** Opens the page while the server is slow to answer. Gives what it looks like meanwhile, and what lets the answer through. */
    const opened = async () => {
      let answer;
      const held = new Promise((resolve) => { answer = resolve; });
      await page.route("**/v2/pay_link", async (route) => { await held; await route.continue(); });
      await setting(page, "Apple Pay").click();
      await page.locator(".pay-page").waitFor();
      return async () => { answer(); await page.unroute("**/v2/pay_link"); };
    };
    const stands = async () => [await text(page.locator(".pay-page > h2"))(), await page.locator(".pay-steps > li").count(), await page.locator(".pay-heard").count(),
      await page.locator(".pay-page").evaluate((one) => Math.round(one.scrollHeight))];
    await page.getByRole("button", { name: "Settings" }).click();
    const first = await opened();
    // What is offered is the ready shortcut (src/pay/ready.ts), and nothing in it has to be waited for.
    same([(await stands()).slice(0, 3), await page.locator(".pay-coming").count()], [["Purchases add themselves", 4, 1], 0], "a few steps to the ready one");
    await page.getByRole("button", { name: "Add to Shortcuts" }).click();
    const [, shared] = (await calls(page)).findLast(([name]) => name === "openLink");
    same(shared.replace(/[0-9a-f]{32}$/, "…"), "https://www.icloud.com/shortcuts/…", "its page is opened, where iPhone takes it from");
    // This is about doing it by hand, as everybody does whose iPhone is older. The page is there whole, down to the line that waits for the phone:
    // only the address is still on its way, and has its place.
    await page.locator(".pay-by-hand").click();
    const whole = await stands();
    same([whole.slice(0, 3), await page.locator(".pay-coming").count()], [["Purchases add themselves", 8, 1], 1], "nothing is missing but the address");
    const copy = page.getByRole("button", { name: "Copy the address" });
    await copy.click();
    await becomes(() => copy.getAttribute("aria-busy"), "true", "tapped too soon, the button says that it is on its way");
    await first();
    await becomes(() => copy.getAttribute("aria-busy"), "false", "it is here");
    same([await stands(), await page.locator(".pay-coming").count()], [whole, 0], "and nothing has moved for it");
    await copy.click();
    const address = await copied();
    same(address.replace(/\w{22}$/, "…"), `${site}/pay/…`, "an address on this server");
    /** What the shortcut sends, and what it is answered. */
    const told = async (fields) => {
      const answer = await fetch(address, { method: "POST", headers: { "content-type": "application/json", "accept-language": "en-GB" }, body: JSON.stringify(fields) });
      return [answer.status, await answer.text()];
    };
    const heard = text(page.locator(".pay-heard b"));
    same(await heard(), "Waiting for your iPhone", "nothing yet");
    // Run by hand there is no payment to tell of, and the fields are empty.
    same((await told({ shop: "", sum: "" }))[0], 200, "a try is taken for one");
    await becomes(heard, "Your iPhone got through!", "which the app says while the steps are on the screen", 12_000);
    same((await told({ URL: address }))[0], 400, "without the fields it is of no use");
    await becomes(heard, "Something came, but no shop and no sum", "and the app says what is wrong with it", 12_000);
    same((await told({ shop: "LIDL SRBIJA 0451", sum: "12,30\u00a0€" }))[0], 200, "a payment");
    await becomes(text(page.locator(".pay-page > h2")), "It’s on", "that it works", 12_000);
    await becomes(text(page.locator(".pay-page .row").first()), "🛒 Lidl Srbija 0451 €12.30", "the purchase, among the groceries");
    // Opened again it is known to work before the server says so.
    await page.keyboard.press("Escape");
    await page.locator(".pay-page").waitFor({ state: "detached" });
    const second = await opened();
    same([(await stands()).slice(0, 3), await text(page.locator(".pay-page .row").first())()], [["It’s on", 0, 0], "🛒 Lidl Srbija 0451 €12.30"], "what it says at once");
    await second();

    // The bot may not write to her yet: she has never written to it. Telegram asks her when she wants it to.
    const tells = page.getByRole("switch", { name: "Message from the bot" });
    same(await tells.getAttribute("aria-checked"), "false", "nothing is promised that can't be done");
    await tells.click();
    await becomes(() => tells.getAttribute("aria-checked"), "true", "from now on it writes");
    same((await calls(page)).filter(([name]) => name === "requestWriteAccess").length, 1, "she was asked by Telegram");

    /** The start of the app that a button of the bot's message about a shop leads to. */
    const start = async (shop, name) => {
      let message;
      await becomes(async () => {
        message = botCalls.findLast(({ method, params }) => method === "sendMessage" && String(params.chat_id) === String(who(7401)) && params.text.includes(shop))?.params;
        return message !== undefined;
      }, true, `the bot has written of ${shop}`);
      const button = message.reply_markup.inline_keyboard.flat().find((one) => one.text === name);
      const link = new URL(button.web_app?.url ?? button.url);
      return link.searchParams.get("startapp") ?? link.searchParams.get("tgWebAppStartParam");
    };
    /** The app opened once more on the same phone, by such a button. */
    const again = async (param) => {
      await page.addInitScript((param) => { window.Telegram.WebApp.initDataUnsafe.start_param = param; }, param);
      await page.reload();
    };
    // One more while the app is closed: its message is what opens the app, and what it is about has to come first.
    same((await told({ shop: "Trattoria Da Gino", sum: "40,00\u00a0€" }))[0], 200, "another payment");
    const [look, split] = [await start("Trattoria Da Gino", "View"), await start("Trattoria Da Gino", "Split with friends")];
    await again(look);
    await becomes(async () => (await page.locator(".layer.expense .split-head h1").allInnerTexts()), ["Trattoria Da Gino"], "the dinner, to look at");
    await again(split);
    await page.locator(".compose .way-name", { hasText: "Split evenly" }).waitFor();
    same((await text(page.locator(".compose-sum"))()).replace(/\s+/g, ""), "€40", "the dinner, to be split");
    await page.locator(".compose .scenes-slide.on .who").click();
    await step(page).locator(".add-friend, .row:has(.add-friend-tile)").first().click();
    await befriend(page, "Ivo");
    await step(page).locator(".roster .row.on", { hasText: "Ivo" }).waitFor();
    await step(page).locator(".step-foot .button").click();
    await step(page).locator(".roster .row", { hasText: "You" }).click();
    await page.locator(".flow").waitFor({ state: "detached" });
    await page.locator(".compose .keypad-done").click();
    await becomes(debtsOf(page), ["Ivo You €20"], "half of it is his");
    // The message is still in the chat. The expense it was about has become a split since.
    for (const either of [look, split]) {
      await again(either);
      await becomes(debtsOf(page), ["Ivo You €20"], "it leads to the split");
    }
    await page.evaluate(() => window.telegramBack());
    await page.locator(".layer.split").waitFor({ state: "detached" });
    await becomes(async () => (await page.locator(".feed .row").allInnerTexts()).map((row) => row.replace(/\s+/g, " ").trim()).sort(), ["🍽️ Trattoria Da Gino €40 you lent €20", "🛒 Lidl Srbija 0451 €12.30"], "each is in the list once");
    same(page.errors, [], "errors");
  },

  "an iPhone with the ready shortcut opens the app by itself and is connected to whoever says that it is theirs: from then on it tells of its payments, and to nobody else": async () => {
    /** That iPhone: it keeps the link it was given last, and sends it along. Whoever adds the shortcut gets a copy that keeps nothing yet. */
    const iphone = () => {
      const phone = {
        kept: "",
        async tells(shop = "", sum = "") {
          const answer = await fetch(`${site}/pay`, {
            method: "POST", headers: { "content-type": "application/json", "accept-language": "en-GB" }, body: JSON.stringify({ me: phone.kept, shop, sum }),
          });
          const said = await answer.text();
          if (said.includes("://")) phone.kept = said;
          return [answer.status, said];
        },
        /** What the app is started with by that link. */
        get start() { return new URL(phone.kept).searchParams.get("startapp"); },
      };
      return phone;
    };
    const phone = iphone();
    same((await phone.tells())[0], 200, "run by hand");
    same(phone.kept.replace(/\w{22}$/, "…"), "https://t.me/test_bot?startapp=a_…", "it is given a link to the app, to keep and to open");
    same(await phone.tells("Lidl", "€5.00"), [404, "This iPhone isn’t connected to Non Bank. Press ▶ in the shortcut once."], "nobody has said yet that it is theirs");

    // She has the shortcut from a friend, and hasn't gone for it from here: a link like that could be to anybody's iPhone, so she is asked.
    const page = await enter(7601, "Vera", phone.start);
    const heard = text(page.locator(".pay-heard b"));
    const question = page.locator(".sheet", { hasText: "Connect this iPhone?" });
    await question.waitFor();
    same(await heard(), "Waiting for your iPhone", "it isn’t hers before she says so");
    same([await page.locator(".pay-steps > li > b").allInnerTexts(), await page.locator(".pay-steps .button").count()],
      [["Add the ready shortcut", "Switch its automation on", "Let it run while locked", "Press ▶ in it once"], 1], "the steps are those of the ready shortcut, with the way to it");
    await question.getByRole("button", { name: "Cancel" }).click();
    await question.waitFor({ state: "detached" });
    same((await phone.tells("Lidl", "€6.00"))[0], 404, "she has said no");
    // Once more, and yes.
    same((await phone.tells())[0], 200, "run by hand again");
    await page.addInitScript((param) => { window.Telegram.WebApp.initDataUnsafe.start_param = param; }, phone.start);
    await page.reload();
    await question.getByRole("button", { name: "Connect" }).click();
    await becomes(heard, "Your iPhone got through!", "connected");
    same(await phone.tells("Lidl", "€7.50"), [200, "Non Bank has this payment."], "a payment");
    await becomes(text(page.locator(".pay-page > h2")), "It’s on", "that it works", 12_000);
    await becomes(text(page.locator(".pay-page .row").first()), "🛒 Lidl €7.50", "the purchase, and none of those before");

    // Somebody else opens the app on the same iPhone, by the same shortcut.
    const kept = phone.kept;
    same([(await phone.tells())[0], phone.kept === kept], [200, true], "it goes by the same as before");
    const other = await enter(7602, "Zoe", phone.start);
    await becomes(text(other.locator(".pay-heard b")), "This iPhone is with another account", "and is hers alone");
    same(await other.locator(".sheet").count(), 0, "there is nothing to ask");
    // It is hers, and she turns it off. After that it begins from the beginning.
    await page.getByRole("button", { name: "Turn it off" }).click();
    await page.locator(".sheet", { hasText: "Turn off Apple Pay?" }).getByRole("button", { name: "Turn off", exact: true }).click();
    await page.locator(".pay-page").getByRole("button", { name: "Set it up" }).waitFor();
    same((await phone.tells("Lidl", "€8.00"))[0], 404, "nobody hears of it any more");
    same([(await phone.tells())[0], phone.kept === kept], [200, false], "a new link");
    same([page.errors, other.errors], [[], []], "errors");
  },

  "a link of the user's own tells an AI, a shortcut, a spreadsheet and a program what they have spent, and nothing once it is deleted": async () => {
    const page = await enter(7501, "Mina", undefined, undefined, someRates);
    const copied = await ownClipboard(page);
    /** What the app sends with it, and never the secret or what it is about. */
    const sent = [];
    page.on("request", (request) => { if (/\/v2\/access_/.test(request.url())) sent.push(request.postData() ?? ""); });
    const spent = async (title, sum) => {
      await page.locator(".compose").waitFor({ state: "detached" });
      await page.locator(".fab").click();
      await page.keyboard.type(sum);
      await page.locator(".compose-title").click();
      await page.locator("#expense-title").fill(title);
      await page.getByRole("button", { name: "Done" }).click();
      await page.locator(".sheet").waitFor({ state: "detached" });
      await page.locator(".compose .keypad-done").click();
      await becomes(async () => (await page.locator(".feed .row").allInnerTexts()).some((row) => row.includes(title)), true, `${title} is in the list`);
    };
    await spent("Burek", "3.50");
    const screen = page.locator(".access-page");
    const opened = async () => {
      await page.getByRole("button", { name: "Settings" }).click();
      await setting(page, "AI and API").click();
      await screen.waitFor();
    };
    await opened();
    // This browser can hand a text over to another app, or can't: the prompt is the same. It is what opens the access.
    await screen.getByRole("button", { name: "Copy the prompt" }).click();
    await toasted(page, "Copied the prompt");
    const state = text(screen.locator(".row", { hasText: "See what it shows" }).locator(".row-note"));
    await becomes(state, "Nobody has opened it yet", "her expenses are there");
    const links = (await copied()).match(/https?:\S+/g);
    const [, address, secret] = /^((?:.+)\/api\/([0-9A-Za-z]{22}))\?v=\w+$/.exec(links[0]);
    same([address, links.pop()], [`${site}/api/${secret}`, `${address}/mcp`], "a link to this server, and the one to connect by");
    const read = async (at, headers = {}) => { const answer = await fetch(at, { headers }); return { status: answer.status, type: answer.headers.get("content-type"), said: await answer.text() }; };

    // An AI opens them one after another, as they stand in the text.
    const pages = await Promise.all(links.map((one) => read(one)));
    same(pages.map(({ status, type }) => `${status} ${type}`), Array(5).fill("200 text/plain; charset=utf-8"), "each of them is there");
    same([pages[0].said.split("\n")[0], /\| -3\.50 USD \| Burek \| /.test(pages[1].said), pages[2].said.includes("Burek")], ["# My expenses in Non Bank", true, false], "this month and the last one");
    // A shortcut says it aloud, a spreadsheet takes a table, a program data.
    same((await read(`${address}/spent/today`)).said, "Spent today: $3.50\n", "in one sentence");
    await screen.getByRole("radio", { name: "API", exact: true }).click();
    same(await text(screen.locator(".row", { hasText: "Today’s total" }).locator(".row-note"))(), "“Spent today: $3.50”", "as the app says it will be");
    await screen.getByRole("radio", { name: "AI", exact: true }).click();
    const table = await read(`${address}/expenses/all.csv`);
    same([table.type, table.said.split("\r\n").length > 1, table.said.includes("Burek")], ["text/csv; charset=utf-8", true, true], "a table");
    const data = JSON.parse((await read(`${address}/expenses/month.json`)).said);
    same([data.count, data.expenses[0].type, data.expenses[0].title, data.expenses[0].amount, data.expenses[0].currency], [1, "expense", "Burek", 3.5, "USD"], "data");
    // Claude connects instead: its window is opened outside of Telegram, with the link in it, and she sees that it got through.
    await screen.locator(".row", { has: page.getByText("Claude", { exact: true }) }).click();
    const claude = page.locator(".sheet", { hasText: "Connect Claude" });
    await claude.getByRole("button", { name: "Open Claude" }).click();
    const outside = async () => (await calls(page)).find(([name]) => name === "openLink")?.[1];
    await becomes(async () => (await outside()) !== undefined, true, "it is opened");
    same([...new URL(await outside()).searchParams], [["modal", "add-custom-connector"], ["connectorName", "Non Bank"], ["connectorUrl", `${address}/mcp`]], "all filled in");
    const ask = async (method, params) => (await (await fetch(`${address}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;
    same((await ask("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "claude-ai", version: "1" } })).serverInfo.name, "non-bank", "it connects");
    await becomes(text(claude.locator(".pay-heard b")), "Claude got through!", "the app says so by itself", 9000);
    await page.evaluate(() => window.telegramBack());
    await claude.waitFor({ state: "detached" });
    same((await ask("tools/call", { name: "spent", arguments: { period: "today" } })).content, [{ type: "text", text: "Spent today: $3.50" }], "and is told the same");
    // Somebody opens it in a browser: a page to read, with links that lead on.
    const tab = await page.context().newPage();
    await tab.goto(address);
    same([await tab.locator("h1, h2").first().innerText(), (await tab.locator("body").innerText()).includes("Burek")], ["My expenses in Non Bank", true], "in a browser");
    await tab.close();

    // Back in the app she sees that it has been read, and what is seen there.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(async () => (await state()).startsWith("Last opened: "), true, "that it was read");
    await screen.locator(".row", { hasText: "See what it shows" }).click();
    const sheet = page.locator(".sheet", { has: page.locator(".access-seen") });
    await becomes(async () => (await sheet.locator("pre").innerText()).includes("Burek"), true, "what is seen there");
    await page.evaluate(() => window.telegramBack());
    await sheet.waitFor({ state: "detached" });
    // What went over the network was locked, and the key to it wasn't along; only the look at the page asks with the secret itself.
    same([sent.some((body) => body.includes("Burek")), sent.filter((body) => body.includes(secret)).length], [false, 1], "nobody at the server can read it by themselves");

    // What she adds from now on gets there by itself.
    await page.evaluate(() => window.telegramBack());
    await page.evaluate(() => window.telegramBack());
    await becomes(() => page.locator(".home-page").evaluate((home) => home.closest(".layer").inert), false, "back at the list");
    await spent("Strudel", "4");
    await becomes(async () => (await read(`${address}/spent/today`)).said, "Spent today: $7.50\n", "a moment later it is there", 12_000);

    // A new link that couldn't be had is no new one: the old one stays, and nothing else is said.
    await opened();
    await page.route("**/v2/access_link", (route) => route.abort());
    await screen.getByRole("button", { name: "New link" }).click();
    await page.locator(".sheet", { hasText: "Make a new link?" }).getByRole("button", { name: "Make a new one" }).click();
    await toasted(page, "No connection");
    await page.unroute("**/v2/access_link");
    await page.waitForTimeout(600);
    same(await page.evaluate(() => window.toasts), [], "and nothing about a new one");
    same((await read(`${address}/spent/today`)).status, 200, "it works as before");

    await screen.getByRole("button", { name: "Delete the link" }).click();
    await page.locator(".sheet", { hasText: "Delete the link?" }).getByRole("button", { name: "Delete", exact: true }).click();
    await screen.locator(".access-closed").waitFor();
    const gone = await read(address);
    same([gone.status, gone.said.includes("Burek")], [404, false], "nothing is there any more");
    same(page.errors, [], "errors");
  },

  "the Worker serves the app next to the site": async () => {
    const page = await fetch(url);
    same([page.status, page.headers.get("cache-control")], [200, "no-cache"], "the page is always checked for a new version");
    const [script] = /\/app\/assets\/index-[\w-]+\.js/.exec(await page.text());
    same((await fetch(site + script)).headers.get("cache-control"), "public, max-age=31536000, immutable", "files with a hash are kept");
    same((await fetch(`${site}/app`, { redirect: "manual" })).status, 307, "/app leads to /app/");
    same(/<title>[^<]*Non Bank/.test(await (await fetch(site)).text()), true, "the landing page is where it was");
    same((await fetch(`${site}/app/nothing.js`)).status, 404, "no other files");

    // Someone writes to the bot for the first time: Telegram finds the picture of its answer at the address it is given.
    const writes = (text) => fetch(`${site}/tg/webhook`, {
      method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "a-secret-only-for-this-local-test-00" },
      body: JSON.stringify({ message: { message_id: 1, from: { id: who(5991), first_name: "Olja", language_code: "ru" }, chat: { id: who(5991), type: "private" }, text } }),
    });
    await writes("/start");
    const [hello, button] = ["sendAnimation", "setChatMenuButton"].map((name) => botCalls.find(({ method, params }) => method === name && params.chat_id === who(5991))?.params);
    const picture = await fetch(hello.animation);
    same([hello.caption.startsWith("Привет, Olja!"), picture.status, picture.headers.get("content-type"), (await picture.arrayBuffer()).byteLength > 100_000], [true, 200, "video/mp4", true], "hello, with a picture");
    same(button.menu_button, { type: "web_app", text: "Открыть", web_app: { url } }, "the button next to the text field, in her language");

    // What the bot's owner forwards to BotFather is there as well.
    for (const what of ["link", "description"]) {
      await writes(`/start ${what}`);
      const { animation, ...rest } = botCalls.filter(({ method, params }) => method === "sendAnimation" && params.chat_id === who(5991)).at(-1).params;
      const film = await fetch(animation);
      same([animation, rest, film.status, film.headers.get("content-type")], [`${site}/app/bot/${what}.mp4`, { chat_id: who(5991), width: 960, height: 540, duration: 6 }, 200, "video/mp4"], `the picture for the ${what}`);
    }
  },

  "nobody gets in without Telegram's signature": async () => {
    const forged = signedIn("999:another-bot", { id: 5001, first_name: "Alex" });
    const answer = await fetch(`${site}/v2/sync`, { method: "POST", headers: { authorization: `tma ${forged.initData}` }, body: "{}" });
    same([answer.status, await answer.json()], [401, { error: "unauthorized" }], "a forged sign-in");
  },
});

stop();
// What the Worker didn't manage, if anything failed.
await finish(() => output.split("\n").filter((line) => /error|\b[45]\d\d\b/i.test(line)).slice(-40).join("\n"));
