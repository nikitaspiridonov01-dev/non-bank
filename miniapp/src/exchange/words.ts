// What moving between apps says: bringing in the file of another app for
// splitting expenses, and writing splits out for one (exchange/). In
// English; it is here and not with the other texts (i18n/en.ts) because
// those come with the app's first script, and this comes with Settings.
// Another language has these in its own file (i18n/ru.ts).

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const many = (n: number, one: string, other: string) => `${n} ${n === 1 ? one : other}`;

const en = {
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
  unknown: "The app can’t read this file. It reads its own copies, the iPhone app’s export, and files of Splitwise, Settle Up, Spliit, IHateMoney and Cospend.",
  /** Spliit's table, which has a person's share where their balance should be. */
  spliitTable: "Spliit’s table leaves out who paid. Export the group as JSON there and bring that file.",
  nothing: "There is nothing to bring in this file",

  // What the file holds, and who its people are.
  from: (service: string) => `From ${service}`,
  holds: (expenses: number, paybacks: number, people: number) =>
    `${[expenses > 0 ? many(expenses, "expense", "expenses") : "", paybacks > 0 ? many(paybacks, "payment", "payments") : ""].filter(Boolean).join(" and ")} between ${people} people.`,
  skipped: (n: number) => `${many(n, "row", "rows")} couldn’t be read and ${n === 1 ? "is" : "are"} left out.`,
  unsure: (n: number) => `${n === 1 ? "One was" : `${n} were`} paid by several people and the file doesn’t say who paid how much: equal parts are assumed.`,
  me: "Which one are you?",
  others: "The others",
  /** Next to a name of the file: nobody the user has yet, or a friend of theirs called the same. One called otherwise is named. */
  fresh: "New friend",
  known: "Your friend",
  whoIs: (name: string) => `Who is ${name}?`,
  /** A row of a file that names no currency. */
  currency: "Currency",
  currencyNote: "The file doesn’t name one",
  add: (n: number) => `Add ${many(n, "split", "splits")}`,
  adding: (part: string) => `Adding… ${part}`,
  again: "Bringing the same file again adds only what is new in it.",
  /** `unseen`: those the user is in that a friend brought from the same file first, knowing the user by another name. */
  added: (added: number, known: number, unseen: number) => {
    const said = added === 0 ? (unseen === 0 ? "Everything in this file is here already" : "Nothing new to add")
      : `Added ${many(added, "split", "splits")}${known > 0 ? `. ${known} ${known === 1 ? "was" : "were"} here already` : ""}`;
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
