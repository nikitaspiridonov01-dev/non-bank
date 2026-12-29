// Words of the page where an AI is let in to the user's expenses, and
// whatever they build (this folder). They are fetched with it, and in other
// languages with the rest of the language: see i18n/parts.ts.
//
// Between asterisks stand names of what is in another app, exactly as they
// are there. The name of the section is said on the pages behind the links
// as well, for whoever has to be sent back here:
// packages/server/src/words.ts.

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const en = {
  title: "AI and API",
  /** The two halves of the page: for whoever asks an AI, and for whoever builds something. */
  halves: { label: "What for", ai: "AI", api: "API" },

  /** The first one. A text to send to an AI, with the links in it. */
  head: "Ask an AI about your expenses",
  note: "Send the prompt to ChatGPT, Claude or another AI. It opens your private link and reads the expenses. It can’t change anything.",
  share: "Share",
  copy: "Copy the prompt",
  /** Next to a button that shares it. */
  copyShort: "Copy",
  /** As in "Copied the prompt". */
  text: "the prompt",
  /** Some of them open links only once they are allowed to look on the web. */
  shut: "The AI says it can’t open links? Let it search the web: in Claude that’s *+* → *Web search*, in its iPhone app *Settings* → *Capabilities*.",

  /** Or a service that is given the link once, in its settings. */
  connect: "Connect it once (MCP)",
  claude: {
    name: "Claude",
    note: "Then in every chat, without the prompt",
    title: "Connect Claude",
    steps: [
      ["Open Claude", "The name and the link are filled in there."],
      ["Press *Continue*, then *Add*", "If it asks about signing in, choose *No sign-in*. If there’s *Connect* at the end, press that too."],
      ["Switch Non Bank on in a chat", "*+* → *Connectors*. After that you can ask on your phone too."],
    ],
    /** Said to somebody who is on a phone. */
    computer: "It’s easier on a computer: open this page there.",
    open: "Open Claude",
    copy: "Copy the link",
    waits: ["Waiting for Claude", "As soon as it connects, there’ll be a tick here."],
    came: ["Claude got through!", "Switch Non Bank on in a chat, and ask."],
    lost: "Claude says it has no tools for this? Check step 3, or begin a new chat.",
  },
  others: { name: "ChatGPT and others", note: "The link to connect by" },
  linked: (when: string) => `Connected: ${when}`,
  chatgpt: "ChatGPT connects only on its website, and not on every plan: *Plugins* → *+* → *Add custom MCP server*.",

  /** What the user's cat asks in the picture; the answers are the user's own numbers. A category is called what it is called in the app. */
  scene: {
    kind: (category: string, month: string) => `${category} in ${month}?`,
    today: "Spent today?",
    owe: "Who owes me?",
    nobody: "Nobody",
  },

  /**
   * What the user's AI is given. `at`: the links, each a whole one, because
   * an AI opens those it was given and none it would have to make up. The
   * last of them is for one that connects instead of opening.
   */
  request: (at: { all: string; month: string; last: string; year: string; debts: string; connector: string }) => `Help me make sense of my expenses. I keep them in an app called Non Bank, and they can be read by the links below. Only read: nothing can be changed there. If Non Bank is connected to you already (MCP), read them that way.

Everything in short: ${at.all}
Expenses this month: ${at.month}
Expenses last month: ${at.last}
Expenses this year: ${at.year}
Who owes whom: ${at.debts}

Open the first link now, and the others when you need them. Open them exactly as they are written here, without changing a letter. Minus is money spent, plus is money received.

If a link doesn’t open, or you have nothing to open links with, say so and don’t make anything up. Then tell me how to let you search the web, or how to connect this MCP server to you, which needs no sign-in: ${at.connector}

Begin with a few sentences about this month: how much I’m spending, on what, and what stands out. Then wait for my questions.`,

  /** The second half: links that give one thing each. A tap copies one. */
  api: {
    head: "For Shortcuts, spreadsheets and programs",
    note: "Each link gives one thing, and only to read. Tap one to copy it.",
    each: {
      today: ["Spent today", "In one sentence"],
      month: ["This month’s expenses", "As a text"],
      debts: ["Who owes whom", "As a text"],
      table: ["All expenses as a table", "CSV, for Google Sheets and Excel"],
      data: ["This month for a program", "JSON"],
    },
    hints: [
      "In Shortcuts it takes one action, *Get Contents of URL*, with such a link. What comes can be shown or read aloud.",
      "For another period put *today*, *week*, *last-month*, *year* or *2026-11* in place of *month*. At the end of a link you can add *?category=food* or *?search=coffee*.",
    ],
  },
  /** As in "Copied the link". */
  link: "the link",

  /** Whether anybody can read them, and what the user can do about it. */
  access: "Access to your expenses",
  closed: "Closed for now. It opens when you copy the prompt or a link.",
  /** The page behind the link, for the user to see, and how things are with it. */
  seen: "What is seen by the link",
  seenNote: "This is what your AI reads. If it doesn’t open links, copy the text and paste it into the chat.",
  whole: "Copy all of it",
  /** As in "Copied the whole text". */
  all: "the whole text",
  sending: "Your expenses are on their way there…",
  unsent: "The latest isn’t there yet",
  updated: (when: string) => `Updated: ${when}`,
  opened: (when: string) => `Last read: ${when}`,
  /** Said while the page is open and somebody reads them. */
  heard: "Your expenses have just been read",

  anew: "New link",
  anewNote: "If the old one got into wrong hands",
  anewTitle: "Make a new link?",
  anewText: "The old one stops working at once. Your AI, Shortcuts and spreadsheets will need the new one.",
  anewYes: "Make a new one",
  made: "Your link is a new one now",
  off: "Close the access",
  offTitle: "Close the access?",
  offText: "Nothing can be read by the link any more, and the copy of your expenses is erased from our server. Your expenses stay with you.",
  offYes: "Close",
  mind: [
    "Whoever has the link sees your expenses. The company behind an AI sees what the AI has read.",
    "While the access is open, a locked copy of your expenses is on our server. The only key to it is in your link.",
  ],
} as const;

export type AccessWords = Loose<typeof en>;

export let a: AccessWords = partWords("access") ?? en;
onLanguage(() => { a = partWords("access") ?? en; });
