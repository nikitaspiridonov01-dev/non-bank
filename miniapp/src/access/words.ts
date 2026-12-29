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
  share: "Share the prompt",
  copy: "Copy the prompt",
  /** As in "Copied the prompt". */
  text: "the prompt",

  /** Or a service that is given the link once, in its settings. */
  connect: "Connect it once (MCP)",
  claude: {
    name: "Claude",
    note: "Then in every chat, without the prompt",
    title: "Connect Claude",
    steps: [
      ["Open Claude", "The name and the URL are filled in there."],
      ["Press *Continue*, then *Add*", "If it asks about signing in, choose *No sign-in*. If there’s *Connect* at the end, press that too."],
      // What it is called in that menu differs from one user to another (https://claude.com/docs/connectors/getting-started).
      ["Switch Non Bank on in a chat", "Tap *+* in the message field, open *Connectors* or *Plugins*, and turn on *Non Bank*. Now ask about your expenses."],
    ],
    open: "Open Claude",
    /** For whoever does it without that window: what the button does, and what for, smaller. The link is called a URL over there, and so it is here. */
    copy: ["Copy the URL", "to add the connector by hand"],
    waits: ["Waiting for Claude", "As soon as it connects, there’ll be a tick here."],
    came: ["Claude got through!", "Switch Non Bank on in a chat, and ask."],
    lost: "Claude says it has no tools for this? Check step 3, or begin a new chat.",
  },
  others: { name: "ChatGPT and others", note: "The URL to connect by" },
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

  /**
   * The second half: links for other apps. A tap copies one. Each row says
   * what comes by it, and shows the link. The first of them go anywhere, and
   * are told of so; what is made for one app only stands under its name.
   */
  api: {
    head: "Your expenses in other apps",
    note: "Use these links in your integrations: they answer with the same numbers as Non Bank. Tap\u00a0to\u00a0copy.",
    /** What stands in the links where the secret is. */
    dots: "The dots are your private key. It’s copied in full.",
    any: {
      name: "For any app",
      today: "Today’s total",
      /** What is answered there, word for word: packages/server/src/words.ts. */
      says: (sum: string) => `“Spent today: ${sum}”`,
      month: ["This month’s expenses", "Totals by category and the list"],
      debts: ["Who owes whom", "A line for each friend"],
      how: "For example, in *Shortcuts* on iPhone, paste the link into the action *Get Contents of URL*. The answer can be shown or read aloud.",
    },
    sheets: {
      name: "Google Sheets",
      /** An empty one: it won't write over what is there. */
      formula: ["Formula for an empty sheet", "Paste it into a cell: all your expenses appear and stay up to date"],
    },
    raw: { name: "CSV and JSON", table: "All expenses", data: "This month’s expenses" },
    /** What can be changed in a link, and added to it, each with an example over it. After the period stand all there are. What is searched: packages/server/src/access/pages.ts, `chosen`. */
    narrow: {
      name: "Period and filters",
      period: ["Period", "Which days you want. In place of *last-month* you can write:"],
      category: ["Filter by category", "Only the expenses of one category. Write its name as it is in the app."],
      search: ["Search", "Only the expenses with this word in the title, the note, a friend’s name or the group’s name."],
      /** What is looked for in the example. */
      word: "coffee",
      how: (both: string) => `Filters go at the very end of a link with expenses or their sum. Both together: *${both}*`,
    },
  },
  /** As in "Copied the link". */
  link: "the link",
  /** What a connector is added by, called as it is over there. */
  url: "the URL",
  formula: "the formula",

  /** What all of it goes by. There is one from the moment the user takes something along, and it is in whatever they take. */
  access: "Your private link",
  about: "It’s inside everything you copy here. Whoever has it can read your expenses, nothing more.",
  closed: "There’s none yet: it’s made when you copy something here. Whoever has it can read your expenses, nothing more.",
  /** The page behind it, for the user to see, and how things are with it. */
  seen: "See what it shows",
  seenTitle: "What your link shows",
  seenNote: "This is what your AI reads. If it doesn’t open links, copy the text and paste it into the chat.",
  whole: "Copy all of it",
  /** As in "Copied the whole text". */
  all: "the whole text",
  sending: "Your expenses are on their way there…",
  unsent: "The latest expenses aren’t there yet",
  unopened: "Nobody has opened it yet",
  opened: (when: string) => `Last opened: ${when}`,
  /** Said while the page is open and somebody reads them. */
  heard: "Your expenses have just been read",

  anew: "New link",
  anewNote: "If the old one got into wrong hands",
  anewTitle: "Make a new link?",
  anewText: "The old one stops working at once. Your AI and the other apps will need the new one.",
  anewYes: "Make a new one",
  made: "Your link is a new one now",
  off: "Delete the link",
  offTitle: "Delete the link?",
  offText: "Nothing can be read by it any more, and the copy of your expenses is erased from our server. Your expenses stay with you.",
  offYes: "Delete",
  mind: [
    "What an AI has read, its company sees too.",
    "While there’s a link, a locked copy of your expenses is on our server. The only key to it is in the link.",
  ],
} as const;

export type AccessWords = Loose<typeof en>;

export let a: AccessWords = partWords("access") ?? en;
onLanguage(() => { a = partWords("access") ?? en; });
