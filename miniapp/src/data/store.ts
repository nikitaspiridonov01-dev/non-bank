import {
  Book, type ByCurrency, type Category, type CloudStore, CloudLog, type Expense, type Fetch, type ImportedExpense, type IosImport,
  type LocalStore, type Member, type Minor, type Rates, type Repeat, type Settings, type SplitLine,
  DEFAULT_SETTINGS, balances, fetchRates, mergeMembers, randomId, reminders,
} from "@nonbank/core";
import type { InvitePreview, Person, Split, SplitData, SplitDetails } from "@nonbank/server";
import { Emitter } from "../lib/emitter.ts";
import { type Api, ApiFailure, type FailureCode } from "./api.ts";

export type { InvitePreview, Person, Split, SplitData, SplitDetails };

export interface State {
  /** False until there is something to show: from this device or from the server. */
  ready: boolean;
  /** Splits are known: from the server or, at first, from this device. */
  synced: boolean;
  /** Why the last sync failed. */
  trouble: FailureCode | null;
  me: { id: string; name: string; canWrite: boolean };
  /** Everyone but the user. */
  people: readonly Person[];
  /** Newest first, with everyone under their current id. */
  splits: readonly Split[];
  /** What stands between the user and each person; positive is owed to the user. */
  debts: ReadonlyMap<string, ByCurrency>;
  rates: Rates | null;
  settings: Settings;
  categories: readonly Category[];
  /** Newest first. */
  expenses: readonly Expense[];
  repeats: readonly Repeat[];
  /** Part of the Telegram cloud in use, 0…1. */
  cloudUsed: number;
}

export interface Services {
  api: Api;
  user: { id: number; first_name: string };
  cloud: CloudStore;
  local: LocalStore;
  /** For CC. */
  fetch: Fetch;
  scan: Scan;
  /** A receipt to try the scanner on, in the demo. */
  sample?: Scanned;
  /** What happens to an invite instead of sending it, in the demo. */
  onShare?: (token: string) => void;
}

/** What was read from photos of a receipt. */
export interface Scanned {
  store: string | null;
  currency: string;
  category: Category | null;
  /** The printed total, to check the lines against. */
  total: Minor | null;
  lines: SplitLine[];
}

export interface ScanHints {
  /** For a receipt that doesn't say. */
  currency: string;
  categories: readonly Category[];
}

/** Reads up to three photos of one receipt. Rejects when nothing can be read. */
export type Scan = (photos: readonly File[], hints: ScanHints) => Promise<Scanned>;

const RATES_MAX_AGE = 6 * 3600;
const RATES_WAIT_MS = 1000;
const IMPORT_BATCH = 40;

const seconds = () => Math.floor(Date.now() / 1000);
export const newId = (length = 16) => randomId(length, (bytes) => crypto.getRandomValues(bytes));

/** Everything the screens show and everything they can do. */
export class Store {
  state: State;
  readonly #changed = new Emitter();
  readonly #services: Services;
  readonly #api: Api;
  /** Splits as the server sent them. */
  #splits = new Map<string, Split>();
  #people: Person[] = [];
  #cursor: string | undefined;
  #details = new Map<string, SplitDetails>();
  #book!: Book;
  #syncing: Promise<void> | null = null;
  #sentReminders = "";

  constructor(services: Services) {
    this.#services = services;
    this.#api = services.api;
    this.state = {
      ready: false, synced: false, trouble: null,
      me: { id: `u${services.user.id}`, name: services.user.first_name, canWrite: false },
      people: [], splits: [], debts: new Map(), rates: null,
      settings: DEFAULT_SETTINGS, categories: [], expenses: [], repeats: [], cloudUsed: 0,
    };
  }

  subscribe = this.#changed.on;

  #set(changes: Partial<State>): void {
    this.state = { ...this.state, ...changes };
    this.#changed.emit();
  }

  /** Shows what this device remembers at once, then brings in what is new. */
  async start(): Promise<void> {
    const { local, cloud } = this.#services;
    const [cached, rates, device] = await Promise.all([this.#cached<Cache>("splits"), this.#cached<Rates>("rates"), this.#device()]);
    this.#book = new Book(new CloudLog({ cloud, local: prefixed(local, `${this.state.me.id}.`), device }));
    await this.#book.log.loadLocal();
    if (rates) this.#set({ rates });
    if (cached) {
      this.#splits = new Map(cached.splits.map((split) => [split.id, split]));
      this.#people = cached.people;
      this.#cursor = cached.cursor;
      this.#showPersonal();
      this.#showSplits();
      this.#set({ ready: true, synced: true });
    }
    const fresh = this.refreshRates();
    await Promise.all([this.sync(), this.#refreshPersonal()]);
    // Totals don't jump if the rates are here first, but another service isn't worth a long wait.
    await Promise.race([fresh, new Promise((resolve) => setTimeout(resolve, RATES_WAIT_MS))]);
    this.#set({ ready: true });
    await fresh;
  }

  /** Everything that may have changed while the app was in the background. */
  async refresh(): Promise<void> {
    await Promise.all([this.sync(), this.#refreshPersonal(), this.refreshRates()]);
  }

  /** Brings in what others changed. Calls at the same time share one request. */
  sync(): Promise<void> {
    this.#syncing ??= this.#sync().finally(() => { this.#syncing = null; });
    return this.#syncing;
  }

  async #sync(): Promise<void> {
    try {
      let page;
      do {
        page = await this.#api("sync", this.#cursor ? { cursor: this.#cursor } : {});
        for (const split of page.splits) this.#splits.set(split.id, split);
        for (const id of page.gone) this.#splits.delete(id);
        this.#cursor = page.cursor;
      } while (page.more);
      this.#people = page.people;
      this.#set({ me: page.me, synced: true, trouble: null });
      this.#showSplits();
      await this.#cache("splits", { cursor: this.#cursor, people: this.#people, splits: [...this.#splits.values()] } satisfies Cache);
    } catch (error) {
      if (!(error instanceof ApiFailure)) throw error;
      this.#set({ trouble: error.code });
    }
  }

  #showSplits(): void {
    const me = this.state.me.id;
    const current = new Map<string, string>();
    for (const { id, aliases } of this.#people) for (const alias of aliases) current.set(alias, id);
    const splits = [...this.#splits.values()]
      .map((split) => ({ ...split, members: mergeMembers(split.members, (id) => current.get(id) ?? id) }))
      .sort((a, b) => b.date - a.date || b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
    this.#set({ splits, people: this.#people.filter(({ id }) => id !== me), debts: balances(splits, me), settings: this.#settings() });
  }

  // Splits

  /** A split with its receipt and history. */
  async details(id: string): Promise<SplitDetails> {
    const known = this.#details.get(id);
    if (known && known.version === this.#splits.get(id)?.version) return known;
    const details = await this.#api("split_get", { id });
    const current = this.#currentId();
    const shown = {
      ...details,
      members: mergeMembers(details.members, current),
      lines: details.lines.map((line) => ({ ...line, assignees: [...new Set(line.assignees.map(current))] })),
    };
    this.#details.set(id, shown);
    return shown;
  }

  #currentId(): (id: string) => string {
    const current = new Map(this.#people.flatMap(({ id, aliases }) => aliases.map((alias) => [alias, id] as const)));
    return (id) => current.get(id) ?? id;
  }

  /** Shows the split at once and takes it back if the server refuses. `base` is 0 for a new one. */
  async saveSplit(id: string, base: number, data: SplitData, lines: readonly SplitLine[] = []): Promise<void> {
    const before = this.#splits.get(id);
    this.#put(id, {
      ...data, id, version: base + 1, hasLines: lines.length > 0,
      createdBy: before?.createdBy ?? this.state.me.id, createdAt: before?.createdAt ?? seconds(), changedAt: Date.now(),
    });
    try {
      const { version } = await this.#api("split_save", { id, base, split: lines.length > 0 ? { ...data, lines } : data });
      this.#splits.set(id, { ...this.#splits.get(id)!, version });
    } catch (error) {
      this.#put(id, before);
      if (error instanceof ApiFailure && error.code === "conflict") await this.sync();
      throw error;
    }
  }

  /** Money handed over between the user and someone else. */
  async payBack(from: string, to: string, amount: number, currency: string): Promise<string> {
    const id = newId();
    const members: Member[] = [{ id: from, paid: amount, owed: 0 }, { id: to, paid: 0, owed: amount }];
    await this.saveSplit(id, 0, {
      kind: "payback", mode: "amounts", title: "", emoji: "💸", category: "payback", note: "",
      currency, total: amount, date: seconds(), members,
    });
    return id;
  }

  async deleteSplit(id: string): Promise<void> {
    const before = this.#splits.get(id);
    if (!before) return;
    this.#put(id, undefined);
    try {
      await this.#api("split_delete", { id, base: before.version });
    } catch (error) {
      this.#put(id, before);
      throw error;
    }
  }

  async restoreSplit(id: string, version: number): Promise<void> {
    await this.#api("split_restore", { id, base: version });
    await this.sync();
  }

  #put(id: string, split: Split | undefined): void {
    if (split) this.#splits.set(id, split);
    else this.#splits.delete(id);
    this.#showSplits();
  }

  // People

  async addPerson(name: string): Promise<string> {
    const { id } = await this.#api("person_save", { name });
    this.#people = [...this.#people, { id, name, telegram: false, own: true, aliases: [] }];
    this.#showSplits();
    return id;
  }

  async renamePerson(id: string, name: string): Promise<void> {
    await this.#api("person_save", { id, name });
    await this.sync();
  }

  async removePerson(id: string): Promise<void> {
    await this.#api("person_delete", { id });
    await this.sync();
  }

  async nudge(person: string): Promise<void> {
    await this.#api("nudge", { person });
  }

  /** A link that lets someone see a split and say which of its people they are. */
  invite(split: string): Promise<{ token: string; url: string }> {
    return this.#api("invite_create", { split });
  }

  openInvite(token: string): Promise<InvitePreview> {
    return this.#api("invite_open", { token });
  }

  async acceptInvite(token: string, person: string): Promise<string> {
    const { split } = await this.#api("invite_accept", { token, person });
    // Their name in older splits is this user now: everything has to be read anew.
    this.#cursor = undefined;
    await this.sync();
    return split;
  }

  /** The user let the bot write, or took it back. */
  async setCanWrite(canWrite: boolean): Promise<void> {
    this.#set({ me: { ...this.state.me, canWrite } });
    await this.#api("me_save", { canWrite });
  }

  // Personal

  async #refreshPersonal(): Promise<void> {
    this.#showPersonal();
    try {
      await this.#book.log.refresh();
      await this.#book.catchUp(seconds());
    } catch {
      // The cloud didn't answer: what this device remembers is on the screen.
    }
    this.#showPersonal();
  }

  #showPersonal(): void {
    const book = this.#book;
    this.#set({
      settings: this.#settings(), categories: book.categories(), expenses: book.expenses(), repeats: book.repeats(),
      cloudUsed: book.log.usage,
    });
    void this.#sendReminders();
  }

  /** Until the user picks a main currency, it is the one their splits are in. */
  #settings(): Settings {
    const settings = this.#book.settings();
    if (this.#book.log.get<Partial<Settings>>("s:settings")?.currency) return settings;
    const uses = new Map<string, number>();
    for (const { currency } of this.#splits.values()) uses.set(currency, (uses.get(currency) ?? 0) + 1);
    const [most] = [...uses].sort(([, a], [, b]) => b - a);
    return { ...settings, currency: most?.[0] ?? settings.currency };
  }

  /** The server gets texts and moments, never amounts, and only when they change. */
  async #sendReminders(): Promise<void> {
    const { settings, expenses, repeats, categories, me } = this.state;
    const list = settings.remind && me.canWrite ? reminders(expenses, repeats, categories, seconds()) : [];
    const key = JSON.stringify(list);
    if (key === this.#sentReminders || (this.#sentReminders === "" && list.length === 0)) return;
    this.#sentReminders = key;
    await this.#api("reminders_save", { reminders: list }).catch(() => { this.#sentReminders = "?"; });
  }

  async #personal(change: (book: Book) => Promise<void>): Promise<void> {
    const saved = change(this.#book);
    this.#showPersonal();
    await saved;
    this.#set({ cloudUsed: this.#book.log.usage });
  }

  saveExpense(expense: Expense): Promise<void> {
    return this.#personal((book) => book.save(expense));
  }

  deleteExpense(id: string): Promise<void> {
    return this.#personal((book) => book.delete(id));
  }

  /** Adds what has already come due as well. */
  saveRepeat(repeat: Repeat): Promise<void> {
    return this.#personal(async (book) => {
      await book.saveRepeat(repeat);
      await book.catchUp(seconds());
    }).then(() => this.#showPersonal());
  }

  deleteRepeat(id: string): Promise<void> {
    return this.#personal((book) => book.deleteRepeat(id));
  }

  saveSettings(changes: Partial<Settings>): Promise<void> {
    return this.#personal((book) => book.saveSettings(changes));
  }

  // The iPhone app

  /**
   * Splits go to the server in batches, personal expenses to the user's
   * cloud. Repeating it changes nothing. `ask` is called when a friend has
   * imported a split first and it isn't clear which of its names is the user.
   */
  async importIos(
    data: IosImport,
    ask: (question: { title: string; people: { id: string; name: string }[] }) => Promise<string>,
    progress: (part: number) => void,
  ): Promise<void> {
    const people = data.people.map(({ id, name }) => ({ id, name }));
    const answers: Record<string, string> = {};
    for (let at = 0; at < data.splits.length; at += IMPORT_BATCH) {
      const splits = data.splits.slice(at, at + IMPORT_BATCH);
      for (;;) {
        const { question } = await this.#api("import_ios", { people, splits, answers });
        if (!question) break;
        answers[question.split] = await ask(question);
      }
      progress(Math.min(1, (at + IMPORT_BATCH) / data.splits.length));
    }
    const personal = ({ id, ...expense }: ImportedExpense): Expense => ({ id: `ios${id}`, ...expense });
    await this.#personal(async (book) => {
      await Promise.all([
        ...data.categories.map((category) => book.saveCategory(category)),
        book.save(...data.expenses.map(personal)),
        book.saveRepeat(...data.repeats.map(({ id, rule, start, template }) => ({ id: `ios${id}`, rule, template, done: Math.max(start, seconds()) }))),
      ]);
    });
    this.#cursor = undefined;
    await this.sync();
  }

  // Currencies

  async refreshRates(): Promise<void> {
    const fetched = await this.#cached<number>("rates.at");
    if (this.state.rates && fetched && seconds() - fetched < RATES_MAX_AGE) return;
    try {
      const rates = await fetchRates(this.#services.fetch);
      this.#set({ rates });
      await Promise.all([this.#cache("rates", rates), this.#cache("rates.at", seconds())]);
    } catch {
      // Yesterday's rates are better than none.
    }
  }

  scan(photos: readonly File[]): Promise<Scanned> {
    const { settings, categories } = this.state;
    return this.#services.scan(photos, { currency: settings.currency, categories });
  }

  get sample(): Scanned | undefined {
    return this.#services.sample;
  }

  get onShare(): ((token: string) => void) | undefined {
    return this.#services.onShare;
  }

  // Memory of this device

  async #device(): Promise<string> {
    const known = await this.#services.local.get("device");
    if (known && /^[a-z0-9]{3,16}$/.test(known)) return known;
    const device = newId(6).toLowerCase();
    await this.#services.local.set("device", device);
    return device;
  }

  async #cached<T>(key: string): Promise<T | null> {
    const text = await this.#services.local.get(`${this.state.me.id}.${key}`);
    try {
      return text ? (JSON.parse(text) as T) : null;
    } catch {
      return null;
    }
  }

  #cache(key: string, value: unknown): Promise<void> {
    return this.#services.local.set(`${this.state.me.id}.${key}`, JSON.stringify(value));
  }
}

interface Cache {
  cursor: string;
  people: Person[];
  splits: Split[];
}

/** Several Telegram accounts may use the same phone. */
function prefixed(store: LocalStore, prefix: string): LocalStore {
  return { get: (key) => store.get(prefix + key), set: (key, value) => store.set(prefix + key, value) };
}
