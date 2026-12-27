// What leads to the wallets from the settings, in words. Apart from the
// other words about wallets (words.ts): the settings need only these two,
// and would fetch the rest with them.

import { onLanguage, partWords } from "../i18n/index.ts";
import type { Loose } from "../i18n/parts.ts";

const en = {
  title: "Crypto wallets",
  note: "Balances and transfers by address",
} as const;

export type DoorWords = Loose<typeof en>;

export let door: DoorWords = partWords("door") ?? en;
onLanguage(() => { door = partWords("door") ?? en; });
