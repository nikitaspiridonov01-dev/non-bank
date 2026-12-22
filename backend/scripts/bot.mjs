// Tells Telegram about the bot: where its updates go, its commands, texts and
// menu button. Safe to repeat.
//
//   TELEGRAM_BOT_TOKEN=… TELEGRAM_WEBHOOK_SECRET=… node scripts/bot.mjs setup https://staging.non-bank.app
//   TELEGRAM_BOT_TOKEN=… node scripts/bot.mjs status
//
// What only @BotFather can do is in docs/telegram-bots.md.

const [, , action, site] = process.argv;
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret } = process.env;

// Up to 512 characters, in an empty chat with the bot; up to 120 on its page.
const DESCRIPTION = [
  "Split bills with friends: equally, by amounts, or item by item from a photo of the receipt.",
  "Non Bank remembers who owes whom in any currency and shows the cheapest way to pay back.",
  "",
  "Your own expenses stay in your Telegram cloud: only you see them.",
].join("\n");
const SHORT_DESCRIPTION = "Split bills with friends and see who owes whom, in any currency.";
const COMMANDS = [
  { command: "start", description: "Open Non Bank" },
  { command: "help", description: "How it works" },
];

async function call(method, params = {}) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(params),
    });
  } catch {
    // The address has the token in it: never let it into a log.
    throw new Error(`${method}: no connection to Telegram`);
  }
  const { ok, result, description } = await response.json();
  if (!ok) throw new Error(`${method}: ${description}`);
  return result;
}

if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
const { username, has_main_web_app: hasApp } = await call("getMe");

if (action === "setup") {
  if (!/^https:\/\/[\w.-]+$/.test(site ?? "") || !/^[\w-]{32,256}$/.test(secret ?? "")) {
    throw new Error("Usage: bot.mjs setup https://<site>, with TELEGRAM_WEBHOOK_SECRET of 32 or more characters");
  }
  await call("setWebhook", {
    url: `${site}/tg/webhook`, secret_token: secret, allowed_updates: ["message", "callback_query", "my_chat_member"],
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
