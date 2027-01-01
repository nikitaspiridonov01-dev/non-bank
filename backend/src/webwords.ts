// The words of the pages a browser opens: a split (/s/…, websplit.ts) and
// everything shared with one person (/d/…, webdebts.ts); and what a phone is
// answered that tells of a payment (/pay/…, pay.ts).
//
// A page speaks the language of whoever reads it, as their browser asks for
// it (Accept-Language); one that isn't here is English. English is here;
// another language is a file with the same keys (webwords.ru.ts), added to
// WEB_WORDS.
//
// A name is always put as it is, never in a case of its own: where a
// sentence would bend it, the sentence is turned so that the name is its
// subject or stands after a colon. Nothing is said in a form that depends
// on whether someone is a man or a woman.

import type { LineKind } from "../../packages/core/src/index.ts";
import { de } from "./webwords.de.ts";
import { es } from "./webwords.es.ts";
import { fr } from "./webwords.fr.ts";
import { ru } from "./webwords.ru.ts";

const en = {
  /** The language of the page, for `<html lang>`. */
  lang: "en" as string,
  /** What amounts and dates are written by. */
  locale: "en" as string,
  dates: "en-GB" as string,
  /** Whoever has no name, and a split that has none. */
  someone: "Someone",
  untitled: "Split",

  from: (name: string) => `${name} shared this split with you`,
  description: (name: string) => `${name} split this with you in Non Bank. Open it to see your share.`,
  who: "Who are you?",
  whoNote: "Pick your name to see your share.",
  share: (name: string) => `${name}, your share`,
  notYou: "Not you?",
  /** One person's part of a line others have too, in the app's words (miniapp `split.line`): with how many it was shared, or how much of it was theirs. */
  sharedBy: (people: number) => `shared by ${people}`,
  part: (mine: number, whole: number) => `${mine} of ${whole} parts`,
  /** A part next to the name of whoever has it, where the parts are not equal: "Ana 2 parts". */
  parts: (count: number) => `${count} ${count === 1 ? "part" : "parts"}`,
  percent: (value: number) => `${value}%`,
  charge: { fee: "Service", tip: "Tip", discount: "Discount", markup: "Markup" } satisfies Record<Exclude<LineKind, "item">, string> as Record<Exclude<LineKind, "item">, string>,
  owe: (name: string, sum: string) => `You owe ${name} ${sum}`,
  iPaid: (name: string) => `I paid ${name}`,
  where: (name: string) => `Where to pay ${name}`,
  notYet: "Not yet",
  ask: (name: string, sum: string) => `Mark ${sum} as paid to ${name}? They get a message, and can undo it if the money hasn’t arrived.`,
  yes: (sum: string) => `Yes, I paid ${sum}`,
  paid: (name: string, sum: string) => `You marked ${sum} as paid to ${name}`,
  paidNote: (name: string) => `${name} can undo it if the money hasn’t arrived.`,
  more: (sum: string) => `${sum} more is open since the split was changed.`,
  cancelled: (name: string) => `${name} says this payment hasn’t arrived`,
  noMore: (name: string) => `Sort it out with ${name}: only they can mark it as paid now.`,
  settled: (name: string) => `Nothing to pay: you and ${name} are even`,
  getBack: (name: string, sum: string) => `${name} owes you ${sum}`,
  even: "You’re even in this split",
  /** A receipt that waits for its people to tick what they had of it, as in the app (miniapp claims/): the list of who has, and the visitor's own ticks. */
  tick: {
    heading: "Who has ticked their items",
    until: "Until everyone has ticked their items, nobody owes anybody.",
    rest: (name: string) => `Everyone has ticked. ${name} will share out what is left.`,
    done: "ticked",
    todo: "not ticked",
    who: "Pick your name to tick what you had.",
    title: "What did you have?",
    note: "Tick everything you had, shared things too.",
    saved: "Your items are ticked. You can change them while the split waits.",
    save: "Done",
    again: "Save changes",
  },
  /** Over the one list of everyone in the split: the share of each, and under the name what they paid and whom they owe. */
  shares: "Shares",
  paidUp: (sum: string) => `paid ${sum}`,
  owes: (name: string) => `owes ${name}`,
  paidTo: (name: string) => `paid ${name}`,
  evenWith: (name: string) => `even with ${name}`,
  receipt: (lines: number) => `Receipt · ${lines} ${lines === 1 ? "line" : "lines"}`,
  /** Over its lines, when it was bought: what the paper says, and not the date of the split. */
  bought: "Date on the receipt",
  telegram: "On Telegram?",
  telegramNote: "Open this split in Non Bank to keep it with your other splits and to split your own bills.",
  openTelegram: "Open in Telegram",
  tagline: "Non Bank · split bills with friends",
  privacy: "Privacy",
  gone: "This link doesn’t work any more",
  goneNote: "It may be too old, or the split was deleted. Ask whoever sent it for a new one.",
  busy: "Too many requests",
  busyNote: "Try again in a minute.",
  broken: "Something went wrong",
  brokenNote: "Try again in a minute.",

  /** Everything shared with one person. */
  debts: {
    title: (from: string) => `You and ${from}`,
    hello: (name: string, from: string) => `Hi ${name}! This is everything you and ${from} have split.`,
    description: (from: string) => `${from} keeps track of what you share in Non Bank. Open it to see how things stand.`,
    /** The way back from one split, and the way from a debt of it to where everything is paid. */
    all: (from: string) => `Everything you and ${from} share`,
    payAll: "Pay it with everything else",
    owe: (from: string) => `You owe ${from}`,
    owed: (from: string) => `${from} owes you`,
    even: (from: string) => `You and ${from} are even`,
    iPaid: (from: string) => `I paid ${from}`,
    where: (from: string) => `Where to pay ${from}`,
    cancelled: (from: string, sum: string) => `${from} says your payment of ${sum} hasn’t arrived`,
    shared: "What you shared",
    nothing: "Nothing yet. What you split will be here.",
    payback: "Paid back",
    split: "Split",
    rowOwe: "you owe",
    rowOwed: "you’re owed",
    rowEven: "even",
    /** In place of it for a receipt that waits for its people to tick what they had: nobody owes anybody yet, and nobody is even. */
    rowWaits: "waiting for ticks",
    youPaid: "you paid",
    theyPaid: (from: string) => `${from} paid`,
    earlier: (n: number) => `And ${n} earlier ${n === 1 ? "one" : "ones"}.`,
    /** The name of a group, as it stands in a sentence. */
    quoted: (name: string) => `“${name}”`,
    /** Under the sums, where the plan of a group has changed one: what is owed here is not only what the two shared. `groups`: their names, each in quotes; `several`: when there is more than one. */
    simplified: (groups: string, several: boolean) => `This counts in the ${several ? "groups" : "group"} ${groups}, where debts are simplified: everyone pays the same in total, in fewer transfers. So a sum here can differ from the splits below.`,
    telegramNote: "Open this in Non Bank to keep it with your other splits and to split your own bills.",
    joined: (name: string) => `${name} is on Telegram now`,
    joinedNote: (from: string) => `Everything shared with ${from} is in Non Bank there.`,
  },

  /** What the automation of a phone is answered. It is read where that is set up, under the action that sends a payment here, by whoever has just run it by hand. */
  phone: {
    paid: "Non Bank has this payment.",
    trial: "It works. Now pay for something in a shop, with the iPhone held to the terminal: it adds itself to Non Bank.",
    bare: "Non Bank got a message with no shop and no sum in it. The method has to be POST and the request body JSON, with two text fields: shop and sum. If that’s how it is, try a real payment in a shop.",
    unknown: "This address doesn’t work any more. Copy the new one in Non Bank: Settings → Apple Pay.",
    /** The shortcut that is given along ready-made, before it has been run by hand, or after Apple Pay was turned off in the app. */
    unjoined: "This iPhone isn’t connected to Non Bank. Press ▶ in the shortcut once.",
    often: "Too many payments at once. Try again in a few minutes.",
    broken: "Something went wrong. Try again in a minute.",
  },
};

export type WebWords = typeof en;

/** Every language the pages speak, by its code. */
export const WEB_WORDS: Record<string, WebWords> = { en, de, es, fr, ru };

/**
 * The words for whoever asks, by what their browser says it reads
 * (Accept-Language: "ru-RU,ru;q=0.9,en;q=0.8"): the first of them the pages
 * speak, most wanted first. English for anything else, and for nothing.
 */
export function webWords(header: string | null): WebWords {
  const wanted = (header ?? "").split(",").map((entry, at) => {
    const [tag = "", ...rest] = entry.trim().split(";");
    const weight = rest.map((each) => /^\s*q=([0-9.]+)\s*$/.exec(each)?.[1]).find((value) => value !== undefined);
    const q = weight === undefined ? 1 : Number(weight);
    return { code: tag.trim().toLowerCase().split("-")[0] ?? "", q: Number.isFinite(q) ? q : 0, at };
  }).filter(({ q }) => q > 0).sort((a, b) => b.q - a.q || a.at - b.at);
  for (const { code } of wanted) {
    if (Object.hasOwn(WEB_WORDS, code)) return WEB_WORDS[code]!;
  }
  return en;
}
