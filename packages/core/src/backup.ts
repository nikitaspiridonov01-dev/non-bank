// The user's own data as a file: a full copy that can be brought back into
// an empty Telegram cloud, and a table for a spreadsheet.

import { type Book, type Expense, type ExpenseTemplate, type Repeat, type Settings, receiptOf } from "./book.ts";
import { isBought } from "./bought.ts";
import { type Category, DEFAULT_CATEGORIES } from "./categories.ts";
import { isCurrency } from "./currency.ts";
import { GROUP_KEY, MAX_GROUP_NAME, MAX_NOTE, NOTE_KEY } from "./keys.ts";
import { type Minor, plainMajor } from "./money.ts";
import { isRepeatRule } from "./repeat.ts";
import type { Member, SplitKind, SplitMode } from "./split.ts";

/** What tells this file from the export of the iPhone app. */
export const BACKUP_APP = "non-bank-telegram";

/** A split as its owner saw it, with names instead of ids alone. */
export interface BackupSplit {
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
  members: (Member & { name: string })[];
  /** The name of the group it belongs to, where it does. */
  group?: string;
}

export interface Backup {
  app: typeof BACKUP_APP;
  version: 1;
  /** Unix seconds. */
  madeAt: number;
  /** Who the copy belongs to, as the splits name them. */
  me: { id: string; name: string };
  settings: Partial<Pick<Settings, "currency" | "remind" | "copies">>;
  /** Every category as the user has it. */
  categories: Category[];
  expenses: Expense[];
  repeats: Repeat[];
  /** To read. Splits live on the server and are not brought back from a file. */
  splits: BackupSplit[];
  /**
   * The addresses the user watches on public networks, and what they said
   * about them and about what happened there: lines of their log as they
   * are (chains/moves.ts). Not in a copy of someone who watches none.
   */
  wallets?: [id: string, value: unknown][];
  /**
   * What the user keeps about their friends for themselves, as lines of
   * their log too: a note about each (friends.ts). In older copies also the
   * groups they sorted friends into, which are on the server now; brought
   * back, those find their way there. Not in a copy of someone who keeps
   * nothing of the kind.
   */
  friends?: [id: string, value: unknown][];
}

/** The keys of those lines begin with one of these. */
export const WALLET_LINES: readonly string[] = ["w:", "a:", "x:"];
const WALLET_LINE = /^[wax]:[\w:-]{1,90}$/;

const PERSON = /^(u[1-9]\d{0,15}|p[0-9A-Za-z]{8,32})$/;
const GROUP = /^g:[0-9A-Za-z]{6,24}$/;

/** The file isn't a copy made by this app. */
export class NotABackup extends Error {
  constructor() {
    super("not a backup");
    this.name = "NotABackup";
  }
}

/** Everything personal, and the splits as they are known on this device. */
export function makeBackup(book: Book, me: Backup["me"], splits: readonly BackupSplit[], now: number): Backup {
  const { currency, remind, copies } = book.log.get<Partial<Settings>>("s:settings") ?? {};
  const wallets = WALLET_LINES.flatMap((start) => [...book.log.list<unknown>(start)]);
  const friends = [NOTE_KEY, GROUP_KEY].flatMap((start) => [...book.log.list<unknown>(start)]);
  return {
    app: BACKUP_APP, version: 1, madeAt: now, me,
    // Only what was chosen: a default may get better later.
    settings: {
      ...(currency === undefined ? {} : { currency }), ...(remind === undefined ? {} : { remind }), ...(copies === undefined ? {} : { copies }),
    },
    categories: book.categories(), expenses: book.expenses(), repeats: book.repeats(), splits: [...splits],
    ...(wallets.length > 0 ? { wallets } : {}),
    ...(friends.length > 0 ? { friends } : {}),
  };
}

/**
 * The copy as the text of a file: JSON with every expense, repeat, category
 * and split on a line of its own, so that it can be read, searched and
 * compared in any editor without being three times as long.
 */
export function writeBackup(backup: Backup): string {
  const { categories, expenses, repeats, splits, wallets, friends, ...head } = backup;
  const lists = Object.entries({ categories, expenses, repeats, splits, ...(wallets ? { wallets } : {}), ...(friends ? { friends } : {}) }).map(([name, items]) =>
    `"${name}":[${items.map((item) => `\n${JSON.stringify(item)}`).join(",")}${items.length > 0 ? "\n" : ""}]`);
  return `{${JSON.stringify(head).slice(1, -1)},\n${lists.join(",\n")}}\n`;
}

const ID = /^[\w.-]{1,80}$/;
const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const whole = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);

function template(value: Record<string, unknown>): ExpenseTemplate | null {
  const { amount, currency, category } = value;
  if (!whole(amount) || amount < 0 || !isCurrency(currency) || typeof category !== "string" || !ID.test(category)) return null;
  return { income: value.income === true, amount, currency, category, title: text(value.title, 60), note: text(value.note, 1000) };
}

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown) => (Array.isArray(value) ? value.filter(record) : []);

/**
 * Reads a copy. The file may have been edited by hand, or cut short: what
 * isn't a record of the expected shape is left out, the rest is kept.
 * Throws `NotABackup` for any other file.
 */
export function readBackup(value: unknown): Backup {
  if (!record(value) || value.app !== BACKUP_APP || value.version !== 1) throw new NotABackup();
  const me = record(value.me) ? value.me : {};
  const settings = record(value.settings) ? value.settings : {};
  const expenses = list(value.expenses).flatMap((item): Expense[] => {
    const parts = template(item);
    if (!parts || typeof item.id !== "string" || !ID.test(item.id) || !whole(item.date)) return [];
    // A receipt that no longer comes to the amount, after a change by hand, stays in the file.
    const lines = Array.isArray(item.lines) ? receiptOf(item.lines, parts.amount) : undefined;
    return [{ id: item.id, date: item.date, ...parts, ...(lines ? { lines, ...(isBought(item.bought) ? { bought: item.bought } : {}) } : {}) }];
  });
  const repeats = list(value.repeats).flatMap((item): Repeat[] => {
    const parts = record(item.template) ? template(item.template) : null;
    return parts && typeof item.id === "string" && ID.test(item.id) && whole(item.done) && isRepeatRule(item.rule)
      ? [{ id: item.id, rule: item.rule, done: item.done, template: parts }] : [];
  });
  const categories = list(value.categories).flatMap((item): Category[] =>
    (typeof item.id === "string" && ID.test(item.id) && typeof item.emoji === "string" && typeof item.title === "string" && item.title.trim()
      ? [{ id: item.id, emoji: item.emoji.slice(0, 16), title: item.title.trim().slice(0, 32) }] : []));
  const wallets = (Array.isArray(value.wallets) ? value.wallets : []).flatMap((line: unknown): [string, unknown][] => {
    const [id, kept] = Array.isArray(line) ? line as unknown[] : [];
    return typeof id === "string" && WALLET_LINE.test(id) && Array.isArray(kept) ? [[id, kept]] : [];
  });
  const friends = (Array.isArray(value.friends) ? value.friends : []).flatMap((line: unknown): [string, unknown][] => {
    const [id, kept] = Array.isArray(line) ? line as unknown[] : [];
    if (typeof id !== "string") return [];
    if (id.startsWith(NOTE_KEY)) return PERSON.test(id.slice(NOTE_KEY.length)) && typeof kept === "string" && kept.trim() ? [[id, kept.slice(0, MAX_NOTE)]] : [];
    if (!GROUP.test(id) || !record(kept) || typeof kept.name !== "string" || !kept.name.trim() || !Array.isArray(kept.people)) return [];
    const people = kept.people.filter((person: unknown): person is string => typeof person === "string" && PERSON.test(person)).slice(0, 500);
    return [[id, { name: kept.name.trim().slice(0, MAX_GROUP_NAME), people }]];
  });
  return {
    app: BACKUP_APP, version: 1, madeAt: whole(value.madeAt) ? value.madeAt : 0,
    me: { id: text(me.id, 40), name: text(me.name, 64) },
    settings: {
      ...(isCurrency(settings.currency) ? { currency: settings.currency } : {}),
      ...(typeof settings.remind === "boolean" ? { remind: settings.remind } : {}),
      ...(typeof settings.copies === "boolean" ? { copies: settings.copies } : {}),
    },
    categories, expenses, repeats,
    // Nothing is done with them here: they are in the file for its owner to read.
    splits: [],
    ...(wallets.length > 0 ? { wallets } : {}),
    ...(friends.length > 0 ? { friends } : {}),
  };
}

/**
 * Puts a copy back. What the file has replaces what is here under the same
 * id; what is only here stays. Nothing is hidden or deleted: a category the
 * file doesn't know may be in use by something newer than the file.
 */
export async function restoreBackup(book: Book, backup: Backup): Promise<void> {
  const builtIn = new Map(DEFAULT_CATEGORIES.map((category) => [category.id, category]));
  const changed = backup.categories.filter(({ id, emoji, title }) => {
    const known = builtIn.get(id);
    return !known || known.emoji !== emoji || known.title !== title;
  });
  // A repeating expense never goes back in time: what it has added since the
  // copy is here already, perhaps edited, and must not be added again.
  const here = new Map(book.repeats().map((repeat) => [repeat.id, repeat.done]));
  const repeats = backup.repeats.map((repeat) => ({ ...repeat, done: Math.max(repeat.done, here.get(repeat.id) ?? 0) }));
  await Promise.all([
    ...changed.map((category) => book.saveCategory(category)),
    book.save(...backup.expenses),
    book.saveRepeat(...repeats),
    ...(Object.keys(backup.settings).length > 0 ? [book.saveSettings(backup.settings)] : []),
    ...(backup.wallets?.length ? [book.log.put(backup.wallets)] : []),
    ...(backup.friends?.length ? [book.log.put(backup.friends)] : []),
  ]);
}

/** One line of the table: an expense, an income, or the user's share of a split. */
export interface TableRow {
  /** Unix seconds. */
  date: number;
  type: "expense" | "income" | "split";
  title: string;
  category: string;
  emoji: string;
  amount: Minor;
  currency: string;
  note: string;
}

const HEADER = ["date", "type", "title", "category", "emoji", "amount", "currency", "note"] as const;

/**
 * The table as CSV for Excel, Numbers and Google Sheets: quotes doubled, a
 * byte order mark so that Excel reads the letters right. Dates are local, as
 * the user saw them.
 *
 * `point` is what a fraction is written with where the user lives. A
 * spreadsheet over there wants to see it in a file as well: it takes 22.10
 * for a day in October. Where that is a comma, semicolons stand between the
 * cells, and a file with commas between them opens in Excel as one column.
 */
export function toCsv(rows: readonly TableRow[], point = "."): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const when = (unix: number) => {
    const d = new Date(unix * 1000);
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
  };
  return `\uFEFF${csv([HEADER, ...rows.map((row) => [
    when(row.date), row.type, cellText(row.title), cellText(row.category), row.emoji, plainMajor(row.amount, row.currency).replace(".", point), row.currency, cellText(row.note),
  ])], point === "," ? ";" : ",")}`;
}

/**
 * A spreadsheet takes a cell that starts with = + - or @ for a formula. The
 * title of a split is typed by somebody else, so such a cell gets a leading
 * apostrophe: the spreadsheet then shows it as the text it is.
 */
export function cellText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Rows of cells as the text of a file: commas or something else between them, quotes doubled, every line ended. */
export function csv(rows: readonly (readonly string[])[], between = ","): string {
  const cell = (value: string) => (value.includes(between) || /["\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
  return rows.map((row) => `${row.map(cell).join(between)}\r\n`).join("");
}
