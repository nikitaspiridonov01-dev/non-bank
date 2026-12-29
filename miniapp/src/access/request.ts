// The links the user's expenses are read by, the text an AI is asked with,
// the formula for a spreadsheet, and the way into Claude.

import { pointOf } from "../lib/typed.ts";
import { t } from "../i18n/index.ts";
import { a } from "./words.ts";

/** What each link is called by, and what stands at its end. The pages behind them: packages/server/src/access/pages.ts. */
export const ENDS = { today: "/spent/today", month: "/expenses/month", debts: "/debts", table: "/expenses/all.csv", data: "/expenses/month.json" } as const;
/** What can stand in a link where it says which days: every name there is for some, and examples by numbers, of the month before this one. What each of them means: packages/server/src/access/period.ts. */
export function periods(now = Date.now()): string[] {
  const month = new Date(now - 31 * 86_400_000).toISOString().slice(0, 7);
  return ["today", "yesterday", "week", "last-week", "month", "last-month", "year", "last-year", "all", month.slice(0, 4), month, `${month}-28`, `${month}-01..${month}-15`];
}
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
 * What is pasted into a cell of Google Sheets, and fetches the table there.
 * Its last word says that the numbers are written the English way: a sheet
 * of a language that writes them with a comma would take 22.10 for a day in
 * October. In such a sheet it is a semicolon that stands between the words
 * of a formula, and most people's sheets are in the language of their apps.
 */
export function formula(link: string): string {
  const next = pointOf(t.locale) === "," ? ";" : ",";
  return `=IMPORTDATA("${link}${ENDS.table}"${next}","${next}"en_US")`;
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
