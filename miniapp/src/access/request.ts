// The links the user's expenses are read by, the text an AI is asked with,
// and the way into Claude.

import { a } from "./words.ts";

/** What each link is called by, and what stands at its end. The pages behind them: packages/server/src/access/pages.ts. */
export const ENDS = { today: "/spent/today", month: "/expenses/month", debts: "/debts", table: "/expenses/all.csv", data: "/expenses/month.json" } as const;
/** The one an AI service connects by. */
export const CONNECTOR = "/mcp";

/**
 * The words for an AI. Some of them keep a page they have read, and would
 * tell next week what was true today: the links are others every minute, by
 * an ending that nobody at the other side looks at.
 */
export function request(link: string, now = Date.now()): string {
  const at = (end: string) => `${link}${end}?v=${Math.floor(now / 60_000).toString(36)}`;
  return a.request({
    all: at(""), month: at(ENDS.month), last: at("/expenses/last-month"), year: at("/expenses/year"), debts: at(ENDS.debts), connector: `${link}${CONNECTOR}`,
  });
}

/**
 * Claude's own window for connecting something, with the name and the link
 * filled in (https://claude.com/docs/connectors/building/directory-vs-custom).
 * There is no percent sign in it, though colons and slashes are written with
 * some over there: an app it passes through on its way might write those out
 * once more, and nobody would make sense of them. Behind a question mark
 * they may stand as they are, and are read the same.
 */
export const claudeWindow = (link: string): string =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Non+Bank&connectorUrl=${link}${CONNECTOR}`;
