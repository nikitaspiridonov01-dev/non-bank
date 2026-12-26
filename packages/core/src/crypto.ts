// Coins as money: an expense can be in bitcoin or in tether as it can be in
// euros. Which ones, and with how many decimals each is written, comes from
// CC, where their rates come from too (see scripts/coins.mjs).

import { COIN_LIST } from "./coins.list.ts";

const DIGITS: ReadonlyMap<string, number> = new Map(COIN_LIST.split(" ").map((entry): [string, number] => {
  const [code = "", digits] = entry.split(":");
  return [code, digits === undefined ? 2 : Number(digits)];
}));

/** Every coin the app offers as money: the ones people pay each other with first, then the other stablecoins, then the rest. */
export const COINS: readonly string[] = [...DIGITS.keys()];

/** Whether this is the code of a coin, not of a country's money. */
export function isCoin(code: string): boolean {
  return DIGITS.has(code);
}

/** How many decimals an amount of a coin is kept with: 8 for bitcoin, 2 for tether. Undefined for what is no coin. */
export function coinDigits(code: string): number | undefined {
  return DIGITS.get(code);
}
