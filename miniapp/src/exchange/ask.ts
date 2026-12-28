// The words the user hands to an AI of theirs, for it to turn whatever they
// have into a table this app reads (core/exchange/ours.ts). They are in the
// user's language: the user sees them, and goes on talking to the AI in it.
// The names of the columns are the same in every language.

import type { Category, Minor } from "@nonbank/core";
import { type Issue, OUR_HEAD, dayOf } from "@nonbank/core/exchange";
import { categoryTitle } from "../lib/categories.ts";
import { money, plainAmount } from "../lib/format.ts";
import { x } from "./words.ts";

/** The request for the table. Nobody's name is in it: whom the user splits with is for them to say. */
export function request(categories: readonly Category[], currency: string, now: number): string {
  const titles = categories.map(categoryTitle);
  const called = (id: string) => categories.filter((category) => category.id === id).map(categoryTitle).join("");
  const given: Readonly<Record<string, string>> = {
    head: OUR_HEAD, currency, today: dayOf(now), categories: titles.join(titles.some((title) => title.includes(",")) ? "; " : ", "),
    food: called("food"), transport: called("transport"), salary: called("salary"),
  };
  return x.request.replace(/\{(\w+)\}/g, (_, what: string) => given[what] ?? "");
}

/**
 * What the AI said, out of a text the user has put in. It may have the
 * request before it, where a whole conversation was copied: there are
 * examples in the request, and they are not the user's expenses. Empty
 * where the request is all there is.
 */
export function answerIn(text: string): string {
  const last = x.request.trimEnd().split("\n").at(-1)!;
  const at = text.lastIndexOf(last);
  return at < 0 ? text : text.slice(at + last.length);
}

/** As much of a cell as is worth quoting. */
const LONGEST = 24;
const cut = (said: string) => (said.length > LONGEST ? `${said.slice(0, LONGEST - 1).trimEnd()}…` : said);

/** What is wrong with a row of the table, all of it in one line. */
export function why({ problems }: Pick<Issue, "problems">): string {
  return problems.map(({ what, said, comes = 0, total = 0, currency }) => {
    const sum = (amount: Minor) => (currency ? money(amount, currency) : plainAmount(amount, "EUR"));
    switch (what) {
      case "kind": case "day": case "amount": case "currency": return x.why[what](cut(said));
      case "paid": case "shares": return x.why[what](sum(comes), sum(total));
      default: return x.why[what];
    }
  }).join(", ");
}

/** The rows to mend, to hand to the AI that made them. */
export const mending = (issues: readonly Issue[]): string =>
  [x.mend, ...issues.map((issue) => `- ${x.row(issue.row)}${issue.title ? `, ${issue.title}` : ""}: ${why(issue)}`)].join("\n");
