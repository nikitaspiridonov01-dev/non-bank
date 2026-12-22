import type { CloudLog } from "./log.ts";
import { type Category, DEFAULT_CATEGORIES, GENERAL } from "./categories.ts";
import type { Minor } from "./money.ts";
import { type RepeatRule, elapsed, isRepeatRule, upcoming } from "./repeat.ts";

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
}

export type ExpenseTemplate = Omit<Expense, "id" | "date">;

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
}

export const DEFAULT_SETTINGS: Settings = { currency: "USD", backupAt: 0, copies: true, remind: true };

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
      if (expense) out.push(expense);
    }
    return out.sort((a, b) => b.date - a.date || (a.id < b.id ? 1 : -1));
  }

  save(...expenses: Expense[]): Promise<void> {
    return this.log.put(expenses.map((expense) => [`e:${expense.id}`, encodeExpense(expense)] as const));
  }

  delete(...ids: string[]): Promise<void> {
    return this.log.remove(ids.map((id) => `e:${id}`));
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

/** Moments sent ahead: enough for the gaps between two visits of the app. */
const AHEAD = { day: 45, week: 20, month: 18, year: 3 } as const;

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
      at: upcoming(rule, new Date(now * 1000), AHEAD[rule.every]).map((date) => Math.floor(date.getTime() / 1000)),
    });
  }
  return out;
}

/** [minutes, amount, currency, category, title, note]; income is a negative amount. */
function encodeExpense(expense: Expense): unknown[] {
  return [Math.floor(expense.date / 60), ...encodeTemplate(expense)];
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
