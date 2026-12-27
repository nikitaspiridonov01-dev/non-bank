// The file Spliit gives for a group ("Export" → JSON): the richest of the
// open ones, with who paid, for whom, and how it was shared.
//
//   { "id", "name", "currency": "€", "currencyCode": "EUR" | null,
//     "participants": [ { "id", "name" } ],
//     "expenses": [ { "id", "expenseDate": "2025-01-06T00:00:00.000Z", "title", "category": { "name" } | null,
//         "amount": 3000, "paidById", "paidFor": [ { "participantId", "shares": 100 } ],
//         "isReimbursement": false, "splitMode": "EVENLY" | "BY_SHARES" | "BY_PERCENTAGE" | "BY_AMOUNT", "notes" } ] }
//
// Amounts are whole numbers of the currency's smallest unit; a group that
// names its currency by a sign alone counts in hundredths. Its table (CSV)
// is not read: it has a person's share where their balance should be, so
// whoever paid without a share of their own is not in it at all.

import { minorDigits } from "../money.ts";
import { type Draft, type Foreign, MAX_PEOPLE, Unreadable, currencyOf, currencyOfSign, evened, isHandOver, keyed, noon, sharesOf } from "./foreign.ts";

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const objects = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export function looksLikeSpliit(value: unknown): value is Json {
  return isObject(value) && Array.isArray(value.participants) && Array.isArray(value.expenses)
    && objects(value.expenses).every((expense) => "paidById" in expense && Array.isArray(expense.paidFor));
}

/** Spliit's table: the currency stands before the cost in it, and columns about the original cost follow. */
export function looksLikeSpliitTable(rows: readonly (readonly string[])[]): boolean {
  const head = (rows[0] ?? []).map((name) => name.trim().toLowerCase());
  return head[3] === "currency" && head[4] === "cost" && head.includes("split mode");
}

export function readSpliitTable(): never {
  throw new Unreadable("spliit-csv");
}

export function readSpliit(group: Json): Foreign {
  const participants = objects(group.participants);
  const people = participants.map((person) => text(person.name) || "?");
  const place = new Map(participants.map((person, index) => [String(person.id), index]));
  const code = currencyOf(text(group.currencyCode));
  const currency = code ?? currencyOfSign(text(group.currency));
  // With a sign for a currency the amounts are hundredths, whatever it is: what they come to here depends on how many places it has.
  const scale = code !== null || currency === null ? 1 : 10 ** (minorDigits(currency) - 2);
  const foreign: Foreign = { service: "spliit", name: text(group.name), people, entries: [], skipped: 0, unsure: [] };
  if (people.length > MAX_PEOPLE) return foreign;
  const drafts: Draft[] = [];
  for (const expense of objects(group.expenses)) {
    const date = noon(text(expense.expenseDate));
    const signed = typeof expense.amount === "number" ? Math.round(expense.amount * scale) : 0;
    const amount = Math.abs(signed);
    const payer = place.get(String(expense.paidById));
    const paidFor = objects(expense.paidFor).flatMap((part) => {
      const who = place.get(String(part.participantId));
      return who === undefined ? [] : [{ who, shares: typeof part.shares === "number" ? Math.abs(part.shares) : 0 }];
    });
    if (date === null || amount === 0 || payer === undefined || paidFor.length === 0) {
      foreign.skipped += 1;
      continue;
    }
    // Shared evenly, the numbers say nothing; otherwise they are parts, hundredths of a percent or the amounts themselves.
    const evenly = expense.splitMode === "EVENLY" || expense.splitMode === undefined || paidFor.every(({ shares }) => shares === 0);
    const owed = people.map(() => 0);
    for (const { who, shares } of paidFor) owed[who] = owed[who]! + (evenly ? 1 : shares);
    const by = people.map((_, who) => (who === payer ? 1 : 0));
    // An amount below zero is money that came in: whoever took it owes it to those it was for.
    const even = signed < 0 ? evened(amount, owed, by) : evened(amount, by, owed);
    if (!even) {
      foreign.skipped += 1;
      continue;
    }
    const shares = sharesOf(even.paid, even.owed);
    const payback = expense.isReimbursement === true && isHandOver(shares);
    const title = text(expense.title);
    const category = isObject(expense.category) ? text(expense.category.name) : "";
    const id = text(expense.id);
    drafts.push({
      payback, date, title: payback ? "" : title, category: payback ? "" : category, emoji: "", currency, total: amount, shares, note: text(expense.notes),
      // Its own id where the file has one: then a change made there later is still the same expense.
      said: id ? [text(group.id), id] : [
        text(expense.expenseDate).slice(0, 10), title, String(expense.amount), people[payer]!,
        ...paidFor.map(({ who, shares: part }) => `${people[who]}=${evenly ? 1 : part}`).sort(),
      ],
    });
  }
  foreign.entries = keyed("spliit", drafts);
  return foreign;
}
