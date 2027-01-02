// Tells Telegram about the bot: where its updates go, its commands, texts,
// menu button and picture, and that it answers in the text field of any chat.
// Safe to repeat.
//
//   TELEGRAM_BOT_TOKEN=… TELEGRAM_WEBHOOK_SECRET=… node scripts/bot.mjs setup https://staging.non-bank.app [--photo]
//   TELEGRAM_BOT_TOKEN=… node scripts/bot.mjs status
//
// The picture is put up when the bot has none; `--photo` puts it up again,
// for when it has changed. What only @BotFather can do is in
// docs/telegram-bots.md.

import dns from "node:dns";
import { readFileSync } from "node:fs";
import net from "node:net";
import { TEXTS } from "./bot-texts.mjs";

// A CI machine has no IPv6, and Node gives each address a quarter of a second
// before it tries the next one: too little for a server on another continent.
dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamilyAttemptTimeout(5000);

const [, , action, site, ...flags] = process.argv;
/** Another address only for a test. */
const api = process.env.TELEGRAM_API_URL || "https://api.telegram.org";
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
// Pasted into a secret, it easily gets a line break at its end.
const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();

/** `params` is a form when there is a file in it. */
async function call(method, params = {}) {
  let response;
  let reason = "";
  for (let attempt = 1; attempt <= 3 && !response; attempt++) {
    try {
      response = await fetch(`${api}/bot${token}/${method}`, {
        method: "POST", ...(params instanceof FormData ? { body: params } : { headers: { "content-type": "application/json" }, body: JSON.stringify(params) }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      // Only the kind of failure. The address has the token in it: never let it into a log.
      const cause = error?.cause ?? error;
      reason = [cause?.code ?? cause?.name, ...(cause?.errors ?? []).map((each) => each?.code)].filter(Boolean).join(", ");
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
  if (!response) throw new Error(`${method}: no connection to Telegram (${reason || "unknown"})`);
  const { ok, result, description } = await response.json();
  if (!ok) throw new Error(`${method}: ${description}${looksLikeToken ? "" : `. ${SHAPE}`}`);
  return result;
}

// What is wrong with the value, without showing any of it.
const looksLikeToken = /^\d{5,15}:[\w-]{30,60}$/.test(token);
const SHAPE = `The value doesn't look like a token from @BotFather (digits, a colon, 35 letters and digits): `
  + `${token.length} characters, ${token.includes(":") ? "with" : "without"} a colon${/\s/.test(token) ? ", with spaces or line breaks inside" : ""}`;

if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
const { id, username } = await call("getMe");

/**
 * The bot's picture is the balloon of the iPhone app's icon, drawn by
 * miniapp/scripts/bot-pictures.mjs. Telegram keeps every one it was given,
 * so it gets it once and not with each deploy.
 */
async function putPictureUp() {
  if (!flags.includes("--photo") && (await call("getUserProfilePhotos", { user_id: id, limit: 1 })).total_count > 0) return;
  const form = new FormData();
  form.append("photo", JSON.stringify({ type: "static", photo: "attach://picture" }));
  form.append("picture", new Blob([readFileSync(new URL("bot.jpg", import.meta.url))], { type: "image/jpeg" }), "bot.jpg");
  await call("setMyProfilePhoto", form);
  console.log(`@${username} has its picture`);
}

/** Typed in any chat, the bot's name brings up its user's groups to invite to (packages/server/src/inline.ts). `inline_query_placeholder` stands after the name until something else does. */
const answerAnywhere = () => call("setMySettings", { supports_inline_queries: true, inline_query_placeholder: "Invite friends to a group" });

if (action === "setup") {
  if (!/^https:\/\/[\w.-]+$/.test(site ?? "") || !/^[\w-]{32,256}$/.test(secret ?? "")) {
    throw new Error("Usage: bot.mjs setup https://<site>, with TELEGRAM_WEBHOOK_SECRET of 32 or more characters");
  }
  await call("setWebhook", {
    url: `${site}/tg/webhook`, secret_token: secret,
    allowed_updates: ["message", "callback_query", "my_chat_member", "pre_checkout_query", "inline_query"],
  });
  for (const [language, { about, short, commands }] of Object.entries(TEXTS)) {
    const theirs = language ? { language_code: language } : {};
    await call("setMyCommands", { commands, ...theirs });
    await call("setMyDescription", { description: about, ...theirs });
    await call("setMyShortDescription", { short_description: short, ...theirs });
  }
  // One for everyone: whoever writes /start gets it in their language (packages/server/src/bot.ts).
  await call("setChatMenuButton", { menu_button: { type: "web_app", text: "Open", web_app: { url: `${site}/app/` } } });
  // The bot does its work without these as well: that one of them is missing is worth a warning, not a stop.
  await answerAnywhere().catch((error) => console.log(`::warning::The bot doesn't answer in other chats yet: send /setinline to @BotFather. ${error.message}`));
  await putPictureUp().catch((error) => console.log(`::warning::The bot's picture is not set. ${error.message}`));
  console.log(`@${username} is set up for ${site}`);
} else if (action === "username") {
  // For the deploy, which passes it on to the Worker.
  console.log(username);
  process.exit(0);
}

const { url, pending_update_count: waiting, last_error_message: error } = await call("getWebhookInfo");
console.log(`@${username}: updates go to ${url || "nobody"}, ${waiting} waiting${error ? `, last error: ${error}` : ""}`);
// A bot may have more names than the one @BotFather gave it: one bought at Fragment opens it as well. The links are made with the first.
const { active_usernames: names = [] } = await call("getChat", { chat_id: id }).catch(() => ({}));
if (names.length > 1) console.log(`It answers to ${names.map((name) => `@${name}`).join(", ")} as well.`);
// Asked for only now: the setup may have changed it.
const { has_main_web_app: hasApp, supports_inline_queries: answers } = await call("getMe");
console.log(`In other chats it ${answers ? "offers its user's groups to invite to" : "doesn't answer: send /setinline to @BotFather, see docs/telegram-bots.md"}.`);
if (!hasApp) console.log("Main Mini App is not enabled yet: links like t.me/<bot>?startapp=… won't open the app. See docs/telegram-bots.md.");
