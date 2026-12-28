// What moving between apps says: bringing in the file of another app for
// splitting expenses, and writing splits out for one (exchange/). In
// English; it is here and not with the other texts (i18n/en.ts) because
// those come with the app's first script, and this comes with Settings.
// Another language has these in its own file (i18n/ru.ts).

import { onLanguage, partWords } from "../i18n/index.ts";
import { joined } from "../i18n/plurals.ts";
import type { Loose } from "../i18n/parts.ts";

const many = (n: number, one: string, other: string) => `${n} ${n === 1 ? one : other}`;
/** What is brought in: splits alone, the user's own expenses alone, or some of both. */
export type Kind = "splits" | "expenses" | "all";
const counted = (n: number, kind: Kind) => (kind === "splits" ? many(n, "split", "splits") : kind === "expenses" ? many(n, "expense", "expenses") : many(n, "entry", "entries"));

const en = {
  // Settings → Import: anything no app has a file of, by way of an AI of the user's own (Ask.tsx).
  ai: "Anything, with your AI",
  aiNote: "Notes, photos, bank lists, chats",
  asks: {
    title: "With your AI",
    give: "Give your AI this request",
    giveNote: "It tells how to make a table this app reads.",
    copy: "Copy the request",
    /** Next to a button that shares it. */
    copyShort: "Copy",
    share: "Share",
    /** After "Copied". */
    copied: "the request",
    add: "Add what you have",
    addNote: "Notes, photos, bank lists, chats: anything.",
    bring: "Bring its answer here",
    bringNote: "You’ll see all of it before it is added.",
    paste: "Paste",
    file: "Choose a file",
    /** Where the app may not look at the clipboard by itself. */
    pasteTitle: "Paste the answer",
    pasteHint: "The table, or the whole answer",
    check: "Read it",
    /** What was pasted is what was copied here. */
    same: "That is the request itself. Paste what your AI has answered.",
    none: "There is no table of this app in it. Ask your AI to begin it with the line from the request.",
  },
  /**
   * What the user gives to their AI. In braces is what ask.ts puts there: the first line of the table, the user's categories, and three of
   * those for the examples. The names of the columns, the three words of the first one and "me" stay as they are in every language; the
   * last line is one that nothing else says.
   */
  request: `I’m moving my expenses into Non Bank, an app for keeping track of money and splitting it with friends. Turn everything I give you into one table for it: notes, spreadsheets, chats, photos, lists from a bank, exports of other apps.

Give me the table as a file called nonbank.csv, in UTF-8. If you can’t make files, write it in one code block, or in several where it is long, each of them beginning with the first line below.

Do all of it yourself, without asking me to confirm anything. Where something isn’t clear, take what is most likely, and tell me in a few words after the table what you assumed. Ask only where a wrong guess would change who owes whom, or how much. Then ask everything at once, in plain words and without the names of the columns.

The first line is always this one, to the letter:
{head}

Every line after it is one expense:
- nonbank-1: one of three words, expense, income or payback. An income is money that came to me: a salary, a refund. A payback is money handed over to settle a debt.
- date: like 2026-05-31. A date without a year is the latest one that has already been; today is {today}.
- title: short, the way I would call it: Groceries, Taxi home.
- category: one of these, to the letter, or nothing where none fits: {categories}.
- amount: the whole sum, with a point and without spaces: 1234.50. Never below zero.
- currency: its three letters, like EUR. Where none is named, it is {currency}.
- paid_by: who paid: me, or someone’s name. If several people did: me=50.00; Mila=34.00
- for: who it was for. Nothing, if it was for me alone. Shared equally: me; Mila; Dan. Shared otherwise: me=20.00; Mila=64.00, which comes to the whole sum.
- note: anything else worth keeping. Nothing, as a rule.
In a payback, paid_by is who gave the money and for is who got it.

For example:
{head}
expense,2026-05-01,Coffee,{food},3.40,EUR,me,,
expense,2026-05-02,Dinner,{food},84.00,EUR,me,me; Mila; Dan,
expense,2026-05-03,Taxi,{transport},25.00,EUR,Dan,me=10.00; Dan=15.00,to the airport
income,2026-05-05,Salary,{salary},2400.00,EUR,,,
payback,2026-05-10,,,28.00,EUR,Mila,me,

And also:
- Every expense gets a line of its own. Leave none out and don’t add any together. Totals and balances are not expenses.
- One person is written the same way everywhere.
- A cell with a comma in it goes in double quotes.

Here is what I have:
`,

  // Settings → Import: where a file can be from, and where it is found there.
  sources: [
    ["Non Bank", "A copy from Export or the iPhone app"],
    ["Splitwise", "A group’s “Export as spreadsheet”"],
    ["Settle Up", "The CSV file it sends by email"],
    ["Spliit", "A group’s export as JSON"],
    ["IHateMoney", "bills.csv or bills.json of a project"],
    ["Cospend", "A project’s export"],
  ] as const,
  /** Before the files the demo has for trying. */
  samples: "Try one:",

  // A file that was chosen.
  unknown: "The app can’t read this file by itself. Your AI can turn it into one the app reads.",
  /** Spliit's table, which has a person's share where their balance should be. */
  spliitTable: "Spliit’s table leaves out who paid. Export the group as JSON there and bring that file.",
  nothing: "There is nothing to bring in this file",
  /** The table an AI has made, without its dates or its amounts. */
  columns: "The table has no column with the dates, or none with the amounts. Ask your AI for all the columns of the request.",

  // What the file holds, and who its people are.
  from: (service: string) => `From ${service}`,
  /** The table an AI has made. */
  made: "Check before adding",
  /** `people` is nought where the user is alone in some of it. */
  holds: (expenses: number, incomes: number, paybacks: number, people: number) =>
    `${joined("and", [[expenses, many(expenses, "expense", "expenses")], [incomes, many(incomes, "income", "incomes")], [paybacks, many(paybacks, "payment", "payments")]]) || "Nothing"}${people > 0 ? ` between ${people} people` : ""}`,
  /** What was spent in it, in each currency, to compare with what the user knows. */
  spent: (sums: string) => `${sums} spent`,
  skipped: (n: number) => `${many(n, "row", "rows")} couldn’t be read and ${n === 1 ? "is" : "are"} left out.`,
  /** Rows of the table an AI has made: what one of the others bought for themselves. */
  theirs: (n: number) => (n === 1 ? "One row is somebody else’s own expense and is left out." : `${n} rows are other people’s own expenses and are left out.`),
  unsure: (n: number) => `${n === 1 ? "One was" : `${n} were`} paid by several people and the file doesn’t say who paid how much: equal parts are assumed.`,
  /** Rows of the table that can't be read, each with what is wrong with it. */
  wrong: (n: number) => `${many(n, "row", "rows")} can’t be read`,
  row: (n: number) => `Row ${n}`,
  why: {
    kind: (said: string) => `“${said}” is neither an expense, an income nor a payback`,
    day: (said: string) => (said ? `the day isn’t clear: ${said}` : "no day"),
    amount: (said: string) => (said ? `the amount isn’t clear: ${said}` : "no amount"),
    currency: (said: string) => `no such currency: ${said}`,
    payer: "it doesn’t say who paid",
    payee: "it doesn’t say who got the money",
    payback: "several people gave and several got it",
    paid: (comes: string, total: string) => `what was paid comes to ${comes}, not ${total}`,
    shares: (comes: string, total: string) => `the shares come to ${comes}, not ${total}`,
  },
  wrongMore: (n: number) => `and ${many(n, "more row", "more rows")}`,
  wrongHow: "They stay out for now. Let your AI mend them and bring its new table: nothing is added twice.",
  wrongCopy: "Copy for your AI",
  /** After "Copied". */
  wrongCopied: "the list for your AI",
  /** What the user gives to their AI for it to mend them; the rows follow. */
  mend: "These rows of the table can’t be read. Mend them and give me the whole table once more, in the same form:",

  me: "Which one are you?",
  others: "The others",
  /** Another name in the table that is the user's as well. */
  self: "That’s me",
  /** Next to a name of the file: nobody the user has yet, or a friend of theirs called the same. One called otherwise is named. */
  fresh: "New friend",
  known: "Your friend",
  whoIs: (name: string) => `Who is ${name}?`,
  /** A row of a file that names no currency. */
  currency: "Currency",
  currencyNote: "The file doesn’t name one",
  // Everything in the file, as it will be in the list, each with a tick to take away.
  rows: "What to add",
  all: "Select all",
  none: "Deselect all",
  /** Under a row without its tick: something like it is here, called the same or called so. */
  hereSame: "You have it already",
  here: (title: string) => `You have it: ${title}`,
  add: (n: number, kind: Kind) => (n === 0 ? "Nothing to add" : `Add ${counted(n, kind)}`),
  adding: (part: string) => `Adding… ${part}`,
  again: "Bringing the same file again adds only what is new in it.",
  allHere: "Everything in this file is here already.",
  /** `unseen`: splits the user is in that a friend brought from the same file first, knowing the user by another name. */
  added: (added: number, kind: Kind, known: number, unseen: number) => {
    const said = added === 0 ? (unseen === 0 ? "Everything in this file is here already" : "Nothing new to add")
      : `Added ${counted(added, kind)}${known > 0 ? `. ${known} ${known === 1 ? "was" : "were"} here already` : ""}`;
    return unseen === 0 ? (added > 0 && known > 0 ? `${said}.` : said)
      : `${said}. ${unseen} of yours ${unseen === 1 ? "is" : "are"} with a friend who brought this file first: ask them for an invite.`;
  },
  /** What money one friend handed another is called, by their names in the file. */
  handed: (from: string, to: string) => `${from} paid ${to}`,

  // Settings → Export → for another app.
  other: "For another app",
  otherNote: "Your splits as a file other split apps take in",
  otherHow: "Open the other app’s import and choose the file there.",
  whose: "Whose splits",
  everyone: "Everyone",
  count: (n: number) => (n === 0 ? "No splits here yet" : many(n, "split", "splits")),
  table: "Splitwise table",
  tableNote: "For Tricount, Splitser, Settle Up and Cospend",
  bills: "IHateMoney bills",
  billsNote: "For IHateMoney",
};

export type ExchangeWords = Loose<typeof en>;

/** In the language in use. */
export let x: ExchangeWords = partWords("exchange") ?? en;
onLanguage(() => { x = partWords("exchange") ?? en; });
