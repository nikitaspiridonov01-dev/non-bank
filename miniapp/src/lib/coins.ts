// Coins as a list to choose from: what each is called, and how it is drawn.
// A long list that few need, so it is fetched when the list of currencies is
// first opened, not with the app. Amounts of coins need none of it: how they
// are written is in the core, with the rest of money.

import { later, useLater } from "./later.ts";
import type { PixelArt } from "./pixelart.ts";

export interface CoinBook {
  /** What a coin is called: "Bitcoin". Its code, where it has no name. */
  name: (code: string) => string;
  /** A coin of squares in a colour of its own, with the letter it is told by. */
  art: (code: string) => PixelArt;
}

export const coinBook = later<CoinBook>(() => import("./coin-book.ts").then(({ BOOK }) => BOOK));

/** The book once it is here, null until then: without it the coins are listed by their codes. `wanted` false asks for nothing. */
export const useCoinBook = (wanted = true): CoinBook | null => useLater(coinBook, wanted);
