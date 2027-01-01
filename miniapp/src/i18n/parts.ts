// The words of the parts that come after the app's start: each part has its
// English ones in a file of its own, so that they are not fetched with the
// first script, and every other language has them all in its one file.

import type { AccessWords } from "../access/words.ts";
import type { ClaimsWords } from "../claims/words.ts";
import type { ExchangeWords } from "../exchange/words.ts";
import type { PayWords } from "../pay/words.ts";
import type { PeopleWords } from "../people/words.ts";
import type { MoreWords } from "../screens/settings-words.ts";
import type { StickersWords } from "../stickers/words.ts";
import type { UnfinishedWords } from "../unfinished/words.ts";
import type { WalletWords } from "../wallets/words.ts";

export interface PartWords {
  wallets: WalletWords;
  more: MoreWords;
  people: PeopleWords;
  exchange: ExchangeWords;
  pay: PayWords;
  unfinished: UnfinishedWords;
  access: AccessWords;
  claims: ClaimsWords;
  stickers: StickersWords;
}

/**
 * The shape of some words without what exactly they say: a text is any
 * text, a function takes the same and gives a text of its own.
 */
export type Loose<T> =
  T extends string ? string
  : T extends (...given: infer Given) => infer Made ? (...given: Given) => Loose<Made>
  : T extends readonly [unknown, ...unknown[]] ? { readonly [K in keyof T]: Loose<T[K]> }
  : T extends readonly (infer Each)[] ? readonly Loose<Each>[]
  : T extends object ? { readonly [K in keyof T]: Loose<T[K]> }
  : T;
