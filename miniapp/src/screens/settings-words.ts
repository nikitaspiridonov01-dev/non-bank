// What the settings say of what the app has learned since: the wallets,
// payments with Apple Pay, the date of a receipt, an address an AI can read
// the expenses at, an invitation to the app, and the stickers. The rest of their words comes with the first script of the app
// (i18n/en.ts), where there is no room to spare: these come with the settings
// themselves.

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const en = {
  wallets: "Crypto wallets",
  walletsNote: "Balances and transfers by address",
  /** Leads to where payments with the phone are set up to come in by themselves (pay/). */
  pay: "Apple Pay",
  payNote: "Purchases in shops add themselves",
  /** A switch: an expense read from a receipt is dated by it, not by the day it is added. */
  receiptDate: "Use the receipt’s date",
  receiptDateNote: "If a date is found on the receipt, it becomes the date of the expense",
  /** Leads to the address the user's expenses are read at (access/), which is called the same there and on its pages. */
  access: "AI and API",
  accessNote: "Ask ChatGPT about your expenses",
  /** Sends an invitation to the app itself, to a chat the user picks. */
  share: "Share Non Bank",
  shareNote: "An invitation for your friends",
  /** Opens the stickers with the user's own cat (stickers/), which the bot makes a set of at Telegram. */
  stickers: "Stickers with your cat",
  stickersNote: "For any chat in Telegram",
} as const;

export type MoreWords = Loose<typeof en>;

export let more: MoreWords = partWords("more") ?? en;
onLanguage(() => { more = partWords("more") ?? en; });
