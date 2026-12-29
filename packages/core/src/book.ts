import { isBought } from "./bought.ts";
import { CHUNK, type CloudLog } from "./log.ts";
import { type Category, DEFAULT_CATEGORIES, GENERAL } from "./categories.ts";
import type { Minor } from "./money.ts";
import { type RepeatRule, ahead, elapsed, isRepeatRule } from "./repeat.ts";
import { type LineKind, isLinePercent, withHonestPercents } from "./split.ts";

/** A line of the receipt an expense was read from. A discount is negative. */
export interface ExpenseLine {
  name: string;
  amount: Minor;
  kind: LineKind;
  quantity?: number;
  /** The percent a tip, a fee, a discount or a markup was given as, in hundredths; see `SplitLine`. */
  percent?: number;
}

/** One personal expense or income. Times are unix seconds, whole minutes. */
export interface Expense {
  id: string;
  income: boolean;
  /** Always positive. */
  amount: Minor;
  currency: string;
  /** In the future: planned, shown under "Upcoming" until its time comes. */
  date: number;
  category: string;
  title: string;
  note: string;
  /** The receipt it was read from. Only ever there when it comes to the amount exactly. */
  lines?: readonly ExpenseLine[];
  /** When it was bought, as that receipt says (bought.ts): not the date above, and only there with the lines. */
  bought?: string;
}

/** What comes back again and again has no receipt. */
export type ExpenseTemplate = Omit<Expense, "id" | "date" | "lines" | "bought">;

const KINDS: readonly LineKind[] = ["item", "fee", "tip", "discount", "markup"];
/** The longest name of a line, as in a split. */
const NAME = 160;

/**
 * A receipt as it may be kept with an expense: lines of the known shape that
 * come to the amount, or nothing. A list that says another sum would change
 * the expense the next time it is opened, so it is left out instead.
 */
export function receiptOf(lines: readonly unknown[], amount: Minor): ExpenseLine[] | undefined {
  const out: ExpenseLine[] = [];
  for (const value of lines) {
    if (typeof value !== "object" || value === null) return undefined;
    const { name, amount: cost, kind = "item", quantity, percent } = value as Record<string, unknown>;
    if (typeof name !== "string" || typeof cost !== "number" || !Number.isSafeInteger(cost)) return undefined;
    if (!KINDS.includes(kind as LineKind)) return undefined;
    out.push({
      name: name.slice(0, NAME), amount: cost, kind: kind as LineKind,
      ...(typeof quantity === "number" && Number.isFinite(quantity) && quantity > 0 && quantity !== 1 ? { quantity } : {}),
      ...(isLinePercent(percent, kind as LineKind) ? { percent } : {}),
    });
  }
  // A percent stays with a line only where the amount is what it comes to: amounts are what was paid.
  return out.length > 0 && out.reduce((sum, line) => sum + line.amount, 0) === amount ? withHonestPercents(out) : undefined;
}

/** An expense that adds itself again and again. */
export interface Repeat {
  id: string;
  rule: RepeatRule;
  template: ExpenseTemplate;
  /** Expenses are added for every moment of the rule after this one. */
  done: number;
}

export interface Settings {
  /** Currency for totals. */
  currency: string;
  /** Unix seconds of the last copy sent to the chat; before the first one, of the moment the wait for it began. */
  backupAt: number;
  /** Whether a copy of everything personal comes to the chat with the bot once in a while. */
  copies: boolean;
  /** Whether the bot writes when a planned or repeating expense is due. */
  remind: boolean;
  /** Whether a split still hints at saying where friends can pay the user: until they do, or put the hint away. */
  payTip: boolean;
  /** Whether saving, paying and the like can be heard. */
  sounds: boolean;
  /** Whether an expense read from a receipt is dated by it, and not by the moment it is added. */
  receiptDate: boolean;
  /** The language the app speaks, by its code, "ru"; empty while it follows Telegram's. */
  language: string;
  /** The secret in the address the user's expenses can be read at (access/); empty while they can't. Whoever has it has them all: it is in no copy and in no file. */
  access: string;
}

export const DEFAULT_SETTINGS: Settings = { currency: "USD", backupAt: 0, copies: true, remind: true, payTip: true, sounds: true, receiptDate: false, language: "", access: "" };

/** Everything personal, on top of the synced log. */
export class Book {
  readonly log: CloudLog;

  constructor(log: CloudLog) {
    this.log = log;
  }

  /** Newest first. */
  expenses(): Expense[] {
    const out: Expense[] = [];
    for (const [id, value] of this.log.list<unknown[]>("e:")) {
      const expense = decodeExpense(id.slice(2), value);
      if (!expense) continue;
      const lines = this.#receipt(expense, value[PIECES]);
      const bought = value[PIECES + 1];
      out.push(lines ? { ...expense, lines, ...(isBought(bought) ? { bought } : {}) } : expense);
    }
    return out.sort((a, b) => b.date - a.date || (a.id < b.id ? 1 : -1));
  }

  /**
   * The lines of an expense's receipt, when all of them are here. Another
   * device writes them right after the expense: until the last piece has
   * come, the expense is shown without its list.
   */
  #receipt({ id, amount }: Expense, pieces: unknown): ExpenseLine[] | undefined {
    if (typeof pieces !== "number" || !Number.isInteger(pieces) || pieces < 1) return undefined;
    const lines: unknown[] = [];
    for (let i = 0; i < pieces; i++) {
      const piece = this.log.get<unknown>(pieceKey(id, i));
      if (!Array.isArray(piece)) return undefined;
      for (const value of piece) lines.push(decodeLine(value));
    }
    return receiptOf(lines, amount);
  }

  save(...expenses: Expense[]): Promise<void> {
    const changes: [id: string, value: unknown][] = [];
    const left: string[] = [];
    for (const expense of expenses) {
      const pieces = pack((expense.lines && receiptOf(expense.lines, expense.amount)) ?? [], CHUNK - HEAD - expense.id.length);
      changes.push([`e:${expense.id}`, encodeExpense(expense, pieces.length)]);
      pieces.forEach((piece, i) => changes.push([pieceKey(expense.id, i), piece]));
      // What a longer receipt of the same expense had before.
      for (let i = pieces.length; this.log.get(pieceKey(expense.id, i)) !== undefined; i++) left.push(pieceKey(expense.id, i));
    }
    const sent = this.log.put(changes);
    return left.length > 0 ? Promise.all([sent, this.log.remove(left)]).then(() => undefined) : sent;
  }

  delete(...ids: string[]): Promise<void> {
    const gone = new Set(ids);
    // Every piece there is, also one that an expense no longer counts.
    const pieces = [...this.log.list("l:")].map(([key]) => key).filter((key) => gone.has(key.slice(2, key.lastIndexOf("/"))));
    return this.log.remove([...ids.map((id) => `e:${id}`), ...pieces]);
  }

  repeats(): Repeat[] {
    const out: Repeat[] = [];
    for (const [id, value] of this.log.list<unknown[]>("r:")) {
      const repeat = decodeRepeat(id.slice(2), value);
      if (repeat) out.push(repeat);
    }
    return out.sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  saveRepeat(...repeats: Repeat[]): Promise<void> {
    return this.log.put(repeats.map((repeat) => [`r:${repeat.id}`, encodeRepeat(repeat)] as const));
  }

  deleteRepeat(id: string): Promise<void> {
    return this.log.remove([`r:${id}`]);
  }

  /** The built-in categories with the user's changes over them, then the user's own. */
  categories(): Category[] {
    const own = new Map<string, Category | null>();
    for (const [key, value] of this.log.list<[string, string] | 0>("c:")) {
      const id = key.slice(2);
      own.set(id, value === 0 ? null : { id, emoji: value[0], title: value[1] });
    }
    const out: Category[] = [];
    for (const category of DEFAULT_CATEGORIES) {
      const changed = own.get(category.id);
      // "General" is where everything without a category goes: it is always there.
      if (changed !== null || category.id === GENERAL) out.push(changed ?? category);
      own.delete(category.id);
    }
    for (const category of own.values()) if (category) out.push(category);
    return out;
  }

  saveCategory({ id, emoji, title }: Category): Promise<void> {
    return this.log.put([[`c:${id}`, [emoji, title]]]);
  }

  /**
   * A built-in category has to be marked as hidden: removing the line would
   * bring it back. Expenses keep the id and count as "General" from then on.
   */
  deleteCategory(id: string): Promise<void> {
    if (id === GENERAL) return Promise.resolve();
    return this.log.put([[`c:${id}`, 0]]);
  }

  settings(): Settings {
    return { ...DEFAULT_SETTINGS, ...this.log.get<Partial<Settings>>("s:settings") };
  }

  saveSettings(changes: Partial<Settings>): Promise<void> {
    // Only what was ever chosen: a default may get better later.
    return this.log.put([["s:settings", { ...this.log.get<Partial<Settings>>("s:settings"), ...changes }]]);
  }

  /** Removes everything personal, from the cloud and from this device. */
  erase(): Promise<void> {
    return this.log.erase();
  }

  /** Adds what repeating expenses have produced since the last time. */
  async catchUp(now: number): Promise<Expense[]> {
    const { expenses: due, repeats } = dueExpenses(this.repeats(), now);
    // One that is here already was added by another device, or came back with
    // a repeat from a copy: it may have been edited since and is left as it is.
    const expenses = due.filter(({ id }) => this.log.get(`e:${id}`) === undefined);
    if (repeats.length > 0) await Promise.all([this.save(...expenses), this.saveRepeat(...repeats)]);
    return expenses;
  }
}

/**
 * Expenses that repeats have to add by `now`, and the repeats with their
 * `done` moved on. An expense's id comes from its repeat and its moment, so
 * two devices opened at the same time add the same expense, not two; and as
 * `done` moves on, a deleted one doesn't come back.
 */
export function dueExpenses(
  repeats: readonly Repeat[],
  now: number,
): { expenses: Expense[]; repeats: Repeat[] } {
  const expenses: Expense[] = [];
  const changed: Repeat[] = [];
  for (const repeat of repeats) {
    const moments = elapsed(repeat.rule, new Date(repeat.done * 1000), new Date(now * 1000));
    if (moments.length === 0) continue;
    for (const moment of moments) {
      const date = Math.floor(moment.getTime() / 1000);
      expenses.push({ ...repeat.template, id: `${repeat.id}.${(date / 60).toString(36)}`, date });
    }
    changed.push({ ...repeat, done: Math.floor(moments[moments.length - 1]!.getTime() / 1000) });
  }
  return { expenses, repeats: changed };
}

/** What the server needs to send a message on time: no amounts, only the text. */
export interface Reminder {
  id: string;
  emoji: string;
  text: string;
  /** Moments to write at, unix seconds, ascending. */
  at: number[];
}

/**
 * Messages the bot has to send: planned expenses and repeating ones. Local
 * times are turned into moments here, on the user's device, because the
 * server doesn't know the time zone. The list is renewed whenever the app
 * is opened; if it never is, the messages stop by themselves.
 */
export function reminders(
  expenses: readonly Expense[],
  repeats: readonly Repeat[],
  categories: readonly Category[],
  now: number,
): Reminder[] {
  const emoji = new Map(categories.map((category) => [category.id, category.emoji]));
  const text = ({ title, category }: ExpenseTemplate) =>
    title || categories.find(({ id }) => id === category)?.title || "";
  const out: Reminder[] = [];
  for (const expense of expenses) {
    if (expense.date <= now) continue;
    out.push({ id: expense.id, emoji: emoji.get(expense.category) ?? "🔔", text: text(expense), at: [expense.date] });
  }
  for (const { id, rule, template } of repeats) {
    out.push({
      id,
      emoji: emoji.get(template.category) ?? "🔔",
      text: text(template),
      at: ahead(rule, new Date(now * 1000)),
    });
  }
  return out;
}

/**
 * [minutes, amount, currency, category, title, note, pieces, bought]; income
 * is a negative amount. The last two are there for an expense with a
 * receipt: in how many pieces its lines are kept, each under a key of its
 * own, and when it was bought, where the receipt says so.
 */
function encodeExpense(expense: Expense, pieces: number): unknown[] {
  const [amount, currency, category, title, note = ""] = encodeTemplate(expense);
  const out = [Math.floor(expense.date / 60), amount, currency, category, title];
  if (pieces > 0) return [...out, note, pieces, ...(isBought(expense.bought) ? [expense.bought] : [])];
  return note ? [...out, note] : out;
}

/** Where the number of pieces is in a stored expense. */
const PIECES = 6;
/** What a piece takes in the log besides its lines and the id of its expense: the rest of the key, the revision, the brackets. */
const HEAD = 48;

/** A receipt of any length goes into the log in pieces: "l:<expense>/<n>". */
const pieceKey = (id: string, n: number) => `l:${id}/${n}`;

/** [name, amount], with a quantity that isn't one after them, and then what the line is when it isn't an item. */
function encodeLine({ name, amount, kind, quantity }: ExpenseLine): unknown[] {
  const text = name.slice(0, NAME);
  if (kind !== "item") return [text, amount, quantity ?? 1, kind];
  return quantity === undefined || quantity === 1 ? [text, amount] : [text, amount, quantity];
}

function decodeLine(value: unknown): Record<string, unknown> | null {
  if (!Array.isArray(value)) return null;
  const [name, amount, quantity, kind] = value as unknown[];
  return { name, amount, quantity, ...(kind === undefined ? {} : { kind }) };
}

/** Pieces of at most `room` characters each, so that every one fits into one value of the cloud storage. */
function pack(lines: readonly ExpenseLine[], room: number): unknown[][] {
  const pieces: unknown[][] = [];
  let piece: unknown[] = [];
  let size = 2;
  for (const line of lines) {
    const encoded = encodeLine(line);
    const length = JSON.stringify(encoded).length + 1;
    if (piece.length > 0 && size + length > room) {
      pieces.push(piece);
      piece = [];
      size = 2;
    }
    piece.push(encoded);
    size += length;
  }
  if (piece.length > 0) pieces.push(piece);
  return pieces;
}

function decodeExpense(id: string, value: unknown): Expense | null {
  if (!Array.isArray(value) || typeof value[0] !== "number") return null;
  const template = decodeTemplate(value.slice(1));
  return template && { id, date: value[0] * 60, ...template };
}

function encodeTemplate({ income, amount, currency, category, title, note }: ExpenseTemplate): unknown[] {
  const out: unknown[] = [income ? -amount : amount, currency, category, title];
  if (note) out.push(note);
  return out;
}

function decodeTemplate(value: unknown[]): ExpenseTemplate | null {
  const [amount, currency, category, title, note = ""] = value;
  if (typeof amount !== "number" || typeof currency !== "string" || typeof category !== "string") return null;
  return {
    income: amount < 0,
    amount: Math.abs(amount),
    currency,
    category,
    title: typeof title === "string" ? title : "",
    note: typeof note === "string" ? note : "",
  };
}

function encodeRepeat({ rule, done, template }: Repeat): unknown[] {
  return [rule, Math.floor(done / 60), ...encodeTemplate(template)];
}

function decodeRepeat(id: string, value: unknown): Repeat | null {
  if (!Array.isArray(value) || !isRepeatRule(value[0]) || typeof value[1] !== "number") return null;
  const template = decodeTemplate(value.slice(2));
  return template && { id, rule: value[0], done: value[1] * 60, template };
}
