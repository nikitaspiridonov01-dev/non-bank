// Tells Telegram about the bot: where its updates go, its commands, texts and
// menu button. Safe to repeat.
//
//   TELEGRAM_BOT_TOKEN=… TELEGRAM_WEBHOOK_SECRET=… node scripts/bot.mjs setup https://staging.non-bank.app
//   TELEGRAM_BOT_TOKEN=… node scripts/bot.mjs status
//
// What only @BotFather can do is in docs/telegram-bots.md.

import dns from "node:dns";
import net from "node:net";

// A CI machine has no IPv6, and Node gives each address a quarter of a second
// before it tries the next one: too little for a server on another continent.
dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamilyAttemptTimeout(5000);

const [, , action, site] = process.argv;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
// Pasted into a secret, it easily gets a line break at its end.
const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();

// Up to 512 characters, in an empty chat with the bot; up to 120 on its page.
const DESCRIPTION = [
  "Split bills with friends: equally, by amounts, or item by item from a photo of the receipt.",
  "Non Bank remembers who owes whom, in any currency, and converts at the market rate.",
  "",
  "Got a receipt? Send a photo of it right here, and it opens in the app with its lines read.",
  "",
  "Your own expenses stay in your Telegram cloud: only you see them.",
].join("\n");
const SHORT_DESCRIPTION = "Split bills with friends and see who owes whom, in any currency.";
const COMMANDS = [
  { command: "start", description: "Open Non Bank" },
  { command: "help", description: "How it works" },
  // Telegram's terms want a bot that is paid in Stars to answer this one.
  { command: "paysupport", description: "Get your Stars back" },
];

async function call(method, params = {}) {
  let response;
  let reason = "";
  for (let attempt = 1; attempt <= 3 && !response; attempt++) {
    try {
      response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(params),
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
const { username, has_main_web_app: hasApp } = await call("getMe");

if (action === "setup") {
  if (!/^https:\/\/[\w.-]+$/.test(site ?? "") || !/^[\w-]{32,256}$/.test(secret ?? "")) {
    throw new Error("Usage: bot.mjs setup https://<site>, with TELEGRAM_WEBHOOK_SECRET of 32 or more characters");
  }
  await call("setWebhook", {
    url: `${site}/tg/webhook`, secret_token: secret, allowed_updates: ["message", "callback_query", "my_chat_member", "pre_checkout_query"],
  });
  await call("setMyCommands", { commands: COMMANDS });
  await call("setMyDescription", { description: DESCRIPTION });
  await call("setMyShortDescription", { short_description: SHORT_DESCRIPTION });
  await call("setChatMenuButton", { menu_button: { type: "web_app", text: "Open", web_app: { url: `${site}/app/` } } });
  console.log(`@${username} is set up for ${site}`);
} else if (action === "username") {
  // For the deploy, which passes it on to the Worker.
  console.log(username);
  process.exit(0);
}

const { url, pending_update_count: waiting, last_error_message: error } = await call("getWebhookInfo");
console.log(`@${username}: updates go to ${url || "nobody"}, ${waiting} waiting${error ? `, last error: ${error}` : ""}`);
if (!hasApp) console.log("Main Mini App is not enabled yet: links like t.me/<bot>?startapp=… won't open the app. See docs/telegram-bots.md.");
