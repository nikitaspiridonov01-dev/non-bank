// Words of the sheet with the user's own stickers (this folder). They are
// fetched with it, and in other languages with the rest of the language:
// see i18n/parts.ts.

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const en = {
  title: "Your cat, in stickers",
  /** Under the stickers: what they are, and that the cat on them is the user's own. `n`: how many there are. */
  note: (n: number) => `${n} stickers about money between friends, each with your own cat.`,
  /** The button: the bot makes the set at Telegram, which opens it with its own button that adds it. */
  add: "Add to Telegram",
  /** Said while the set is made for the first time, which takes a few seconds. */
  making: "Putting your set together…",
  /** Asked again while the bot is still at it. */
  busy: "Your set is still on its way. Try again in a few seconds.",
} as const;

export type StickersWords = Loose<typeof en>;

export let k: StickersWords = partWords("stickers") ?? en;
onLanguage(() => { k = partWords("stickers") ?? en; });
