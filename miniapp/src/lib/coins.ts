// Coins as a list to choose from: what each is called, and how it is drawn.
// A long list that few need, so it is fetched when the list of currencies is
// first opened, not with the app. Amounts of coins need none of it: how they
// are written is in the core, with the rest of money.

import { useEffect, useState } from "react";
import type { PixelArt } from "./pixelart.ts";

export interface CoinBook {
  /** What a coin is called: "Bitcoin". Its code, where it has no name. */
  name: (code: string) => string;
  /** A coin of squares in a colour of its own, with the letter it is told by. */
  art: (code: string) => PixelArt;
}

let book: CoinBook | null = null;
let loading: Promise<CoinBook> | null = null;

export const coinBook = {
  now: (): CoinBook | null => book,
  load: (): Promise<CoinBook> => (loading ??= import("./coin-book.ts").then(({ BOOK }) => (book = BOOK), (error: unknown) => {
    // No luck this time, with no connection perhaps: the next one who asks tries again.
    loading = null;
    throw error;
  })),
};

/** The book once it is here, null until then. `wanted` false asks for nothing. */
export function useCoinBook(wanted = true): CoinBook | null {
  const [got, setGot] = useState(book);
  useEffect(() => {
    if (!wanted || got) return;
    let here = true;
    // Without it the coins are listed by their codes: nothing to tell anyone about.
    coinBook.load().then((loaded) => { if (here) setGot(loaded); }, () => {});
    return () => { here = false; };
  }, [wanted, got]);
  return wanted ? got : null;
}
