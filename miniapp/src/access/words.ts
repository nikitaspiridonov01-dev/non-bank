// Words of the address the user's expenses are read at (this folder). They
// are fetched with it, and in other languages with the rest of the
// language: see i18n/parts.ts.
//
// The name of the section is said on the pages at the address as well, for
// whoever has to be sent back here: packages/server/src/words.ts.

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const en = {
  title: "AI and API",
  head: "Ask an AI about your expenses",
  note: "ChatGPT, Claude and others can read them at an address of your own. They can’t change anything.",

  /** Before it is turned on: what it means to have such an address, and what comes with it. */
  only: ["Whoever has the address sees your expenses", "Give it only to those you trust. The company behind the AI sees what it reads."],
  start: "Turn it on",
  before: [
    "There will be a locked copy of your expenses on our server. The only key to it is in your address.",
    "The address works in Shortcuts on the iPhone, in spreadsheets and in your own programs too.",
    "You can turn it off at any time: the copy is erased.",
  ],

  /** Once it is on: the two things to do. */
  give: "Send this to your AI",
  giveNote: "A ready text with your address in it, for a chat with ChatGPT, Claude, Gemini or another AI.",
  share: "Share",
  copy: "Copy the text",
  /** Next to a button that shares it. */
  copyShort: "Copy",
  /** As in "Copied the text for the AI". */
  text: "the text for the AI",
  ask: "Ask whatever you like",
  examples: ["What do I spend the most on?", "How much went on food in November?", "Who owes me money?"],

  /** What the user's cat asks in the picture; the answers are the user's own numbers. A category is called what it is called in the app. */
  scene: {
    kind: (category: string, month: string) => `${category} in ${month}?`,
    today: "Spent today?",
    owe: "Who owes me?",
    nobody: "Nobody",
  },

  /**
   * What the user's AI is given. `at`: the addresses, each a whole one,
   * because an AI opens those it was given and none it would have to make up.
   */
  request: (at: { all: string; month: string; last: string; year: string; debts: string }) => `Help me make sense of my expenses. I keep them in an app called Non Bank, and they can be read at the addresses below. Only read: nothing can be changed there.

Everything in short: ${at.all}
Expenses this month: ${at.month}
Expenses last month: ${at.last}
Expenses this year: ${at.year}
Who owes whom: ${at.debts}

Open the first address now, and the others when you need them. Open them exactly as they are written here, without changing a letter. If one doesn’t open, tell me so and don’t make anything up. Minus is money spent, plus is money received.

Begin with a few sentences about this month: how much I’m spending, on what, and what stands out. Then wait for my questions.`,

  /** Addresses that give one thing each. A tap copies one. */
  addresses: "Shortcuts, spreadsheets, programs",
  each: {
    today: ["Spent today", "In one sentence"],
    month: ["This month’s expenses", "As a text"],
    debts: ["Who owes whom", "As a text"],
    table: ["All expenses as a table", "CSV, for Google Sheets and Excel"],
    data: ["This month for a program", "JSON"],
    connector: ["Connector for an AI", "MCP, for Claude and others"],
  },
  /** As in "Copied the address". */
  address: "the address",
  hints: [
    "In Shortcuts it takes one action, “Get Contents of URL”, with such an address. What comes can be shown or read aloud.",
    "In Claude it’s “Add custom connector” under Connectors, with the connector’s address.",
    "Another period or a single category works too: how is written at the very end of “What is seen at the address”.",
  ],

  /** The page behind the address, for the user to see, and how things are with it. */
  seen: "What is seen at the address",
  seenNote: "This is what your AI reads. If it doesn’t open links, copy the text and paste it into the chat.",
  whole: "Copy all of it",
  /** As in "Copied the whole text". */
  all: "the whole text",
  sending: "Your expenses are on their way there…",
  unsent: "The latest isn’t there yet",
  updated: (when: string) => `Updated: ${when}`,
  opened: (when: string) => `Last read: ${when}`,
  /** Said while the page is open and somebody reads what is at the address. */
  heard: "Your expenses have just been read",

  anew: "New address",
  anewNote: "If the old one got into wrong hands",
  anewTitle: "Make a new address?",
  anewText: "The old one stops working at once. Your AI, Shortcuts and spreadsheets will need the new one.",
  anewYes: "Make a new one",
  made: "Your address is a new one now",
  off: "Turn it off",
  offTitle: "Turn off the address?",
  offText: "Nothing can be read there any more, and the copy of your expenses is erased from our server. Your expenses stay with you.",
  offYes: "Turn off",
} as const;

export type AccessWords = Loose<typeof en>;

export let a: AccessWords = partWords("access") ?? en;
onLanguage(() => { a = partWords("access") ?? en; });
