// The table Splitwise writes for a group or for two friends ("Export as
// spreadsheet"), and the only file several other apps take in: Tricount,
// Splitser, Settle Up and Cospend all read it. So it is read here, and
// written for whoever goes on to one of those.
//
//   Date,Description,Category,Cost,Currency,Sam,Alex
//
//   2026-07-06,Soap,Household supplies,6.00,EUR,-3.00,3.00
//   2026-08-30,Sam paid Alex,Payment,490.74,EUR,490.74,-490.74
//
//   2026-11-28,Total balance, , ,EUR,0.00,0.00
//
// A person's cell is what the row did to their balance: what they paid
// less their share. Who paid is not in the file, and need not be: what is
// owed comes out the same. The words follow the language of the account,
// so the columns are known by their place, not by their names.

import { type Minor, allocate, minorDigits, toMinor } from "../money.ts";
import { type Draft, type Foreign, type ForeignEntry, MAX_PEOPLE, currencyOf, isHandOver, keyed, noon, sharesOf } from "./foreign.ts";
import { cell, isBlank, number } from "./table.ts";

/** The columns before the people: the day, what it was, its kind, what it cost and in what. */
const FIXED = 5;

/** What Splitwise calls a payment between two people, in the languages its export is known in. The description says it too, in any of them. */
const PAYMENT = new Set(["payment", "zahlung", "pago", "paiement", "pagamento", "betaling"]);

/** How a row of the table begins. */
const DAY = /^\d{4}-\d{1,2}-\d{1,2}$/;

/**
 * Whether a table is Splitwise's: a head with people in it, and under it
 * rows as wide that are a day, a cost, a currency and a number for each of
 * the people. A note may stand above the table or under it: a line of words.
 */
export function looksLikeSplitwise(rows: readonly (readonly string[])[]): boolean {
  const head = headOf(rows);
  if (head < 0) return false;
  const width = rows[head]!.length;
  const body = rows.slice(head + 1).filter((row) => row.length === width);
  return body.length > 0 && body.every((row) =>
    DAY.test(row[0]!.trim()) && /^[A-Za-z]{3,5}$/.test(row[4]!.trim())
    && (row[3]!.trim() === "" || number(row[3]!) !== null) && row.slice(FIXED).every((value) => number(value) !== null));
}

/** The row with the names of the columns: the first that is wide enough and isn't an expense itself. */
function headOf(rows: readonly (readonly string[])[]): number {
  return rows.findIndex((row) => row.length > FIXED && row.every((value) => value.trim() !== "") && !DAY.test(row[0]!.trim()));
}

export function readSplitwise(rows: readonly (readonly string[])[]): Foreign {
  const head = headOf(rows);
  const people = (rows[head] ?? []).slice(FIXED).map((name) => name.trim());
  const foreign: Foreign = { service: "splitwise", name: "", people, entries: [], skipped: 0, unsure: [] };
  if (people.length > MAX_PEOPLE) return foreign;
  const drafts: Draft[] = [];
  for (const row of rows.slice(head + 1)) {
    if (row.length !== people.length + FIXED || isBlank(row)) continue;
    // The balance under the table, one row for each currency: it has no cost.
    if (row[3]!.trim() === "") continue;
    const date = noon(row[0]!);
    const currency = currencyOf(row[4]!);
    const cost = number(row[3]!);
    if (date === null || currency === null || cost === null || cost <= 0) {
      foreign.skipped += 1;
      continue;
    }
    const nets = row.slice(FIXED).map((value) => toMinor(number(value) ?? 0, currency));
    // Someone paid for themselves alone: nobody owes anything for it.
    if (nets.every((net) => net === 0)) continue;
    const entry = fromNets(toMinor(cost, currency), nets);
    if (!entry) {
      foreign.skipped += 1;
      continue;
    }
    const title = row[1]!.trim();
    const category = row[2]!.trim();
    const [from] = entry.shares.filter((share) => share.paid > 0);
    const [to] = entry.shares.filter((share) => share.owed > 0);
    const payback = isHandOver(entry.shares) && (PAYMENT.has(category.toLowerCase()) || saysPaid(title, people[from!.who]!, people[to!.who]!));
    drafts.push({
      ...entry, payback, date, title: payback ? "" : title, category: payback ? "" : category, emoji: "", currency, note: "",
      said: [row[0]!.trim(), title, String(entry.total), currency, ...nets.flatMap((net, who) => (net === 0 ? [] : [`${people[who]}=${net}`])).sort()],
    });
  }
  foreign.entries = keyed("splitwise", drafts);
  return foreign;
}

/** "Sam paid Alex", whatever the word or two between the names are: how a payment is described in a language not listed above. */
function saysPaid(title: string, from: string, to: string): boolean {
  if (from === "" || to === "" || !title.startsWith(`${from} `) || !title.endsWith(` ${to}`) || title.length < from.length + to.length + 3) return false;
  const between = title.slice(from.length, title.length - to.length).trim();
  return between !== "" && between.split(/\s+/).length <= 2;
}

/**
 * Who paid what and whose share is what, from what the row did to each
 * balance. Whoever comes out behind owes that much and paid nothing.
 * Whoever comes out ahead paid it: one of them the whole cost, and what is
 * above their gain was their own share; several of them, each their gain
 * and an equal part of what they kept between them. Balances are exact
 * either way; only who of several paid how much is a guess the file leaves
 * no way to check. Null for a row that doesn't come to nothing.
 */
function fromNets(cost: Minor, given: readonly Minor[]): Pick<ForeignEntry, "total" | "shares"> | null {
  const nets = [...given];
  // A unit or two can be lost to rounding in the file: it goes to whoever has the most at stake.
  const off = nets.reduce((sum, net) => sum + net, 0);
  if (Math.abs(off) > nets.length) return null;
  if (off !== 0) {
    const most = nets.reduce((best, net, who) => (Math.abs(net) > Math.abs(nets[best]!) ? who : best), 0);
    nets[most] = nets[most]! - off;
  }
  const ahead = nets.map((net) => Math.max(net, 0));
  const gained = ahead.reduce((sum, net) => sum + net, 0);
  if (gained === 0) return null;
  // A cost below what was lent is not what was paid: the row is right about the balances, and they are what counts.
  const total = Math.max(cost, gained);
  const own = allocate(total - gained, ahead.map((net) => (net > 0 ? 1 : 0)));
  const paid = ahead.map((net, who) => (net > 0 ? net + own[who]! : 0));
  const owed = nets.map((net, who) => (net < 0 ? -net : own[who]!));
  return { total, shares: sharesOf(paid, owed) };
}

/** What a category of this app is called there. Anything else goes under its own name, which the apps that read the file take as it is. */
const THEIR_CATEGORY: Readonly<Record<string, string>> = {
  groceries: "Groceries", food: "Dining out", transport: "Transportation - Other", rent: "Rent", utilities: "Utilities - Other",
  subscription: "TV/Phone/Internet", entertainment: "Entertainment - Other", hotel: "Hotel", fashion: "Clothing",
  healthcare: "Medical expenses", electronics: "Electronics", maintenance: "Maintenance", education: "Education", family: "Life - Other",
  pet: "Pets", gift: "Gifts", general: "General",
};

/** One entry to write: as `ForeignEntry`, with the day as the file has it and the category by its id here. */
export interface Written {
  /** "2026-07-06". */
  day: string;
  payback: boolean;
  title: string;
  /** The id of a category of this app, and what it is called for one the user made. */
  category: string;
  categoryTitle: string;
  currency: string;
  total: Minor;
  shares: ForeignEntry["shares"];
}

/** An amount as the file has it: with a point, and two places at least. */
function amount(minor: Minor, currency: string): string {
  const digits = Math.max(minorDigits(currency), 2);
  const text = String(Math.abs(minor)).padStart(minorDigits(currency) + 1, "0");
  const at = text.length - minorDigits(currency);
  return `${minor < 0 ? "-" : ""}${text.slice(0, at)}.${text.slice(at).padEnd(digits, "0")}`;
}

/**
 * The table as Splitwise writes it in English, to the letter: the apps that
 * read it are strict about the empty lines, the row of balances and the
 * end of the file. No byte order mark, lines end with a line feed. `today`
 * is the day the balances are of.
 */
export function writeSplitwise(people: readonly string[], entries: readonly Written[], today: string): string {
  const names = columns(people);
  const lines = [["Date", "Description", "Category", "Cost", "Currency", ...names].map(cell).join(","), ""];
  const balance = new Map<string, Minor[]>();
  for (const entry of [...entries].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))) {
    const nets = names.map(() => 0);
    for (const share of entry.shares) nets[share.who] = share.paid - share.owed;
    const sums = balance.get(entry.currency) ?? names.map(() => 0);
    balance.set(entry.currency, sums.map((sum, who) => sum + nets[who]!));
    const [from] = entry.shares.filter((share) => share.paid > 0);
    const [to] = entry.shares.filter((share) => share.owed > 0);
    const title = entry.payback ? `${names[from!.who]} paid ${names[to!.who]}` : words(entry.title) || "Expense";
    const category = entry.payback ? "Payment" : THEIR_CATEGORY[entry.category] ?? (words(entry.categoryTitle) || "General");
    lines.push([entry.day, title, category, amount(entry.total, entry.currency), entry.currency, ...nets.map((net) => amount(net, entry.currency))].map(cell).join(","));
  }
  lines.push("");
  for (const [currency, sums] of [...balance].sort(([a], [b]) => (a < b ? -1 : 1))) {
    lines.push([today, "Total balance", " ", " ", currency, ...sums.map((sum) => amount(sum, currency))].join(","));
  }
  return `${lines.join("\n")}\n\n`;
}

/**
 * The names as the heads of columns: on one line, without what a reader
 * that doesn't know quotes would cut a name at, and no two alike, which
 * the apps that read the file ask for.
 */
export function columns(people: readonly string[]): string[] {
  const taken = new Set<string>();
  return people.map((name) => {
    const plain = name.replace(/[,;\r\n\t"]+/g, " ").replace(/\s+/g, " ").trim().replace(/^[=+\-@\s]+/, "") || "?";
    let unique = plain;
    for (let n = 2; taken.has(unique.toLowerCase()); n++) unique = `${plain} ${n}`;
    taken.add(unique.toLowerCase());
    return unique;
  });
}

/** A text on one line, and never one a spreadsheet would take for a formula. */
function words(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return /^[=+\-@]/.test(line) ? `'${line}` : line;
}
