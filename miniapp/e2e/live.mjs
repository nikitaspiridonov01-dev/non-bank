// The built app against a local Worker with its own database, inside a
// stand-in for Telegram: npm run build && npm run e2e:live. Needs the
// dependencies of backend/ as well.

import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { becomes, finish, open, run, same } from "./browser.mjs";
import { signedIn, standIn } from "./telegram.mjs";

const TOKEN = "123456:local-test-token";
const PORT = 8822;
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const BACKEND = fileURLToPath(new URL("../../backend/", import.meta.url));

// The Worker

const folder = mkdtempSync(join(tmpdir(), "nonbank-e2e-"));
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
directory = "${DIST}"
[vars]
ENV = "e2e"
PER_DEVICE_DAILY_LIMIT = "60"
LOG_LEVEL = "error"
TELEGRAM_BOT_TOKEN = "${TOKEN}"
TELEGRAM_BOT_USERNAME = "test_bot"
TELEGRAM_WEBHOOK_SECRET = "a-secret-only-for-this-local-test-00"
`);
const wrangler = [join(BACKEND, "node_modules/wrangler/bin/wrangler.js")];
const options = { cwd: BACKEND, env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"] };
execFileSync("node", [...wrangler, "d1", "migrations", "apply", "e2e", "--local", "--config", config, "--persist-to", folder], options);
const worker = spawn("node", [...wrangler, "dev", "--config", config, "--persist-to", folder, "--port", String(PORT), "--ip", "127.0.0.1"], { ...options, detached: true });
let output = "";
for (const stream of [worker.stdout, worker.stderr]) stream.on("data", (data) => { output += data; });
const stop = () => { try { process.kill(-worker.pid); } catch { /* already gone */ } };
process.on("exit", stop);

const site = `http://127.0.0.1:${PORT}`;
const url = `${site}/app/`;
for (let i = 0; ; i++) {
  if (await fetch(`${site}/v1/health`).then((r) => r.ok, () => false)) break;
  if (i > 120) throw new Error(`The Worker didn't start:\n${output}`);
  await new Promise((resolve) => setTimeout(resolve, 250));
}

const enter = (id, first_name, start, onCall, onRates = (route) => route.abort()) => open(url, {
  before: async (page) => {
    if (onCall) await page.route("**/v2/**", onCall);
    await page.route("https://telegram.org/**", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
    await page.route(/^https:\/\/currency-backend\./, onRates);
    await page.addInitScript(standIn, signedIn(TOKEN, { id, first_name, language_code: "en" }, start));
  },
});
const calls = (page) => page.evaluate(() => window.telegramCalls);
const text = (locator) => async () => (await locator.innerText()).replace(/\s+/g, " ").trim();
/** The step in front: while one slides away, both are on the page. */
const step = (page) => page.locator(".flow").last().locator(":scope > .layer").last();
/** A first split with a friend who is typed in on the way: evenly, paid by the user. */
const split = async (page, friend, amount, title) => {
  await page.getByRole("button", { name: "New split" }).click();
  await step(page).locator(".ways-all .row", { hasText: "Split evenly" }).click();
  await step(page).locator("#new-person").fill(friend);
  await step(page).locator(".new-person button").click();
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
};

await run({
  "two people split a taxi and settle it": async () => {
    const alex = await enter(5001, "Alex");
    await split(alex, "Dan", "48.50", "Taxi");
    await becomes(text(alex.locator(".debt")), "Dan You $24.25", "the split is saved");

    const names = (await calls(alex)).map(([name]) => name);
    for (const name of ["ready", "disableVerticalSwipes", "back.show", "enableClosingConfirmation"]) same(names.includes(name), true, name);
    same((await calls(alex)).find(([name]) => name === "setHeaderColor"), ["setHeaderColor", "#cfbdf5"], "the header is lavender");

    await alex.getByRole("button", { name: "Send to friends" }).click();
    await alex.waitForFunction(() => window.telegramCalls.some(([name]) => name === "openTelegramLink"));
    const [, share] = (await calls(alex)).find(([name]) => name === "openTelegramLink");
    const start = new URL(new URL(share).searchParams.get("url")).searchParams.get("startapp");

    const dan = await enter(5004, "Dan", start);
    await dan.locator(".invite-cat").click();
    await dan.getByRole("button", { name: "I’m Dan" }).click();
    await becomes(text(dan.locator(".debt")), "You Alex $24.25", "Dan sees what he owes");
    same((await calls(dan)).some(([name]) => name === "requestWriteAccess"), true, "the bot asked to write");
    await dan.evaluate(() => window.telegramBack());
    await dan.locator(".home-page .row", { hasText: "Alex" }).first().click();
    await dan.getByRole("button", { name: "Settle up" }).click();
    await dan.waitForTimeout(1400);
    await dan.locator(".coin").focus();
    await dan.keyboard.press("Enter");
    await becomes(text(dan.locator(".friend-head")), "You’re all square", "Dan paid");
    // His screen shows it at once; the server has it when the app says so.
    await dan.locator(".toast", { hasText: "You paid Alex back" }).waitFor();

    await alex.evaluate(() => window.telegramBack());
    await alex.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await becomes(text(alex.locator(".hero-head h1").first()), "All square", "Alex sees it without reopening");
    same([...alex.errors, ...dan.errors], [], "errors");
  },

  "a friend without Telegram sees their share in a browser and marks it as paid": async () => {
    const alex = await enter(5101, "Alex");
    await alex.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await split(alex, "Mila", "30", "Lunch");
    await becomes(text(alex.locator(".debt")), "Mila You $15", "the split is saved");

    await alex.getByRole("button", { name: "No Telegram? Link for a browser" }).click();
    await alex.getByText("Link copied").waitFor();
    const link = await alex.evaluate(() => navigator.clipboard.readText());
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

  "an expense stays in the Telegram cloud, not on the server": async () => {
    const page = await enter(6001, "Vera");
    const bodies = [];
    page.on("request", (sent) => { if (sent.url().includes("/v2/")) bodies.push(sent.postData()); });
    await page.getByText("My expenses").click();
    await page.getByRole("button", { name: "Add", exact: true }).click();
    same(await page.locator(".flow").count(), 0, "among one's own expenses nothing is asked");
    await page.keyboard.type("3.47");
    await page.locator(".compose .keypad-done").click();
    await becomes(() => page.evaluate(() => Object.keys(window.telegramStorage("cloud")).length), 2, "written to the cloud");
    await page.reload();
    await page.getByText("My expenses").click();
    await becomes(text(page.locator(".expenses .row .money").first()), "$3.47", "there after a restart");
    same(bodies.some((body) => /347|3\.47/.test(body ?? "")), false, "the server never saw the amount");
    same(page.errors, [], "errors");
  },

  "a first start without a connection offers to try again": async () => {
    let cut = true;
    const page = await enter(7001, "Goran", undefined, (route) => (cut ? route.abort() : route.continue()));
    await page.getByText("Couldn’t load your splits").waitFor();
    cut = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await becomes(text(page.locator(".hero-head h1")), "No debts yet", "loaded");
    same(page.errors, [], "errors");
  },

  "the app opens in full while the service with the rates is silent": async () => {
    const asked = [];
    const started = Date.now();
    const page = await enter(7002, "Sasha", undefined, undefined, (route) => { asked.push(new URL(route.request().url()).pathname); });
    await becomes(text(page.locator(".hero-head h1")), "No debts yet", "the first screen");
    await becomes(async () => (await calls(page)).some(([name]) => name === "expand"), true, "in full height");
    // The app gives up on the rates after 10 seconds: it didn't wait for that.
    same(Date.now() - started < 8000, true, "soon");
    same(asked, ["/v1/rates"], "what it asked for");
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
  },

  "nobody gets in without Telegram's signature": async () => {
    const forged = signedIn("999:another-bot", { id: 5001, first_name: "Alex" });
    const answer = await fetch(`${site}/v2/sync`, { method: "POST", headers: { authorization: `tma ${forged.initData}` }, body: "{}" });
    same([answer.status, await answer.json()], [401, { error: "unauthorized" }], "a forged sign-in");
  },
});

stop();
await finish();
