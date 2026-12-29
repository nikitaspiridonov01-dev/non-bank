// The addresses of what is read of the user's expenses, and the text an AI
// is asked with.

import { a } from "./words.ts";

/** What each address is called by, and what stands at its end. The pages behind them: packages/server/src/access/pages.ts. */
export const ENDS = {
  today: "/spent/today", month: "/expenses/month", debts: "/debts", table: "/expenses/all.csv", data: "/expenses/month.json", connector: "/mcp",
} as const;

/**
 * The words for an AI. Some of them keep a page they have read, and would
 * tell next week what was true today: the addresses are others every
 * minute, by an ending that nobody at the other side looks at.
 */
export function request(address: string, now = Date.now()): string {
  const at = (end: string) => `${address}${end}?v=${Math.floor(now / 60_000).toString(36)}`;
  return a.request({ all: at(""), month: at(ENDS.month), last: at("/expenses/last-month"), year: at("/expenses/year"), debts: at(ENDS.debts) });
}
