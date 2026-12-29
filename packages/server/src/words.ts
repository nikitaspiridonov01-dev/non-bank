// What the bot says, in every language it speaks. One table of the same
// keys per language: English here, each other one in a file of its own
// (words.ru.ts). `wordsFor` picks the reader's, and English stands in for a
// language that has no table.
//
// A message is read by the one it goes to, so it is in their language, and
// that is the language their app is in: the app says it with every call
// (sync.ts, visit). Until someone has opened the app it is the language of
// their Telegram.
//
// Whoever adds a language: a name can't be declined and nobody knows
// whether a friend is a he or a she. Where a language marks either, the
// sentence is turned so that the name stands apart ("Mila: the split is
// changed") or the verb has no gender. The Russian is written so.
//
// Names, titles and amounts come here already escaped for Telegram's HTML
// (messages.ts), names in bold.

import { de } from "./words.de.ts";
import { es } from "./words.es.ts";
import { fr } from "./words.fr.ts";
import { ru } from "./words.ru.ts";

export interface Words {
  /** How numbers and money are written. */
  locale: string;
  /** In place of a name nobody gave. */
  someone: string;
  /** In place of the title of a split that has none, and of an expense that was planned without one. */
  split: string;
  plannedExpense: string;
  /** In place of the name of a group on its picture, where that is in letters a picture can't be written with. */
  group: string;
  /** A title as it stands in a sentence. */
  quote: (title: string) => string;

  // Buttons.
  open: string;
  openApp: string;
  settleUp: string;
  splitIt: string;
  notThem: string;
  wrong: string;
  /** Under an invitation to a group, and under one to the app itself (inline.ts). */
  join: string;
  joinApp: string;

  // What happened to a split, told to someone in it. `who` did it.
  added: (emoji: string, who: string, title: string, total: string) => string;
  repeated: (who: string, title: string, total: string) => string;
  repeatedOwn: (title: string, total: string) => string;
  plannedOwn: (emoji: string, title: string, total: string) => string;
  edited: (who: string, title: string, news: string) => string;
  /** What was changed, after the title: one of these, or nothing. */
  news: { total: (before: string, after: string) => string; title: (was: string) => string; shares: string; payer: string };
  deleted: (who: string, title: string) => string;
  restored: (who: string, title: string) => string;
  removed: (who: string, title: string) => string;
  /** Under a message about a split: what it comes to for the reader. */
  youOwe: (sum: string) => string;
  youGetBack: (sum: string) => string;

  // Money paid back. `got`: it was paid to the reader, and not by them.
  paidYouBack: (who: string, amount: string) => string;
  markedPaid: (who: string, amount: string) => string;
  payback: {
    cancelled: (who: string, amount: string) => string;
    restored: (who: string, amount: string) => string;
    turned: (who: string, amount: string, got: boolean) => string;
    total: (who: string, got: boolean, before: string, amount: string) => string;
    day: (who: string, amount: string, got: boolean) => string;
    something: (who: string, amount: string, got: boolean) => string;
  };
  /** All the debts between the two, closed at once: `sums` is a list of them, each in its currency. The two lines after it say what was handed over for all of it. */
  settled: {
    closed: (who: string, sums: string) => string;
    toYou: (sum: string) => string;
    byYou: (sum: string) => string;
    cancelled: (who: string, sums: string) => string;
  };
  /** Someone without Telegram marked a debt as paid on a web page: `to` when the money went to somebody else, `title` of the split unless it was for everything the two share. */
  webPaid: (name: string, amount: string, to: string | null, title: string | null) => string;

  // The rest of what comes by itself.
  reminder: (emoji: string, what: string) => string;
  /** `name`: what the reader called them before they came. */
  joined: (who: string, name: string | null) => string;
  /** Someone came into a group by the reader's link. `name`: what the reader calls them, where it isn't `who`. */
  groupJoined: (who: string, group: string, name: string | null) => string;
  nudge: (who: string, sum: string) => string;
  imported: (who: string, count: number) => string;
  planStopped: (emoji: string, title: string, who: string) => string;
  planLeft: (emoji: string, title: string, name: string) => string;
  planUnfriended: (emoji: string, title: string) => string;

  /** The reader's phone told of a payment with Apple Pay (purchases.ts): in which shop and how much, as far as it said. `type` and `drop` are buttons: for a sum it didn't say, and for what isn't to be kept. */
  purchase: { told: (shop: string | null, sum: string | null) => string; type: string; drop: string; dropped: string };

  // What the bot answers in its chat.
  start: (name: string) => string;
  /** `bot`: its username, without the @. */
  help: (bot: string) => string;
  receipt: string;
  /** Under a button of a message, once it is pressed. */
  done: string;
  undone: string;
  undoneAll: string;
  unlinked: string;
  tooLate: string;

  /** Thanks in Telegram Stars. */
  tip: {
    title: string;
    description: string;
    label: string;
    outdated: string;
    thanks: (stars: number) => string;
    support: (link: string) => string;
  };

  /** Under a file the bot sends. */
  files: { export: string; copy: string; other: string };

  /** On the picture a link is shown with (cards.ts). It is read by everyone in the chat, so it says "you" to nobody in particular. */
  card: {
    /** What dates are written by. */
    dates: string;
    /** Nothing stands between two people. */
    even: string;
    /** The kinds of expenses, as the app calls them (its `categories`), by their ids. */
    kinds: Readonly<Record<string, string>>;
  };
  /** The message a link goes to a chat with (share.ts). It is sent as it is, by the user and to a friend: a title in it is not escaped. */
  share: {
    split: (title: string) => string;
    debts: string;
    group: (name: string) => string;
    /** To the app itself. It may be read by one friend or by many. */
    app: string;
  };
  /** What the user sees of the invitations before one is sent (inline.ts): how many are in a group, themselves among them, and what the one to the app is for: with groups before it, and without any. */
  inline: { people: (count: number) => string; app: string; noGroup: string; noGroups: string };
}

const stars = (n: number) => (n === 1 ? "1 Star" : `${n} Stars`);
/** A shop and a sum in one line, or whichever of them is known. */
export const both = (shop: string | null, sum: string | null): string => [shop, sum].filter((one) => one !== null).join(", ");

const en: Words = {
  locale: "en",
  someone: "Someone",
  split: "Split",
  plannedExpense: "A planned expense",
  group: "Group",
  quote: (title) => `“${title}”`,

  open: "Open",
  openApp: "Open Non Bank",
  settleUp: "Settle up",
  splitIt: "Split it",
  notThem: "That’s not them",
  wrong: "That’s wrong",
  join: "Join the group",
  joinApp: "Join Non Bank",

  added: (emoji, who, title, total) => `${emoji} ${who} added you to ${title}, ${total} in total.`,
  repeated: (who, title, total) => `🔁 ${title} from ${who} is here again, ${total} in total.`,
  repeatedOwn: (title, total) => `🔁 ${title} is added again, ${total} in total.`,
  plannedOwn: (emoji, title, total) => `${emoji} ${title} is added as planned, ${total} in total.`,
  edited: (who, title, news) => `✏️ ${who} changed ${title}${news}.`,
  news: {
    total: (before, after) => `: ${before} → ${after}`,
    title: (was) => `, it was ${was}`,
    shares: ": the shares are different now",
    payer: ": someone else paid",
  },
  deleted: (who, title) => `🗑 ${who} deleted ${title}.`,
  restored: (who, title) => `↩️ ${who} brought back ${title}.`,
  removed: (who, title) => `${who} took you out of ${title}.`,
  youOwe: (sum) => `You owe ${sum}.`,
  youGetBack: (sum) => `You get back ${sum}.`,

  paidYouBack: (who, amount) => `💸 ${who} paid you back ${amount}.`,
  markedPaid: (who, amount) => `✅ ${who} marked your ${amount} as paid back.`,
  payback: {
    cancelled: (who, amount) => `↩️ ${who} cancelled the payback of ${amount}. The debt is as it was before.`,
    restored: (who, amount) => `↩️ ${who} brought the payback of ${amount} back. It counts again.`,
    turned: (who, amount, got) => `✏️ ${who} turned a payback around: ${amount} now counts as paid ${got ? "to you" : "by you"}.`,
    total: (who, got, before, amount) => `✏️ ${who} changed what ${got ? "was paid back to you" : "you paid back"}: ${before} → ${amount}.`,
    day: (who, amount, got) => `✏️ ${who} changed the day of the ${amount} ${got ? "paid back to you" : "you paid back"}.`,
    something: (who, amount, got) => `✏️ ${who} changed something about the ${amount} ${got ? "paid back to you" : "you paid back"}.`,
  },
  settled: {
    closed: (who, sums) => `🤝 ${who} settled everything between you: ${sums}.`,
    toYou: (sum) => `Paid to you for all of it: ${sum}.`,
    byYou: (sum) => `Paid by you for all of it: ${sum}.`,
    cancelled: (who, sums) => `↩️ ${who} cancelled the payback of ${sums}. The debts are as they were before.`,
  },
  webPaid: (name, amount, to, title) =>
    `💸 ${name} marked ${amount} as paid back${to === null ? "" : ` to ${to}`}${title === null ? ", on the web page of everything you share" : ` for ${title}, on its web page`}.`,

  reminder: (emoji, what) => `${emoji} ${what} is due today.`,
  joined: (who, name) => `👋 ${who} joined${name === null ? "" : ` as ${name}`} and now sees the splits you share.`,
  groupJoined: (who, group, name) => `👋 ${who} joined ${group}${name === null ? "" : ` as ${name}`}.`,
  nudge: (who, sum) => `👋 ${who} reminds you: you owe ${sum}.`,
  imported: (who, count) =>
    `📥 ${who} brought their history from another app, with ${count === 1 ? "a split you are in. It is" : `${count} splits you are in. They are`} in your list now.`,
  planStopped: (emoji, title, who) => `${emoji} ${title} won’t be added by itself any more: ${who} stopped it.`,
  planLeft: (emoji, title, name) => `${emoji} ${title} won’t be added by itself any more: ${name} deleted their account.`,
  planUnfriended: (emoji, title) => `${emoji} ${title} won’t be added by itself any more: someone in it is no longer among your friends.`,

  purchase: {
    told: (shop, sum) => `💳 ${both(shop, sum)}\n${sum === null ? "It’s with your expenses now, but the phone didn’t say how much it was." : "It’s with your expenses now. Paid for others too? Split it."}`,
    type: "Type the amount",
    drop: "Don’t keep it",
    dropped: "It won’t be kept. If it’s in the app already, it goes the next time you open it.",
  },

  start: (name) =>
    `Hi, ${name}! Non Bank splits bills with friends: by equal shares, by amounts, ` +
    "or item by item from a photo of the receipt. It remembers who owes whom in any currency.\n\n" +
    "Got a receipt? Send me a photo of it right here, and I’ll read it for you.",
  help: (bot) =>
    "Open the app, tap + and add a split. Send it to your friends from there: they open the link, pick their name, " +
    "and see their share. I write here when someone adds you to a split, changes it or pays you back.\n\n" +
    "A photo of a receipt sent to this chat opens the app with its lines read: one tap, and you say who had what.\n\n" +
    "Hold an iPhone to the terminal in a shop, and the purchase can add itself: in the app, Settings → Apple Pay.\n\n" +
    `To invite friends to a group, type @${bot} in any chat and pick the group: whoever taps the button is in it.`,
  receipt: "🧾 A receipt? I’ll read what is on it, and you say who had what.",
  done: "Done",
  undone: "Removed. The debt is back as it was.",
  undoneAll: "Removed. All of it is back as it was.",
  unlinked: "They no longer see your splits.",
  tooLate: "This is no longer possible.",

  tip: {
    title: "Support Non Bank",
    description: "A donation to the people who make Non Bank, with nothing in return. The app stays free for everyone.",
    label: "Thank you",
    outdated: "This payment form is out of date. Open Non Bank and try once more.",
    thanks: (n) => `⭐ Thank you! ${stars(n)} received: it helps keep Non Bank free for everyone.`,
    support: (link) => `Stars sent to Non Bank are a donation, with nothing in return. If something went wrong with a payment, write to us: ${link}`,
  },

  files: {
    export: "📦 Your Non Bank data, as you asked.",
    copy: "📦 A copy of your own expenses: one comes every month. Keep the file. Settings → Import brings everything back from it.",
    other: "📤 Your splits, written for another app. Open its import and choose this file.",
  },

  card: {
    dates: "en-GB",
    even: "All square",
    kinds: {
      groceries: "Groceries", food: "Food", transport: "Transport", rent: "Rent", utilities: "Utilities", subscription: "Subscriptions",
      entertainment: "Fun", hotel: "Stay", fashion: "Clothes", healthcare: "Health", electronics: "Tech", maintenance: "Repairs",
      education: "Learning", family: "Family", pet: "Pets", gift: "Gifts", salary: "Salary", investments: "Investments",
    },
  },
  share: {
    split: (title) => `“${title}” is split in Non Bank. Open it to see your share.`,
    debts: "Everything we’ve split in Non Bank, and how we stand.",
    group: (name) => `“${name}” in Non Bank: what we share, and who owes whom.`,
    app: "Let’s split bills in Non Bank: it remembers who owes whom, in any currency.",
  },
  inline: {
    people: (n) => (n === 1 ? "Only you so far" : `${n} people`),
    app: "Invite to Non Bank",
    noGroup: "To the app itself, not to a group",
    noGroups: "You have no groups yet. This invites to the app itself.",
  },
};

const ALL: Readonly<Record<string, Words>> = { en, de, es, fr, ru };

/** The languages the bot speaks, by their codes. */
export const SPOKEN: readonly string[] = Object.keys(ALL);

/** The words of a language as Telegram or the app names it, "ru" or "ru-RU"; English for one the bot doesn't speak, and for none. */
export function wordsFor(lang: string | null | undefined): Words {
  return ALL[(lang ?? "").slice(0, 2).toLowerCase()] ?? en;
}
