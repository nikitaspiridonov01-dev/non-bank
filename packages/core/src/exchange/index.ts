// Moving between apps for splitting expenses: the files of the others are
// read into splits of this one, and splits of this one are written as the
// files the others take in. Nothing here talks to anyone: a file comes
// from the user and goes to the user.

import { GENERAL } from "../categories.ts";
import { transfers } from "../debts.ts";
import { type Minor, minorDigits } from "../money.ts";
import { type Member, type SplitKind, type SplitMode, checkSplit, mergeMembers } from "../split.ts";
import { looksLikeBills, looksLikeBillsJson, readBills, readBillsJson } from "./bills.ts";
import type { Expense } from "../book.ts";
import { type Foreign, type ForeignEntry, type ForeignShare, type OwnEntry, type Service, inUnitsOf, tidy } from "./foreign.ts";
import { looksLikeOurs, readOurs } from "./ours.ts";
import { looksLikeSettleUp, readSettleUp } from "./settleup.ts";
import { looksLikeSpliit, looksLikeSpliitTable, readSpliit, readSpliitTable } from "./spliit.ts";
import { type Written, columns, looksLikeSplitwise, readSplitwise, writeSplitwise } from "./splitwise.ts";
import { cell, readTable } from "./table.ts";

export { type Foreign, type ForeignEntry, type ForeignShare, type Issue, type OwnEntry, type Problem, type Service, MAX_ENTRIES, MAX_PEOPLE, Unreadable, nameKey } from "./foreign.ts";
export { OUR_HEAD } from "./ours.ts";
export { type Written, writeSplitwise } from "./splitwise.ts";
export { readTable } from "./table.ts";

/** What each of the other apps is called. */
export const SERVICE_NAMES: Readonly<Record<Exclude<Service, "ours">, string>> = {
  splitwise: "Splitwise", settleup: "Settle Up", spliit: "Spliit", ihatemoney: "IHateMoney", cospend: "Cospend",
};

/**
 * Reads the file of another app, whichever of the known ones wrote it, or
 * the table of this app's own that an AI made, on its own or in the middle
 * of what else it said. Null for a file that is none of these. Throws
 * `Unreadable` for one that is known and can't be used.
 */
export function readForeign(text: string): Foreign | null {
  const body = text.replace(/^\uFEFF/, "").trim();
  if (body === "") return null;
  let foreign: Foreign | null = null;
  if (looksLikeOurs(body)) {
    foreign = readOurs(body);
  } else if (body.startsWith("{") || body.startsWith("[")) {
    let value: unknown;
    try {
      value = JSON.parse(body);
    } catch {
      return null;
    }
    foreign = looksLikeSpliit(value) ? readSpliit(value) : looksLikeBillsJson(value) ? readBillsJson(value) : null;
  } else {
    const rows = readTable(body);
    foreign = looksLikeSettleUp(rows) ? readSettleUp(rows)
      : looksLikeBills(rows) ? readBills(rows)
      : looksLikeSpliitTable(rows) ? readSpliitTable()
      : looksLikeSplitwise(rows) ? readSplitwise(rows)
      : null;
  }
  return foreign && tidy(foreign);
}

/**
 * What a category of theirs is here, by the names Splitwise and Spliit use
 * for theirs (both in English). Null for one that says nothing certain:
 * "General", or a name in another language.
 */
export function categoryFor(theirs: string): string | null {
  return OURS[theirs.trim().toLowerCase()] ?? null;
}

const OURS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries({
  entertainment: ["entertainment", "entertainment - other", "games", "movies", "music", "sports"],
  food: ["food and drink", "food and drink - other", "dining out", "liquor"],
  groceries: ["groceries"],
  electronics: ["electronics"],
  maintenance: ["maintenance"],
  rent: ["rent", "mortgage"],
  pet: ["pets"],
  family: ["childcare"],
  fashion: ["clothing"],
  education: ["education"],
  gift: ["gifts", "donation"],
  healthcare: ["medical expenses"],
  transport: ["transportation", "transportation - other", "bicycle", "bus/train", "car", "gas/fuel", "parking", "plane", "taxi"],
  hotel: ["hotel"],
  utilities: ["utilities", "utilities - other", "cleaning", "electricity", "heat/gas", "trash", "water", "tv/phone/internet"],
}).flatMap(([ours, names]) => names.map((name) => [name, ours])));

/** A split as the server takes it from a file (`import_file`). */
export interface PlannedSplit {
  /** The entry's key: the server keeps it under the user's own name, so the same file read twice adds nothing. */
  id: string;
  kind: SplitKind;
  mode: SplitMode;
  title: string;
  emoji: string;
  category: string;
  note: string;
  currency: string;
  total: Minor;
  date: number;
  members: Member[];
}

export interface PlanOptions {
  /** Who each of the file's people is here, in the file's order: the user, a friend they have, or one about to be added. */
  who: readonly string[];
  /** The user, as they are among `who`. */
  me: string;
  /** For a file that names no currency. */
  currency: string;
  /** The category of an expense here, and its picture. */
  kindOf: (entry: ForeignEntry) => { category: string; emoji: string };
  /** What to call money one friend handed another, by their names in the file: "Sam paid Alex". */
  handed: (from: string, to: string) => string;
  /** Unix seconds. */
  now: number;
}

/** A payback as the app itself writes one. */
const PAYBACK = { title: "", emoji: "💸", category: "payback" } as const;
const YEAR_2000 = 946_684_800;
/** The server takes a split dated up to five years from now; what a file dates further than four is not a history. */
const FOUR_YEARS = 4 * 365 * 86_400;

/**
 * The splits a file comes to, once it is said who its people are. `left`
 * counts entries that are no split here: between one person and themselves
 * (two names of the file given to one person), or dated where no split can be.
 */
export function planImport(foreign: Foreign, { who, me, currency, kindOf, handed, now }: PlanOptions): { splits: PlannedSplit[]; left: number } {
  const splits: PlannedSplit[] = [];
  const digits = minorDigits(currency);
  let left = 0;
  for (const entry of foreign.entries) {
    const sized = inUnitsOf(entry, digits);
    const members = mergeMembers((sized?.shares ?? []).map(({ who: index, paid, owed }) => ({ id: who[index] ?? "", paid, owed })), (id) => id);
    // Money handed over is said by one of the two: what two friends handed each other is written here as what it comes to,
    // something one of them paid and the other owes.
    const theirs = entry.payback && !members.some((member) => member.id === me);
    const kind: SplitKind = entry.payback && !theirs ? "payback" : "expense";
    // Two names of the file given to one person can leave an entry between that person and themselves: nobody owes anything for it.
    const idle = members.every((member) => member.paid === member.owed);
    if (!sized || idle || members.some((member) => member.id === "") || checkSplit(kind, sized.total, members) !== null || entry.date < YEAR_2000 || entry.date > now + FOUR_YEARS) {
      left += 1;
      continue;
    }
    const shares = members.map((member) => member.owed);
    const equal = kind === "expense" && Math.max(...shares) - Math.min(...shares) <= 1 && Math.min(...shares) > 0;
    splits.push({
      id: entry.key, kind, mode: equal ? "equal" : "amounts",
      ...(theirs ? { title: handed(nameOf(entry, foreign, "paid"), nameOf(entry, foreign, "owed")).slice(0, 60), category: GENERAL, emoji: PAYBACK.emoji }
        : entry.payback ? PAYBACK
        : { title: entry.title.replace(/\s+/g, " ").trim().slice(0, 60), ...kindOf(entry) }),
      note: entry.note.trim().slice(0, 1000), currency: entry.currency ?? currency, total: sized.total, date: entry.date, members,
    });
  }
  return { splits, left };
}

/**
 * What is the user's alone, as the app keeps it. An id comes from what the
 * row says: the same table brought again puts down the same expenses, not
 * more of them. `left` counts what is dated where nothing can be, or comes
 * to nothing in the currency the user says it is in.
 */
export function planOwn(
  own: readonly OwnEntry[], { currency, kindOf, now }: { currency: string; kindOf: (entry: OwnEntry) => { category: string }; now: number },
): { expenses: Expense[]; left: number } {
  const units = 10 ** (minorDigits(currency) - 2);
  const expenses = own.flatMap((entry): Expense[] => {
    const amount = entry.currency === null ? Math.round(entry.total * units) : entry.total;
    if (amount < 1 || entry.date < YEAR_2000 || entry.date > now + FOUR_YEARS) return [];
    return [{
      id: `f${entry.key.slice(0, 11)}`, income: entry.income, amount, currency: entry.currency ?? currency, date: entry.date,
      category: kindOf(entry).category, title: entry.title.replace(/\s+/g, " ").trim().slice(0, 60), note: entry.note.trim().slice(0, 1000),
    }];
  });
  return { expenses, left: own.length - expenses.length };
}

/** Who handed the money over ("paid"), or whom it was handed to ("owed"), by their name in the file. */
function nameOf(entry: ForeignEntry, foreign: Foreign, side: "paid" | "owed"): string {
  return foreign.people[entry.shares.find((share) => share[side] > 0)?.who ?? -1] ?? "";
}

/** A split of this app, as far as a file for another one needs it. */
export interface OwnSplit {
  kind: SplitKind;
  title: string;
  category: string;
  currency: string;
  total: Minor;
  /** Unix seconds. */
  date: number;
  members: readonly Member[];
}

/** The day of a moment on this device, as files write it. */
export function dayOf(unix: number): string {
  const at = new Date(unix * 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

export interface WriteOptions {
  /** Whose splits to write: those between these people alone (ids, the user among them). Null for everyone's. */
  only: ReadonlySet<string> | null;
  /** The user: theirs is the first column. */
  me: string;
  categoryTitle: (id: string) => string;
}

/**
 * Splits as entries to write, oldest first, and the people they are
 * between: a file has a column for each of them. `left` counts the splits
 * left out because someone outside `only` is in them.
 */
export function toWrite(splits: readonly OwnSplit[], { only, me, categoryTitle }: WriteOptions): { people: string[]; entries: Written[]; left: number } {
  const place = new Map<string, number>();
  const entries: Written[] = [];
  let left = 0;
  const inOrder = splits.map((split, index) => ({ split, index })).sort((a, b) => a.split.date - b.split.date || a.index - b.index);
  const kept = inOrder.flatMap(({ split }) => {
    const members = split.members.filter((member) => member.paid > 0 || member.owed > 0);
    if (only && !members.every((member) => only.has(member.id))) {
      left += 1;
      return [];
    }
    return [{ split, members }];
  });
  if (kept.some(({ members }) => members.some((member) => member.id === me))) place.set(me, 0);
  for (const { split, members } of kept) {
    for (const member of members) if (!place.has(member.id)) place.set(member.id, place.size);
    entries.push({
      day: dayOf(split.date), payback: split.kind === "payback", title: split.title, category: split.category, categoryTitle: categoryTitle(split.category),
      currency: split.currency, total: split.total, shares: members.map((member) => ({ who: place.get(member.id)!, paid: member.paid, owed: member.owed })),
    });
  }
  return { people: [...place.keys()], entries, left };
}

/** An amount with a point, as bills have it. */
function plain(minor: Minor, currency: string): string {
  const digits = minorDigits(currency);
  const text = String(minor).padStart(digits + 1, "0");
  return digits === 0 ? text : `${text.slice(0, text.length - digits)}.${text.slice(text.length - digits)}`;
}

/**
 * The same entries as the bills IHateMoney and Cospend take in. A bill
 * there has one payer and is shared evenly between those it was for, so a
 * split that isn't is written as several: one for each person's share of
 * what one person paid, or, where several paid, one for each debt it
 * leaves. What anyone owes anyone comes out the same.
 */
export function writeBills(people: readonly string[], entries: readonly Written[]): string {
  const names = columns(people);
  const lines = ["what,bill_type,amount,currency,date,payer_name,payer_weight,owers"];
  const bill = (entry: Written, what: string, amount: Minor, payer: number, owers: readonly number[]) => {
    lines.push([what, entry.payback ? "Reimbursement" : "Expense", plain(amount, entry.currency), entry.currency, entry.day, names[payer]!, "1.0", owers.map((who) => names[who]).join(", ")].map(cell).join(","));
  };
  for (const entry of [...entries].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))) {
    const what = entry.payback ? "Settlement" : entry.title.replace(/\s+/g, " ").trim() || entry.categoryTitle || "Expense";
    const payers = entry.shares.filter((share) => share.paid > 0);
    const sharers = entry.shares.filter((share) => share.owed > 0);
    const amounts = sharers.map((share) => share.owed);
    if (payers.length === 1 && Math.max(...amounts) - Math.min(...amounts) <= 1) {
      bill(entry, what, entry.total, payers[0]!.who, sharers.map((share) => share.who));
    } else if (payers.length === 1) {
      for (const share of sharers) bill(entry, what, share.owed, payers[0]!.who, [share.who]);
    } else {
      const debts = transfers(entry.shares.map((share: ForeignShare) => ({ id: String(share.who), paid: share.paid, owed: share.owed })));
      for (const { from, to, amount } of debts) bill(entry, what, amount, Number(to), [Number(from)]);
    }
  }
  return `${lines.join("\r\n")}\r\n`;
}

/** The table Splitwise writes, for the apps that read it. */
export function writeTable(people: readonly string[], entries: readonly Written[], now: number): string {
  return writeSplitwise(people, entries, dayOf(now));
}
