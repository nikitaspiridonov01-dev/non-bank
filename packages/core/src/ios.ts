// Reads the backup of the iPhone app (Settings → Export → JSON): personal
// transactions, splits, friends and receipt lines.

import { type ExpenseLine, receiptOf } from "./book.ts";
import { type Category, DEFAULT_CATEGORIES, GENERAL, categoryByTitle, ownCategoryId } from "./categories.ts";
import { type Minor, allocate, toMinor } from "./money.ts";
import type { RepeatRule } from "./repeat.ts";
import type { LineKind, Member, SplitLine, SplitMode } from "./split.ts";

/** Stands for the owner of the file among a split's members. */
export const ME = "me";
/** The same person in the receipt lines of the file. */
const IOS_SELF = "__me__";

export interface ImportedPerson {
  id: string;
  name: string;
}

export interface ImportedExpense {
  /** The app's own stable id: importing the same file twice changes nothing. */
  id: string;
  income: boolean;
  amount: Minor;
  currency: string;
  date: number;
  category: string;
  title: string;
  note: string;
  /** The receipt it was read from, when its lines come to the amount. */
  lines?: ExpenseLine[];
}

export interface ImportedRepeat {
  id: string;
  rule: RepeatRule;
  start: number;
  template: Omit<ImportedExpense, "id" | "date" | "lines">;
}

export interface ImportedSplit {
  /** Shared by everyone who has this split, so two people's files give one split. */
  id: string;
  title: string;
  emoji: string;
  category: string;
  currency: string;
  total: Minor;
  date: number;
  mode: SplitMode;
  note: string;
  members: Member[];
  lines: SplitLine[];
}

export interface IosImport {
  expenses: ImportedExpense[];
  splits: ImportedSplit[];
  repeats: ImportedRepeat[];
  /** Friends who take part in at least one split. */
  people: ImportedPerson[];
  /** Categories that aren't among the built-in ones. */
  categories: Category[];
  /** Titles of splits whose amounts didn't add up and were evened out. */
  adjusted: string[];
  /** Records that could not be read. */
  skipped: number;
}

export class NotAnIosBackup extends Error {
  constructor() {
    super("This file is not a Non Bank backup");
    this.name = "NotAnIosBackup";
  }
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const objects = (value: unknown) => (Array.isArray(value) ? value.filter(isObject) : []);

export interface ImportOptions {
  /** What a receipt line is by its name and amount; the file only stores exceptions. */
  kindOf: (name: string, amount: number) => LineKind;
}

export function importIos(data: unknown, { kindOf }: ImportOptions): IosImport {
  if (!isObject(data) || !Array.isArray(data.transactions)) throw new NotAnIosBackup();
  if (number(data.schemaVersion) !== 1) throw new NotAnIosBackup();

  const names = new Map(objects(data.friends).map((friend) => [text(friend.id), text(friend.name)]));
  const linesBySplit = new Map<string, Json[]>();
  for (const line of objects(data.receiptItems)) {
    const id = text(line.transactionSyncID);
    linesBySplit.set(id, [...(linesBySplit.get(id) ?? []), line]);
  }

  const result: IosImport = {
    expenses: [], splits: [], repeats: [], people: [], categories: [], adjusted: [], skipped: 0,
  };
  const categories = new Map<string, Category>();
  const people = new Set<string>();

  for (const tx of data.transactions) {
    const base = isObject(tx) ? readBase(tx) : null;
    if (!base) {
      result.skipped += 1;
      continue;
    }
    const source = tx as Json;
    const category = resolveCategory(base.category, base.emoji, categories);
    const rule = source.parentReminderID == null ? readRule(source.repeatInterval) : null;

    if (isObject(source.splitInfo)) {
      // A repeating split has already produced its past occurrences as
      // ordinary splits; the template itself never counted as a debt.
      if (rule) {
        result.skipped += 1;
        continue;
      }
      const split = readSplit(source.splitInfo, base, linesBySplit.get(base.id) ?? [], kindOf);
      if (!split) {
        result.skipped += 1;
        continue;
      }
      const { adjusted, ...rest } = split;
      if (adjusted) result.adjusted.push(base.title);
      for (const member of rest.members) if (member.id !== ME) people.add(member.id);
      result.splits.push({ ...rest, category });
      continue;
    }

    const expense: ImportedExpense = {
      id: base.id,
      income: source.type === "Income",
      amount: toMinor(Math.abs(number(source.amount)), base.currency),
      currency: base.currency,
      date: base.date,
      category,
      title: base.title,
      note: base.note,
    };
    if (expense.amount === 0) {
      result.skipped += 1;
    } else if (rule) {
      const { id, date, ...template } = expense;
      result.repeats.push({ id, rule, start: date, template });
    } else {
      // What was bought, for an expense read from a receipt.
      const lines = receiptOf(readLines(linesBySplit.get(base.id) ?? [], base, kindOf), expense.amount);
      result.expenses.push(lines ? { ...expense, lines } : expense);
    }
  }

  result.people = [...people].map((id) => ({ id, name: names.get(id) || "Friend" }));
  result.categories = [...categories.values()];
  return result;
}

interface Base {
  id: string;
  title: string;
  emoji: string;
  category: string;
  currency: string;
  date: number;
  note: string;
}

function readBase(tx: Json): Base | null {
  const id = text(tx.syncID);
  const currency = text(tx.currency).toUpperCase();
  const date = Math.floor(Date.parse(text(tx.date)) / 1000);
  if (!id || !/^[A-Z]{3}$/.test(currency) || !Number.isFinite(date)) return null;
  return {
    id,
    title: text(tx.title),
    emoji: text(tx.emoji),
    category: text(tx.category),
    currency,
    date,
    note: text(tx.description),
  };
}

function resolveCategory(title: string, emoji: string, added: Map<string, Category>): string {
  if (!title) return GENERAL;
  const known = categoryByTitle(title, DEFAULT_CATEGORIES);
  if (known) return known.id;
  const key = title.toLowerCase();
  let category = added.get(key);
  if (!category) {
    // The id comes from the title, so a second import finds the same category.
    category = { id: ownCategoryId(title), emoji: emoji || "🏷️", title };
    added.set(key, category);
  }
  return category.id;
}

const MODES: Readonly<Record<string, SplitMode>> = { "50/50": "equal", byItems: "items" };

function readSplit(
  info: Json,
  base: Base,
  rawLines: readonly Json[],
  kindOf: ImportOptions["kindOf"],
): (Omit<ImportedSplit, "category"> & { adjusted: boolean }) | null {
  const minor = (value: unknown) => toMinor(Math.max(number(value), 0), base.currency);
  const members = new Map<string, Member>();
  const add = (id: string, paid: Minor, owed: Minor) => {
    if (!id) return;
    const known = members.get(id);
    members.set(id, { id, paid: (known?.paid ?? 0) + paid, owed: (known?.owed ?? 0) + owed });
  };
  const mine = { paid: minor(info.paidByMe), owed: minor(info.myShare) };
  // A split between friends that the user only wrote down has no "me" in it.
  if (mine.paid > 0 || mine.owed > 0) add(ME, mine.paid, mine.owed);
  for (const friend of objects(info.friends)) {
    add(text(friend.friendID), minor(friend.paidAmount), minor(friend.share));
  }

  const list = [...members.values()];
  const total = list.reduce((acc, m) => acc + m.paid, 0) || minor(info.totalAmount);
  if (total === 0 || list.length === 0) return null;
  const { members: even, adjusted } = evenOut(list, total);

  const lines = readLines(rawLines, base, kindOf);
  return {
    id: base.id,
    title: base.title,
    emoji: base.emoji,
    currency: base.currency,
    total,
    date: base.date,
    mode: MODES[text(info.splitMode)] ?? "amounts",
    note: base.note,
    members: even,
    lines,
    adjusted,
  };
}

/**
 * Makes both columns add up to the total. Rounding can leave a unit or two;
 * old records may be off by more. A missing part of the shares goes to
 * whoever paid, which is how the old app counted it: nobody else was asked
 * for that money. Shares above the total are scaled down.
 */
function evenOut(members: readonly Member[], total: Minor): { members: Member[]; adjusted: boolean } {
  const paid = members.reduce((acc, m) => acc + m.paid, 0);
  const owed = members.reduce((acc, m) => acc + m.owed, 0);
  let next = members.map((m) => ({ ...m }));
  if (paid !== total) {
    const parts = allocate(total, members.map((m) => (paid > 0 ? m.paid : 1)));
    next = next.map((m, i) => ({ ...m, paid: parts[i]! }));
  }
  if (owed < total) {
    const parts = allocate(total - owed, next.map((m) => m.paid));
    next = next.map((m, i) => ({ ...m, owed: m.owed + parts[i]! }));
  } else if (owed > total) {
    const parts = allocate(total, members.map((m) => m.owed));
    next = next.map((m, i) => ({ ...m, owed: parts[i]! }));
  }
  // One unit per person is rounding; more than that the user should look at.
  const adjusted = Math.abs(owed - total) > members.length || Math.abs(paid - total) > members.length;
  return { members: next, adjusted };
}

/** The lines of one transaction's receipt, in the order of the receipt. */
function readLines(lines: readonly Json[], base: Base, kindOf: ImportOptions["kindOf"]): SplitLine[] {
  return [...lines].sort((a, b) => number(a.position) - number(b.position)).map((line, i) => readLine(line, i, base, kindOf));
}

function readLine(line: Json, index: number, base: Base, kindOf: ImportOptions["kindOf"]): SplitLine {
  const quantity = number(line.quantity) || 1;
  const amount = number(line.total) || quantity * number(line.price);
  const name = text(line.name);
  const forced = text(line.forcedKind) as LineKind;
  const kind = ["item", "fee", "tip", "discount"].includes(forced) ? forced : kindOf(name, amount);
  const assignees = (Array.isArray(line.assignedParticipantIDs) ? line.assignedParticipantIDs : [])
    .filter((id): id is string => typeof id === "string" && id !== "")
    .map((id) => (id === IOS_SELF ? ME : id));
  return {
    id: text(line.syncID) || `${base.id}-${index}`,
    name,
    amount: toMinor(amount, base.currency),
    kind,
    assignees: kind === "item" ? assignees : [],
    ...(quantity !== 1 ? { quantity } : {}),
  };
}

/** `{"weekly": {"hour": 9, "minute": 0, "daysOfWeek": [2]}}`; there 1 is Sunday. */
function readRule(value: unknown): RepeatRule | null {
  if (!isObject(value)) return null;
  const [kind, body] = Object.entries(value)[0] ?? [];
  if (!isObject(body)) return null;
  const pad = (n: unknown) => String(Math.min(Math.max(Math.trunc(number(n)), 0), 59)).padStart(2, "0");
  const time = `${pad(body.hour)}:${pad(body.minute)}`;
  const days = (list: unknown, max: number) =>
    (Array.isArray(list) ? list : []).filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= max);
  switch (kind) {
    case "daily":
      return { every: "day", time };
    case "weekly": {
      const week = days(body.daysOfWeek, 7).map((d) => (d === 1 ? 7 : d - 1)).sort((a, b) => a - b);
      return week.length > 0 ? { every: "week", days: week, time } : null;
    }
    case "monthly": {
      const month = days(body.daysOfMonth, 31).sort((a, b) => a - b);
      return month.length > 0 ? { every: "month", days: month, time } : null;
    }
    case "yearly": {
      const [month] = days([body.month], 12);
      const [day] = days([body.dayOfMonth], 31);
      return month && day ? { every: "year", month, day, time } : null;
    }
    default:
      return null;
  }
}
