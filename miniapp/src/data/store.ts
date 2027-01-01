import {
  type Backup, Book, type ByCurrency, COPY_DAYS, type Category, type CloudStore, CloudLog, type Expense, type Fetch, type ImportedExpense,
  type GroupRule, type IosImport, type LocalStore, type Member, type Minor, type Rates, type Repeat, type RepeatRule, type Settings, type SplitLine, type TableRow,
  DEFAULT_SETTINGS, GROUP_KEY, LEFT_GROUP, NOTE_KEY, SIMPLE_FROM, fetchRates, isGroupRule, mergeMembers, randomId, readGroups, reminders, renamed, sameBooks,
} from "@nonbank/core";
import type { PastReceipt } from "@nonbank/core/receipt/habits";
import type { DebtLink, Group, GroupInvite, Invite, InvitePreview, Joining, Person, Plan, Purchase, Shared, Split as Sent, SplitData, SplitDetails as SentDetails } from "@nonbank/server";
import { Emitter } from "../lib/emitter.ts";
import { later } from "../lib/later.ts";
import { titleKey } from "../lib/names.ts";
import { placeAmong, placed, withMe } from "../lib/place.ts";
import { moreMoments } from "../lib/plan.ts";
import { booksOf, closedOf, debtsOf } from "../lib/simple.ts";
import { type Device, likelyCurrency } from "../lib/where.ts";
import { type Api, ApiFailure, type FailureCode } from "./api.ts";

export type { Group, InvitePreview, Joining, Person, Plan, Purchase, SplitData };

/**
 * A split as the screens have it. `group` is the group it stands in for the
 * user: the one a hand has put it into, or else the one whose rule takes it.
 * `marked` is what a hand has said of that, as the server keeps it. See
 * lib/place.ts.
 */
export type Split = Omit<Sent, "group"> & { group?: string; marked?: string };
export type SplitDetails = Omit<SentDetails, "group"> & { group?: string; marked?: string };

export interface State {
  /** False until there is something to show: from this device or from the server. */
  ready: boolean;
  /** Splits are known: from the server or, at first, from this device. */
  synced: boolean;
  /** Why the last sync failed. */
  trouble: FailureCode | null;
  /** The account was deleted: there is nothing to show, and nothing more is asked of the server. */
  gone: boolean;
  /**
   * `name`: what friends see the user as. `named`: they chose it here, it is not the one from Telegram.
   * `canWrite`: Telegram lets the bot write to the user. `muted`: they turned its messages off here.
   * `details`: where to pay them, in their own words, as the people they split with see it. Empty: they wrote nothing;
   * null: not known yet, on a device that hasn't heard from the server. `detailsAt`: when they last said it is right, in seconds.
   */
  me: { id: string; name: string; named: boolean; canWrite: boolean; muted: boolean; details: string | null; detailsAt: number };
  /** Everyone but the user. */
  people: readonly Person[];
  /** Newest first, with everyone under their current id. */
  splits: readonly Split[];
  /** Splits of the user's that will be made by themselves: planned for a day, or repeating. */
  plans: readonly Plan[];
  /** The groups the user sees, by name, with everyone but the user under their current id. A split says itself which one it is in. */
  groups: readonly Group[];
  /**
   * What stands between the user and each person; positive is owed to the
   * user. With what the plans of their groups change in it, where debts are
   * put into fewer transfers (lib/simple.ts).
   */
  debts: ReadonlyMap<string, ByCurrency>;
  /**
   * Splits made without a connection that the server doesn't have yet, by
   * id: null while one waits to be sent, or why the server wouldn't take it.
   * They are among `splits` and counted in `debts` all the same.
   */
  unsent: ReadonlyMap<string, FailureCode | null>;
  rates: Rates | null;
  settings: Settings;
  categories: readonly Category[];
  /** Newest first. */
  expenses: readonly Expense[];
  repeats: readonly Repeat[];
  /** What the user's phone has told of having paid for, as the server last had it: it becomes expenses of theirs in a part of the app that comes later (pay/take.ts). */
  bought: readonly Purchase[];
  /** Part of the Telegram cloud in use, 0…1. */
  cloudUsed: number;
  /** How many addresses on public networks the user watches. With any, the part of the app that shows them is fetched (wallets/). */
  wallets: number;
  /** Counts up whenever what the user's log holds may have changed. */
  personal: number;
  /** The example a newcomer can play with has been played, or put away, on this device. */
  welcomed: boolean;
}

/** Writing the user's data to a file, and reading it back: that comes when it is needed, and only without a connection it doesn't. */
const part = later(() => import("../lib/copies.ts"));
const copies = () => part.load().catch((): never => { throw new ApiFailure("offline"); });

/** How long the kind of an expense is waited for from the server: whoever typed its name is not kept longer. */
const KIND_MS = 7000;
/** How long the receipts of before are waited for: whoever is handing one out by hand meanwhile has no use for them later. */
const PAST_MS = 6000;

export interface Services {
  api: Api;
  user: { id: number; first_name: string };
  cloud: CloudStore;
  local: LocalStore;
  /** For CC, and for the public indexes of the networks a wallet is on: those are also asked with a `body`, which is JSON. */
  fetch: (url: string, body?: string) => ReturnType<Fetch>;
  /** Addresses to try the wallets on, in the demo. */
  wallets?: readonly string[];
  /** Files of other apps for splitting expenses to try the import on, in the demo: what each is from, and its text. */
  files?: readonly { name: string; text: string }[];
  scan: Scan;
  /**
   * One of the photos the user sent to the bot's chat, and how many came
   * together. Left out in the demo, which reads its sample whatever it is given.
   */
  photo?: (id: string, n: number) => Promise<{ file: File; count: number }>;
  /** A receipt to try the scanner on, in the demo. */
  sample?: Scanned;
  /** What happens to a link that is on its way to a chat instead of sending it, in the demo. */
  onShare?: (sent: Pick<Shared, "url" | "message">) => void;
  /** What the device tells about where it is: a newcomer's amounts start in the money of that country. */
  device?: Device;
  /** Shows Telegram's payment form for a link of the bot's, and says what came of it. Left out where there is no Telegram to show it. */
  pay?: (link: string) => Promise<Paid>;
  /** Waits for a moment when nothing is being scrolled or swiped: news don't come in under a finger. Left out, they are shown as they come. */
  quiet?: () => Promise<void>;
  /** Going to Apple's Shortcuts app to add the shortcut that tells of payments, in the demo: there is no such app there. */
  shortcut?: () => void;
  /** Going to the user's set of stickers at Telegram, by its link, in the demo: there is no Telegram there to show it. */
  stickers?: (url: string) => void;
  /** The user has taken along a link their expenses are read by, or a text with some in it, in the demo: outside of it they lead nowhere. */
  taken?: (text: string) => void;
  /** Going to somebody else's page with such a link, in the demo: over there it would be tried in vain. */
  visit?: (url: string) => void;
  /** Where our server is, in the demo. Left out, the app has come from it. */
  site?: string;
}

/** What the parts that come after the start work with: the user's log, what this device remembers, the network, and the server. */
export interface Desk {
  api: Api;
  log: CloudLog;
  local: LocalStore;
  fetch: Services["fetch"];
  quiet: NonNullable<Services["quiet"]>;
  samples: readonly string[];
  files: NonNullable<Services["files"]>;
  shortcut: (() => void) | null;
  taken: (text: string) => void;
  visit: ((url: string) => void) | null;
  site: string;
  /** The currency of the country the user is in, and the languages of their device, as far as it tells. */
  home: string | null;
  languages: readonly string[];
}

/** What came of a payment form of Telegram's. "pending": the payment is taken, and Telegram is still at it. */
export type Paid = "paid" | "cancelled" | "failed" | "pending";

/** What was read from photos of a receipt. */
export interface Scanned {
  store: string | null;
  currency: string;
  category: Category | null;
  /** The printed total, to check the lines against. */
  total: Minor | null;
  /** When it was bought, as the receipt says (core's bought.ts). */
  bought: string | null;
  lines: SplitLine[];
}

export interface ScanHints {
  /** For a receipt that doesn't say. */
  currency: string;
  categories: readonly Category[];
}

/** Reads up to three photos of one receipt. Rejects when nothing can be read. */
export type Scan = (photos: readonly File[], hints: ScanHints) => Promise<Scanned>;

/** After this many quiet looks (about three minutes) only every third one asks the server. */
const QUIET_AFTER = 8;
/**
 * People and plans are asked for in full this often at most, unless something
 * calls for it: in between, a look brings them whenever a split has changed,
 * and that covers what matters at once (a friend who has joined). What is
 * left for the full one is a friend's new name, and what the user did to
 * their people and plans on another device.
 */
const FULL_EVERY_MS = 30 * 60 * 1000;
const sameMe = (a: State["me"], b: State["me"]) =>
  a.id === b.id && a.name === b.name && a.named === b.named && a.canWrite === b.canWrite && a.muted === b.muted
  && a.details === b.details && a.detailsAt === b.detailsAt;
/** As many photos as the scanner reads of one receipt. */
const MAX_PHOTOS = 3;
const RATES_MAX_AGE = 6 * 3600;
const RATES_WAIT_MS = 1000;
const IMPORT_BATCH = 40;

const seconds = () => Math.floor(Date.now() / 1000);

/** Money handed over by one to the other, as a split: in a group, for what is owed there, or for whatever is open between the two. */
const payback = (from: string, to: string, amount: number, currency: string, group?: string): SplitData => ({
  kind: "payback", mode: "amounts", title: "", emoji: "💸", category: "payback", note: "",
  currency, total: amount, date: seconds(), members: [{ id: from, paid: amount, owed: 0 }, { id: to, paid: 0, owed: amount }],
  ...(group === undefined ? {} : { group }),
});

/**
 * Something made without a connection: a friend, a group, or a new split.
 * It is kept on this device and shown as if it were saved, and goes to the
 * server by itself when the server can be reached, in the order it was made
 * in.
 */
type Unsent = { refused?: FailureCode; detail?: string; tries?: number } & (
  | { kind: "person"; id: string; name: string }
  | { kind: "group"; id: string; name: string; people: string[]; at: number; rule?: GroupRule | undefined; simple?: boolean | undefined }
  | { kind: "split"; id: string; data: SplitData; lines: SplitLine[]; at: number; together?: Together }
);
/** The paybacks that close all debts between two people are one thing: they are sent in one call, and the friend gets one message. */
interface Together {
  /** What their ids begin with. */
  id: string;
  /** What was handed over for all of it, and by whom. */
  paid: { from: string; currency: string; amount: number };
}
type UnsentSplit = Extract<Unsent, { kind: "split" }>;
type UnsentGroup = Extract<Unsent, { kind: "group" }>;
/** What this device kept of them, as far as it is whole: a damaged entry must not keep the app from starting. */
function keptUnsent(value: unknown): Unsent[] {
  if (!Array.isArray(value)) return [];
  return value.filter((each): each is Unsent => {
    if (typeof each !== "object" || each === null || typeof each.id !== "string") return false;
    if (each.kind === "person") return typeof each.name === "string";
    if (each.kind === "group") return typeof each.name === "string" && typeof each.at === "number" && Array.isArray(each.people);
    return each.kind === "split" && typeof each.at === "number" && Array.isArray(each.lines)
      && typeof each.data === "object" && each.data !== null && Array.isArray(each.data.members);
  });
}
/** A line with its people under the ids they have now, each of them once. */
function relabelled(line: SplitLine, current: (id: string) => string): SplitLine {
  const now = renamed(line, current);
  return { ...now, assignees: [...new Set(now.assignees)] };
}

/** The server didn't answer for itself this many times in a row: the user is told, the split stops waiting quietly. */
const TRIES = 5;
/** As many splits as the server puts into a group in one call. */
const BROUGHT_AT_ONCE = 500;

/** A group with another plan, or with none. */
function planned({ plan: _, ...group }: Group, plan: Group["plan"] | null): Group {
  return plan ? { ...group, plan } : group;
}

/** The currency most of these are in; null when there are none. */
function mostUsed(things: Iterable<{ currency: string }>): string | null {
  const uses = new Map<string, number>();
  for (const { currency } of things) uses.set(currency, (uses.get(currency) ?? 0) + 1);
  const [most] = [...uses].sort(([, a], [, b]) => b - a);
  return most?.[0] ?? null;
}
/** The day in the user's time zone, for the name of a file: "2026-12-22". */
function dayStamp(unix: number): string {
  const date = new Date(unix * 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
export const newId = (length = 16) => randomId(length, (bytes) => crypto.getRandomValues(bytes));
/** The id of a friend known by name, made on the phone: the server takes it as it is, see `person_save`. */
export const newPersonId = () => `p${newId(12)}`;

/** Everything the screens show and everything they can do. */
export class Store {
  state: State;
  readonly #changed = new Emitter();
  readonly #services: Services;
  readonly #api: Api;
  /** What the model said of a name, by what it was asked. */
  readonly #kinds = new Map<string, string | null>();
  /** Splits as the server sent them. */
  /** As the server has them: `group` is what a hand has said, see `Split`. */
  #splits = new Map<string, Sent>();
  #people: Person[] = [];
  #plans: Plan[] = [];
  #groups: Group[] = [];
  #cursor: string | undefined;
  #details = new Map<string, SentDetails>();
  /** What the server doesn't have yet, oldest first. */
  #unsent: Unsent[] = [];
  #sending: Promise<void> | null = null;
  #book!: Book;
  #syncing: Promise<void> | null = null;
  /** Somebody waits for the sync under way, and not only the app itself: what it brings is shown right away. */
  #asked = false;
  #hurry = () => {};
  /** The sync under way is a light one. */
  #lightNow = false;
  /** A full sync was asked for while a light one was under way: it is made right after it. */
  #fullNext = false;
  /** Looks out for news since the app came to the front, or since the last news. */
  #polls = 0;
  /** When the last full sync was answered, in milliseconds; zero before the first one. */
  #fullAt = 0;
  #sentReminders = "";
  /** The currency of the country this device is in, if it tells. */
  #likely: string | null = null;
  /** When the Telegram cloud last answered, and the server, in milliseconds. Not zero: what is on the screen is all there is. */
  #readAt = 0;
  #newsAt = 0;
  #reading: Promise<void> | null = null;
  #copying = false;
  #handing: Promise<void> | undefined;
  #telling: Promise<void> | null = null;
  /** Something was to be said of a group while the last of it was on its way, or the server couldn't be reached. */
  #untold = false;
  /** What the server wouldn't take of a group, as it was said: the same is not said again. */
  readonly #refusedBooks = new Map<string, string>();

  constructor(services: Services) {
    this.#services = services;
    this.#api = services.api;
    this.state = {
      ready: false, synced: false, trouble: null, gone: false,
      me: { id: `u${services.user.id}`, name: services.user.first_name, named: false, canWrite: false, muted: false, details: null, detailsAt: 0 },
      people: [], splits: [], plans: [], groups: [], debts: new Map(), unsent: new Map(), rates: null,
      settings: DEFAULT_SETTINGS, categories: [], expenses: [], repeats: [], bought: [], cloudUsed: 0, wallets: 0, personal: 0, welcomed: false,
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
    const [cached, rates, device, welcomed, likely, unsent, paid] = await Promise.all([
      this.#cached<Cache>("splits"), this.#cached<Rates>("rates"), this.#device(), this.#cached<boolean>("welcomed"), this.#whereabouts(),
      this.#cached<unknown>("unsent"), this.#cached<Partial<Pick<State["me"], "details" | "detailsAt">>>("me"),
    ]);
    // Where to pay the user, as this device last heard it: what is asked about it must not wait for the server, nor be asked wrongly.
    if (typeof paid?.details === "string") this.#set({ me: { ...this.state.me, details: paid.details, detailsAt: Number(paid.detailsAt) || 0 } });
    this.#unsent = keptUnsent(unsent);
    this.#likely = likely;
    this.#book = new Book(new CloudLog({ cloud, local: prefixed(local, `${this.state.me.id}.`), device }));
    await this.#book.log.loadLocal();
    this.#set({ welcomed: welcomed === true, ...(rates ? { rates } : {}) });
    if (cached) {
      this.#splits = new Map(cached.splits.map((split) => [split.id, split]));
      this.#people = cached.people;
      this.#plans = cached.plans ?? [];
      this.#groups = cached.groups ?? [];
      this.#cursor = cached.cursor;
      this.#fullAt = cached.plans && cached.groups ? cached.fullAt ?? 0 : 0;
      this.#showPersonal();
      this.#showSplits();
      this.#set({ ready: true, synced: true });
    }
    const fresh = this.refreshRates();
    // What was made without a connection goes now, next to the look for news: neither waits for the other.
    await Promise.all([this.#sendQuietly(), this.#look(this.#knowsPeople()), this.#refreshPersonal()]);
    // Totals don't jump if the rates are here first, but another service isn't worth a long wait.
    await Promise.race([fresh, new Promise((resolve) => setTimeout(resolve, RATES_WAIT_MS))]);
    this.#set({ ready: true });
    void this.#copy();
    await Promise.all([fresh, this.#handOver()]);
    void this.#tidy();
  }

  /** Everything that may have changed while the app was in the background. */
  async refresh(): Promise<void> {
    if (this.state.gone) return;
    this.#polls = 0;
    await Promise.all([this.#sendQuietly(), this.#look(this.#knowsPeople()), this.#refreshPersonal(), this.refreshRates()]);
    void this.#copy();
    void this.#handOver();
  }

  /**
   * Brings in what others changed. Calls at the same time share one
   * request. `light` asks only for what is new among the splits and the
   * groups: that is the look the app takes while it is open, and it costs
   * the server next to nothing when there is no news. People and plans come
   * with a full one.
   */
  sync(light = false): Promise<void> {
    this.#asked = true;
    this.#hurry();
    return this.#look(light);
  }

  /**
   * Brings back what the user has just done, with whatever came of it. A look
   * that was under way may have been asked before that: this one comes after
   * it. `all` reads everything once more, not only what is new.
   */
  async #afterwards(all = false): Promise<void> {
    if (this.#syncing) await this.sync(true).catch(() => {});
    if (all) this.#cursor = undefined;
    await this.sync();
  }

  /** The same without being asked: what it brings waits for a quiet moment. */
  #look(light: boolean): Promise<void> {
    // After the account is deleted any request would start a new one.
    if (this.state.gone) return Promise.resolve();
    if (this.#syncing) {
      // The one under way answers this call as well, unless it leaves out what is asked for.
      if (!light && this.#lightNow) this.#fullNext = true;
      return this.#syncing;
    }
    this.#syncing = this.#syncAsAsked(light).finally(() => { this.#syncing = null; this.#asked = false; });
    return this.#syncing;
  }

  /**
   * The look out for news, every 25 seconds while the app is on the screen.
   * After a few quiet minutes only every third of them asks: a friend's
   * split still arrives within a minute or so. Once in half an hour it is
   * a full sync, for what a light one leaves out.
   */
  async poll(): Promise<void> {
    this.#polls += 1;
    // Something waits to be sent: every look is a try.
    const waiting = this.#unsent.some((each) => !each.refused);
    if (!waiting && this.#polls > QUIET_AFTER && this.#polls % 3 !== 0) return;
    await Promise.all([waiting ? this.#sendQuietly() : null, this.#look(this.#knowsPeople())]);
  }

  /** People and plans were asked for in full not long ago: a light look will do. */
  #knowsPeople(): boolean {
    const age = Date.now() - this.#fullAt;
    // A clock set back makes the age negative: then it is not known how old they are.
    return age >= 0 && age < FULL_EVERY_MS;
  }

  async #syncAsAsked(light: boolean): Promise<void> {
    this.#lightNow = light;
    await this.#sync(light);
    if (!this.#fullNext) return;
    this.#fullNext = false;
    this.#lightNow = false;
    if (!this.state.gone) await this.#sync(false);
  }

  async #sync(light: boolean): Promise<void> {
    try {
      let page;
      let news = false;
      do {
        // Without a cursor there is no "since": everything is asked for.
        page = await this.#api("sync", this.#cursor ? { cursor: this.#cursor, ...(light ? { light: true } : {}) } : {});
        for (const split of page.splits) this.#splits.set(split.id, split);
        for (const id of page.gone) this.#splits.delete(id);
        news ||= page.splits.length > 0 || page.gone.length > 0;
        this.#cursor = page.cursor;
      } while (page.more);
      this.#newsAt = Date.now();
      // Null: as they were.
      if (page.people) this.#people = page.people;
      if (page.plans) this.#plans = page.plans;
      if (page.groups) this.#groups = page.groups;
      if (page.purchases) this.#set({ bought: page.purchases });
      const same = light && !news && page.people === null && this.state.synced && this.state.trouble === null && sameMe(this.state.me, page.me);
      // Nothing new: the screen is left alone, and so is what this device keeps.
      if (same) return void (this.#untold && this.#tell());
      if (!this.#asked) await Promise.race([this.#services.quiet?.(), new Promise<void>((go) => { this.#hurry = go; })]);
      if (news) this.#polls = 0;
      if (page.people && page.plans) this.#fullAt = Date.now();
      this.#heard(page.me);
      this.#set({ me: page.me, synced: true, trouble: null });
      this.#showSplits();
      await this.#remember();
      void this.#tell();
      // With the plans as the server has them: the ones running out of moments get more.
      if (page.plans) void this.#keepPlansGoing();
    } catch (error) {
      if (!(error instanceof ApiFailure)) throw error;
      this.#set({ trouble: error.code });
    }
  }

  #showSplits(): void {
    const me = this.state.me.id;
    const current = new Map<string, string>();
    for (const { id, aliases } of this.#people) for (const alias of aliases) current.set(alias, id);
    // What the server doesn't have yet is on the screen like everything else, and counts.
    const waiting = this.#unsent.filter((each): each is UnsentSplit => each.kind === "split" && !this.#splits.has(each.id));
    const friends = this.#unsent.flatMap((each): Person[] => (
      each.kind === "person" && !this.#people.some(({ id }) => id === each.id) ? [{ id: each.id, name: each.name, telegram: false, own: true, aliases: [] }] : []));
    const people = [...this.#people, ...friends].filter(({ id }) => id !== me);
    const now = (id: string) => current.get(id) ?? id;
    // Each split stands in the group that a hand has said for it, or in the one whose rule takes it: asked anew every time, so a rule holds at every moment.
    const groups = this.#allGroups(people);
    const rules = withMe(groups, me);
    const splits = [...this.#splits.values(), ...waiting.map((each) => this.#shown(each))]
      .map((split) => placed({ ...split, members: mergeMembers(split.members, now), ...(split.waiting ? { waiting: { todo: [...new Set(split.waiting.todo.map(now))] } } : {}) }, rules, me))
      .sort((a, b) => b.date - a.date || b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
    const plans = this.#plans.map((plan) => ({
      ...plan,
      split: {
        ...plan.split, members: mergeMembers(plan.split.members, now),
        ...(plan.split.weights ? { weights: { ...plan.split.weights, of: Object.fromEntries(Object.entries(plan.split.weights.of).map(([id, weight]) => [now(id), weight])) } } : {}),
      },
      lines: plan.lines.map((line) => relabelled(line, now)),
    }));
    this.#set({
      splits, plans, people, groups, debts: debtsOf(splits, me, groups), settings: this.#settings(),
      unsent: new Map(waiting.map((each) => [each.id, each.refused ?? null])),
    });
  }

  /** The groups as the screens show them: those the server has, those made without a connection, and those that are still lines of the user's log. */
  #allGroups(people: readonly Person[]): Group[] {
    const now = this.#currentId();
    const each = (ids: readonly string[]) => [...new Set(ids.map(now))];
    const groups = new Map<string, Group>();
    // What this device kept of them before groups had rules has none: such a group takes only what a hand puts into it, as it did.
    // Nor did it say whether debts are put into fewer transfers there: they are, unless somebody says otherwise.
    for (const group of this.#groups) {
      groups.set(group.id, { ...group, rule: isGroupRule(group.rule) ? group.rule : "marked", simple: group.simple !== false, people: each(group.people), joined: each(group.joined) });
    }
    const waiting = this.#unsent.filter((one): one is UnsentGroup => one.kind === "group");
    const kept = readGroups(this.#book.log.list(GROUP_KEY), people).map((line) => ({ ...line, at: 0, rule: undefined, simple: undefined }));
    for (const { id, name, at, people: inside, rule, simple } of [...waiting, ...kept]) {
      if (!groups.has(id)) groups.set(id, { id, name, at, rule: rule ?? "marked", simple: simple !== false, people: each(inside), joined: [] });
    }
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  }

  /** What this device keeps of the server's side, for a fast start. */
  #remember(): Promise<void> {
    return this.#cache("splits", {
      cursor: this.#cursor ?? "", people: this.#people, plans: this.#plans, groups: this.#groups, splits: [...this.#splits.values()], fullAt: this.#fullAt,
    } satisfies Cache);
  }

  // What was made without a connection

  /** A split that waits to be sent, as the lists show it. */
  #shown({ id, data, lines, at }: UnsentSplit): Sent {
    return { ...data, id, version: 1, hasLines: lines.length > 0, createdBy: this.state.me.id, createdAt: at, changedAt: at * 1000 };
  }

  /** A split as the screens have it, among the groups as they are shown now. */
  #placed<S extends Parameters<typeof placed>[0]>(split: S) {
    const me = this.state.me.id;
    return placed(split, withMe(this.state.groups, me), me);
  }

  #keepUnsent(): Promise<void> {
    // Only a cache can be lost with the device's storage: then so is what was never sent, and nothing else.
    return this.#cache("unsent", this.#unsent).catch(() => {});
  }

  /**
   * Sends what waits, a friend before the split they are in. Each call
   * makes a pass of its own after the one under way, so that something
   * added in the meantime is not left out.
   */
  #send(): Promise<void> {
    if (this.state.gone) return Promise.resolve();
    const pass = (this.#sending ?? Promise.resolve()).then(() => this.#sendAll());
    const done = pass.catch(() => {}).then(() => { if (this.#sending === done) this.#sending = null; });
    this.#sending = done;
    return pass;
  }

  /** A try in the background: whatever goes wrong with it, the app goes on, and the next try is another one. */
  #sendQuietly(): Promise<void> {
    return this.#send().catch(() => {});
  }

  async #sendAll(): Promise<void> {
    let changed = false;
    let known = true;
    let fresh = false;
    for (const each of [...this.#unsent]) {
      // Refused ones wait for the user; one that was changed or removed during this pass is another one by now.
      if (each.refused || !this.#unsent.includes(each)) continue;
      const together = each.kind === "split" ? each.together : undefined;
      const all = together ? this.#unsent.filter((other): other is UnsentSplit => other.kind === "split" && other.together?.id === together.id) : [each];
      try {
        if (each.kind === "person") {
          await this.#api("person_save", { name: each.name, as: each.id });
          if (!this.#people.some(({ id }) => id === each.id)) this.#people = [...this.#people, { id: each.id, name: each.name, telegram: false, own: true, aliases: [] }];
        } else if (each.kind === "group") {
          known &&= await this.#made(each.id, each);
          // With two friends without Telegram in it there are three who take part: it has a plan from the start, and the server makes it.
          fresh ||= each.simple !== false && each.people.filter((person) => !person.startsWith("u")).length >= SIMPLE_FROM - 1;
        } else if (together) {
          const { version } = await this.#api("settle_all", { ...together, paybacks: (all as UnsentSplit[]).map(({ id, data }) => ({ id, split: data })) });
          for (const one of all as UnsentSplit[]) this.#splits.set(one.id, { ...this.#shown(one), version });
        } else {
          const { version } = await this.#api("split_save", { id: each.id, base: 0, split: each.lines.length > 0 ? { ...each.data, lines: each.lines } : each.data });
          this.#splits.set(each.id, { ...this.#shown(each), version });
        }
      } catch (error) {
        if (!(error instanceof ApiFailure)) throw error;
        // No way to the server, or Telegram's session is over: everything waits, in its order.
        if (error.code === "offline" || error.code === "unauthorized") break;
        if (error.code === "internal") {
          each.tries = (each.tries ?? 0) + 1;
          if (each.tries < TRIES) break;
        }
        // It is there already under this id, changed by someone since: the sync brings it as it is.
        if (error.code === "conflict" && each.kind === "split") known = false;
        // Splits don't wait for a group that can't be: they go without it.
        else if (each.kind === "group") {
          Object.assign(each, { refused: error.code, detail: error.detail });
          this.#withoutGroup(each.id);
        } else {
          for (const one of all) Object.assign(one, { refused: error.code, detail: error.detail });
          changed = true;
          continue;
        }
      }
      this.#unsent = this.#unsent.filter((other) => !all.includes(other));
      changed = true;
    }
    if (!changed) return;
    await this.#keepUnsent();
    this.#showSplits();
    // Only a cache: what is missing in it comes with the next sync.
    await this.#remember().catch(() => {});
    if (!known) await this.sync();
    else if (fresh) void this.sync(true).catch(() => {});
    else void this.#tell();
  }

  // Debts in fewer transfers

  /**
   * Says what stands in the groups whose debts are simplified, where that
   * is no longer what the server was told (lib/simple.ts): the plan of such
   * a group is made of what the apps of its people say, and is another one
   * for all of them then. Calls at the same time share one pass, and what
   * has changed during it gets a pass of its own.
   */
  #tell(): Promise<void> {
    if (this.#telling) {
      this.#untold = true;
      return this.#telling;
    }
    this.#untold = false;
    this.#telling = this.#tellAll().catch(() => { this.#untold = true; }).finally(() => { this.#telling = null; });
    return this.#telling;
  }

  async #tellAll(): Promise<void> {
    let news = false;
    for (;;) {
      const { me, splits, groups, synced, gone } = this.state;
      // What waits to be sent is counted here and nowhere else yet: it is said once the others can count it too.
      if (!synced || gone || this.#unsent.length > 0) break;
      const closed = groups.some(({ plan }) => plan) ? closedOf(this.state) : null;
      const next = closed && groups.flatMap((group) => {
        if (!group.plan) return [];
        const books = booksOf(group, splits, me.id, closed.get(group.id));
        return sameBooks(books, group.plan.books) || this.#refusedBooks.get(group.id) === JSON.stringify(books) ? [] : [{ id: group.id, books }];
      })[0];
      if (!next) break;
      try {
        const { plan } = await this.#api("group_books", { id: next.id, ...next.books });
        // The plan as it is with that. None: the group has been turned off since, or someone has left it.
        this.#groups = this.#groups.map((group) => (group.id === next.id ? planned(group, plan) : group));
        news = true;
        // What is on the screen is what the next pass is told from.
        this.#showSplits();
      } catch (error) {
        if (!(error instanceof ApiFailure)) throw error;
        // No way to the server, or it is not itself: the next look says it.
        if (error.code === "offline" || error.code === "unauthorized" || error.code === "internal") {
          this.#untold = true;
          break;
        }
        // It is not in the group any more, say: what the sync brings is told from anew.
        this.#refusedBooks.set(next.id, JSON.stringify(next.books));
      }
    }
    if (news) await this.#remember().catch(() => {});
  }

  /** Tries again what the server wouldn't take, as it is: for a refusal that was about the moment, not about the split. */
  async retry(id: string): Promise<void> {
    const waiting = this.#unsent.find((each) => each.id === id);
    if (!waiting) return;
    // A friend who was refused keeps the splits with them from going: all of it gets another try.
    for (const each of this.#unsent) {
      delete each.refused;
      delete each.detail;
      each.tries = 0;
    }
    this.#showSplits();
    await this.#send();
  }

  // Splits

  /** A split with its receipt and history. */
  async details(id: string): Promise<SplitDetails> {
    const waiting = this.#unsent.find((each): each is UnsentSplit => each.kind === "split" && each.id === id && !this.#splits.has(id));
    // Not on the server yet: all there is to know about it is here.
    if (waiting) {
      const current = this.#currentId();
      return this.#placed({
        ...this.#shown(waiting), members: mergeMembers(waiting.data.members, current), weights: waiting.data.weights ?? null, bought: waiting.data.bought ?? null,
        lines: waiting.lines.map((line) => relabelled(line, current)),
        history: [], deleted: false, plan: null,
      });
    }
    let details = this.#details.get(id);
    if (!details || details.version !== this.#splits.get(id)?.version) {
      details = await this.#api("split_get", { id });
      this.#details.set(id, details);
    }
    // What a hand has said of its group changes without a new version of the split: the list has it as it is now.
    const listed = this.#splits.get(id);
    if (listed) details = { ...details, group: listed.group ?? null };
    // Kept as the server sent it and read with the ids people have now: a friend
    // who joins after it was fetched is then the same person everywhere in it.
    const current = this.#currentId();
    return this.#placed({
      ...details,
      members: mergeMembers(details.members, current),
      lines: details.lines.map((line) => relabelled(line, current)),
      ...(details.waiting ? { waiting: { todo: [...new Set(details.waiting.todo.map(current))] } } : {}),
      weights: details.weights ? { ...details.weights, of: Object.fromEntries(Object.entries(details.weights.of).map(([person, weight]) => [current(person), weight])) } : null,
    });
  }

  #currentId(): (id: string) => string {
    const current = new Map(this.#people.flatMap(({ id, aliases }) => aliases.map((alias) => [alias, id] as const)));
    return (id) => current.get(id) ?? id;
  }

  /**
   * Shows the split at once and takes it back if the server refuses. `base`
   * is 0 for a new one. A new one made without a connection stays: it waits
   * on this device and is sent when the server can be reached (`unsent`).
   * With `wait: false` it is refused like a change is, for a split that
   * needs more from the server right after.
   */
  async saveSplit(id: string, base: number, data: SplitData, lines: readonly SplitLine[] = [], { wait = true }: { wait?: boolean } = {}): Promise<void> {
    // What is on its way now may be this very split: it is on the server afterwards, and this is a change of it.
    if (this.#sending) await this.#sending;
    const earlier = this.#unsent.find((each): each is UnsentSplit => each.kind === "split" && each.id === id && !this.#splits.has(id));
    const before = this.#splits.get(id);
    // `data.group` is what a hand says of its group (see `Split`). Where nothing is said of that, it stays as it was said before.
    const said = data.group === undefined ? (earlier?.data ?? before)?.group : data.group;
    const group = said ?? null;
    if (base === 0 || earlier) return this.#create(id, said === undefined ? data : { ...data, group: said }, lines, earlier, wait);
    this.#put(id, {
      ...data, group, id, version: base + 1, hasLines: lines.length > 0,
      createdBy: before?.createdBy ?? this.state.me.id, createdAt: before?.createdAt ?? seconds(), changedAt: Date.now(),
    });
    try {
      const { version } = await this.#api("split_save", { id, base, split: lines.length > 0 ? { ...data, lines } : data });
      this.#splits.set(id, { ...this.#splits.get(id)!, version });
    } catch (error) {
      this.#put(id, before);
      if (error instanceof ApiFailure && error.code === "conflict") await this.#afterwards();
      throw error;
    }
  }

  /**
   * The user's own ticks on a receipt that waits for everyone's (core `Waiting`): these items are theirs, and no other. That is said to
   * the server alone, where the ticks of the others are. The split is then what the server made of it, and `true` says it is shared out.
   */
  async claim(id: string, items: readonly string[]): Promise<boolean> {
    try {
      const { waiting } = await this.#api("split_claim", { id, items: [...items] });
      await this.#afterwards();
      return waiting === null;
    } catch (error) {
      // Shared out or deleted meanwhile: it is shown as it is now.
      if (error instanceof ApiFailure && error.code === "conflict") await this.#afterwards();
      throw error;
    }
  }

  /** A new split, or one that is still only here, changed: sent now if it can be, kept if it can't. */
  #create(id: string, data: SplitData, lines: readonly SplitLine[], earlier: UnsentSplit | undefined, wait: boolean): Promise<void> {
    return this.#add([{ kind: "split", id, data, lines: [...lines], at: earlier?.at ?? seconds() }], earlier, wait);
  }

  /** New splits that go together, or one in the place of `earlier`. */
  async #add(made: UnsentSplit[], earlier: UnsentSplit | undefined, wait: boolean): Promise<void> {
    const mine = (each: Unsent) => (made as Unsent[]).includes(each);
    this.#apart(earlier);
    // In its place when it was there, so that its friends still go before it.
    this.#unsent = earlier ? this.#unsent.flatMap((each) => (each === earlier ? made : each)) : [...this.#unsent, ...made];
    this.#showSplits();
    await this.#keepUnsent();
    await this.#send();
    if (!this.#unsent.some(mine)) return;
    const { refused, detail } = made[0]!;
    // It waits for a connection, and may.
    if (!refused && wait) return;
    // Refused, or not allowed to wait: as it was before this try, and the screen it was typed on says why.
    this.#unsent = earlier ? this.#unsent.map((each) => (mine(each) ? earlier : each)) : this.#unsent.filter((each) => !mine(each));
    this.#showSplits();
    await this.#keepUnsent();
    throw new ApiFailure(refused ?? "offline", detail);
  }

  /** One of those that go together is changed or taken away before they went: each of the others is a payback like any other from then on. */
  #apart(one: UnsentSplit | undefined): void {
    const id = one?.together?.id;
    if (id !== undefined) for (const each of this.#unsent) if (each.kind === "split" && each.together?.id === id) delete each.together;
  }

  /** Money handed over between the user and someone else: for what is owed in a `group`, or for whatever is open between the two. */
  async payBack(from: string, to: string, amount: number, currency: string, group?: string): Promise<string> {
    const id = newId();
    await this.saveSplit(id, 0, payback(from, to, amount, currency, group));
    return id;
  }

  /**
   * Everything between the user and a friend, closed at once, or all that
   * is in a `group`. `debts` are theirs by currency, positive where the
   * friend owes: each gets a payback of its own, and so comes to nothing
   * whatever the rates do later. `paid` is what was handed over for all of
   * it.
   */
  async settleAll(person: string, debts: readonly (readonly [currency: string, owed: number])[], paid: Together["paid"], group?: string): Promise<void> {
    const id = newId();
    const me = this.state.me.id;
    await this.#add(debts.map(([currency, owed], i): UnsentSplit => ({
      kind: "split", id: `${id}-${i + 1}`, data: owed > 0 ? payback(person, me, owed, currency, group) : payback(me, person, -owed, currency, group), lines: [], at: seconds(), together: { id, paid },
    })), undefined, true);
  }

  /** What was paid back, put right: another amount, currency or day, or paid the other way round. */
  async changePayback(split: Pick<Split, "id" | "version" | "kind" | "mode" | "title" | "emoji" | "category" | "note">, from: string, to: string, amount: number, currency: string, date: number): Promise<void> {
    const { kind, mode, title, emoji, category, note } = split;
    const members: Member[] = [{ id: from, paid: amount, owed: 0 }, { id: to, paid: 0, owed: amount }];
    await this.saveSplit(split.id, split.version, { kind, mode, title, emoji, category, note, currency, total: amount, date, members });
  }

  async deleteSplit(id: string): Promise<void> {
    if (this.#sending) await this.#sending;
    // Never sent: there is nobody to tell.
    const waiting = this.#unsent.find((each): each is UnsentSplit => each.kind === "split" && each.id === id && !this.#splits.has(id));
    if (waiting) {
      this.#apart(waiting);
      this.#unsent = this.#unsent.filter((each) => each !== waiting);
      this.#showSplits();
      await this.#keepUnsent();
      return;
    }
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
    await this.#afterwards();
  }

  #put(id: string, split: Sent | undefined): void {
    if (split) this.#splits.set(id, split);
    else this.#splits.delete(id);
    this.#showSplits();
  }

  // Plans: splits that are made by themselves

  /**
   * Sets up a plan or changes one; `base` is 0 for a new one. `at` are the
   * moments to make the split at, see lib/plan.ts.
   */
  async savePlan(
    id: string, base: number, rule: RepeatRule | null, split: Plan["split"], lines: readonly SplitLine[], at: readonly number[],
  ): Promise<void> {
    const { version } = await this.#api("plan_save", { id, base, rule, split: lines.length > 0 ? { ...split, lines } : split, at });
    const before = this.#plans.find((plan) => plan.id === id);
    const plan: Plan = { id, version, rule, split, lines: [...lines], next: at[0] ?? 0, last: at[at.length - 1] ?? 0, made: before?.made ?? 0 };
    this.#plans = before ? this.#plans.map((old) => (old.id === id ? plan : old)) : [...this.#plans, plan];
    // What the cards of its splits say about it is read anew.
    for (const split of this.#details.keys()) if (split.startsWith(`${id}-`)) this.#details.delete(split);
    this.#showSplits();
    void this.#remember();
  }

  /** Ends a plan of the user's own. What it has made stays. */
  async deletePlan(id: string): Promise<void> {
    const before = this.#plans;
    this.#plans = before.filter((plan) => plan.id !== id);
    this.#showSplits();
    try {
      await this.#api("plan_delete", { id });
      // The cards of the splits it made no longer say that it comes back.
      for (const split of this.#details.keys()) if (split.startsWith(`${id}-`)) this.#details.delete(split);
      void this.#remember();
    } catch (error) {
      this.#plans = before;
      this.#showSplits();
      throw error;
    }
  }

  /** Ends the plan a split was made by, whoever set it up: anyone in the split may. */
  async stopPlan(split: string): Promise<void> {
    await this.#api("plan_delete", { split });
    this.#details.delete(split);
    await this.#afterwards();
  }

  /** A repeating plan goes on for as long as its owner's app keeps coming back with more moments. */
  async #keepPlansGoing(): Promise<void> {
    let brought = false;
    for (const plan of this.#plans) {
      const at = moreMoments(plan, seconds());
      if (!at) continue;
      try {
        await this.#api("plan_extend", { id: plan.id, at });
      } catch {
        // The next visit brings them.
        continue;
      }
      this.#plans = this.#plans.map((old) => (old.id === plan.id ? { ...old, next: old.next || at[0]!, last: at[at.length - 1]! } : old));
      brought = true;
    }
    if (!brought) return;
    this.#showSplits();
    void this.#remember();
  }

  // People

  /**
   * A friend by name. Without a connection they are kept here and sent before the first split they are in.
   * The id may be made beforehand, see `newPersonId`: a cat is drawn from it, and the one shown is the one that stays.
   */
  async addPerson(name: string, id = newPersonId()): Promise<string> {
    const made: Unsent = { kind: "person", id, name };
    this.#unsent = [...this.#unsent, made];
    this.#showSplits();
    await this.#keepUnsent();
    await this.#send();
    if (made.refused) {
      this.#unsent = this.#unsent.filter((each) => each !== made);
      this.#showSplits();
      await this.#keepUnsent();
      throw new ApiFailure(made.refused, made.detail);
    }
    return made.id;
  }

  async renamePerson(id: string, name: string): Promise<void> {
    await this.#api("person_save", { id, name });
    await this.#afterwards();
  }

  async removePerson(id: string): Promise<void> {
    const person = this.state.people.find((one) => one.id === id);
    await this.#api("person_delete", { id });
    // What the user wrote about them for themselves goes with them.
    void this.note([], [id, ...person?.aliases ?? []].map((one) => NOTE_KEY + one)).catch(() => {});
    await this.#afterwards();
  }

  // Groups

  /** A group of friends. Like a friend, it can be made without a connection: it is kept here, and sent before the first split that is in it. */
  async createGroup(name: string, people: readonly string[], rule: GroupRule = "marked", simple = true): Promise<string> {
    const made: UnsentGroup & Unsent = { kind: "group", id: newId(12), name, people: [...people], at: seconds(), ...(rule === "marked" ? {} : { rule }), ...(simple ? {} : { simple }) };
    this.#unsent = [...this.#unsent, made];
    this.#showSplits();
    await this.#keepUnsent();
    await this.#send();
    if (made.refused) throw new ApiFailure(made.refused, made.detail);
    return made.id;
  }

  /**
   * Another name for a group, who comes into it or goes, which splits come
   * into it by themselves, and whether its debts are put into fewer
   * transfers (`simple`): only what is different, others may be changing it
   * too. All of it is the group's, for everyone in it, and so is the rule:
   * what it takes is in the group at once, here and for the others with
   * their next look, and what it takes no more is out of it.
   *
   * Without `simple` everyone owes whom they shared with again, at once.
   * With it the plan comes from the server, which makes it of what
   * everyone's app says: the look that follows brings it. So does it bring
   * another plan when somebody has come or gone.
   */
  async changeGroup(id: string, { name, add = [], remove = [], rule, simple }: { name?: string; add?: readonly string[]; remove?: readonly string[]; rule?: GroupRule; simple?: boolean }): Promise<void> {
    await this.#reach(id);
    const changed = <G extends { name: string; people: string[]; rule?: GroupRule | undefined; simple?: boolean | undefined }>(group: G): G => ({
      ...group, name: name ?? group.name, ...(rule === undefined ? {} : { rule }), ...(simple === undefined ? {} : { simple }),
      people: [...group.people.filter((person) => !remove.includes(person)), ...add.filter((person) => !group.people.includes(person))],
    });
    const waiting = this.#unsent.find((each): each is UnsentGroup => each.kind === "group" && each.id === id);
    if (waiting) {
      Object.assign(waiting, changed(waiting));
      this.#showSplits();
      return this.#keepUnsent();
    }
    const before = this.#groups.find((group) => group.id === id);
    const put = (group: Group) => { this.#groups = this.#groups.map((one) => (one.id === id ? group : one)); this.#showSplits(); };
    if (before) put(planned({ ...changed(before), joined: before.joined.filter((person) => !remove.includes(person)) }, simple === false ? null : before.plan));
    try {
      await this.#api("group_change", { id, ...(name === undefined ? {} : { name }), ...(rule === undefined ? {} : { rule }), ...(simple === undefined ? {} : { simple }), add, remove });
      void this.#remember();
      // Who takes part in the plan of a group, and whether there is one, is the server's to say. With another rule other splits stand in it.
      if (simple !== undefined || ((add.length > 0 || remove.length > 0) && before?.simple !== false)) void this.sync(true).catch(() => {});
      else if (rule !== undefined) void this.#tell();
    } catch (error) {
      if (before) put(before);
      // Somebody has taken the user out of it since.
      if (error instanceof ApiFailure && error.code === "not_found") void this.sync();
      throw error;
    }
  }

  /** The user goes out of a group; the last one who sees it takes it along. What was shared in it stays with everyone in it. */
  async leaveGroup(id: string): Promise<void> {
    await this.#reach(id);
    // The server couldn't be reached to have it: it is only the user's, and goes by itself.
    if (this.#lineOf(id)) return this.note([], [GROUP_KEY + id]);
    const waiting = this.#unsent.find((each) => each.kind === "group" && each.id === id);
    if (waiting) {
      this.#unsent = this.#unsent.filter((each) => each !== waiting);
      this.#withoutGroup(id);
      this.#showSplits();
      return this.#keepUnsent();
    }
    const before = this.#groups.find((group) => group.id === id);
    const move = (from: string, to: string) => {
      for (const split of this.#splits.values()) if (split.group === from) this.#splits.set(split.id, { ...split, group: to });
    };
    this.#groups = this.#groups.filter((group) => group !== before);
    move(id, LEFT_GROUP + id);
    this.#showSplits();
    try {
      await this.#api("group_leave", { id });
      void this.#remember();
      void this.#tell();
    } catch (error) {
      if (before) this.#groups = [...this.#groups, before];
      move(LEFT_GROUP + id, id);
      this.#showSplits();
      throw error;
    }
  }

  /** Puts splits of before into a group by hand, in which they are for everyone in them who sees it. */
  async bringIntoGroup(id: string, splits: readonly string[]): Promise<void> {
    // A group that waits to be sent goes first, and so do splits.
    await this.#send();
    await this.#reach(id);
    const before = splits.flatMap((split) => this.#splits.get(split) ?? []);
    for (const split of before) this.#splits.set(split.id, { ...split, group: id });
    this.#showSplits();
    try {
      for (let at = 0; at < before.length; at += BROUGHT_AT_ONCE) {
        await this.#api("group_bring", { id, splits: before.slice(at, at + BROUGHT_AT_ONCE).map((split) => split.id) });
      }
      void this.#remember();
      void this.#tell();
    } catch (error) {
      for (const { id: split, group } of before) if (this.#splits.get(split)?.group === id) this.#splits.set(split, { ...this.#splits.get(split)!, group: group ?? null });
      this.#showSplits();
      throw error;
    }
  }

  /**
   * Says by hand which group a split is in, among those it can be in: the
   * card of a split that several groups would have asks for it. Said of
   * the group that the rules give it anyway, it takes back what a hand has
   * said before, and the rules have it from then on. It is where the split
   * is listed, for the user and for everyone in it who sees that group, and
   * no change of the split.
   */
  async placeSplit(id: string, wanted: string): Promise<void> {
    if (this.#sending) await this.#sending;
    const me = this.state.me.id;
    const waiting = this.#unsent.find((each): each is UnsentSplit => each.kind === "split" && each.id === id && !this.#splits.has(id));
    const before = waiting ? this.#shown(waiting) : this.#splits.get(id);
    if (!before) return;
    const current = this.#currentId();
    const members = mergeMembers(before.members, current);
    const rules = withMe(this.state.groups, me);
    if (placeAmong({ ...before, members }, rules, me).group === wanted) return;
    const group = placeAmong({ ...before, members, group: null }, rules, me).group === wanted ? null : wanted;
    if (waiting) {
      waiting.data = { ...waiting.data, group };
      this.#showSplits();
      return this.#keepUnsent();
    }
    this.#put(id, { ...before, group });
    try {
      await this.#api("split_group", { id, group });
      void this.#remember();
      void this.#tell();
    } catch (error) {
      const now = this.#splits.get(id);
      if (now?.group === group) this.#put(id, { ...now, group: before.group ?? null });
      throw error;
    }
  }

  readonly #lineOf = (id: string): boolean => [...this.#book.log.list(GROUP_KEY)].some(([key]) => key === GROUP_KEY + id);

  /** What is done to a group waits for what is on its way, and for one that is still a line of the user's log to come to the server. */
  async #reach(id: string): Promise<void> {
    if (this.#sending) await this.#sending;
    if (this.#lineOf(id)) await this.#handOver();
  }

  /** Makes a group on the server, under this id. False when it was there already, as it has become since: a sync brings it. */
  async #made(id: string, { name, people, at, rule = "marked", simple = true }: Omit<UnsentGroup, "kind" | "id">): Promise<boolean> {
    const { made } = await this.#api("group_create", { id, name, people, ...(rule === "marked" ? {} : { rule }), ...(simple ? {} : { simple }) });
    if (made && !this.#groups.some((group) => group.id === id)) this.#groups = [...this.#groups, { id, name, at, rule, simple, people, joined: [] }];
    return made || this.#groups.some((group) => group.id === id);
  }

  /** A group that never came to the server: what waits to be sent goes without it. */
  #withoutGroup(id: string): void {
    for (const each of this.#unsent) if (each.kind === "split" && each.data.group === id) each.data = { ...each.data, group: null };
  }

  /**
   * Groups were lines of the user's own log before others could be in them.
   * Those there still are, also from an old copy that was brought back, are
   * handed over to the server under the ids they have, once both the cloud
   * and the server have answered: another device may have done it already.
   */
  #handOver(): Promise<void> {
    this.#handing ??= this.#handGroups().finally(() => { this.#handing = undefined; });
    return this.#handing;
  }

  async #handGroups(): Promise<void> {
    if (!this.#readAt || !this.state.synced || this.state.trouble !== null || this.state.gone) return;
    const lines = [...this.#book.log.list(GROUP_KEY)];
    // A friend the server hasn't heard of yet can't be in one there.
    if (lines.length === 0 || this.#unsent.some((each) => each.kind === "person")) return;
    try {
      let known = true;
      for (const { id, name, people } of readGroups(lines, this.state.people)) {
        const group = { name, people, at: seconds() };
        known = await this.#made(id, group).catch((error) => {
          // One of somebody else's has that id, or it isn't one the server takes.
          if (error instanceof ApiFailure && (error.code === "conflict" || error.code === "bad_request")) return this.#made(newId(12), group);
          throw error;
        }) && known;
      }
      if (!known) await this.sync();
      // They are here from there now: the lines have no more to say.
      await this.note([], lines.map(([key]) => key));
      this.#showSplits();
      await this.#remember();
    } catch {
      // Not this time: they are shown all the same, and the next opening tries again.
    }
  }

  async nudge(person: string): Promise<void> {
    await this.#api("nudge", { person });
  }

  /**
   * The stickers with the user's own cat, as a set of theirs at Telegram, by
   * the link that opens it there. The bot makes the set the first time,
   * which takes Telegram a few seconds. Throws `ApiFailure`: "cant_write"
   * until they let the bot write to them.
   */
  async stickerSet(): Promise<string> {
    return (await this.#api("sticker_set", {})).url;
  }

  /**
   * A thank-you in Telegram Stars. The server asks the bot for a payment
   * form, Telegram shows it, and the Stars go from Telegram to the bot: the
   * app only hears what came of it.
   */
  async tip(stars: number): Promise<Paid> {
    const { link } = await this.#api("tip_link", { stars });
    return (await this.#services.pay?.(link)) ?? "failed";
  }

  /**
   * Which of `kinds` something of this name belongs to, says a model on the
   * server: for a name that neither the user's own past nor the app's words
   * know (lib/guess.ts). Null when it can't tell, and when no answer comes
   * in time, for whatever reason: a guess that didn't come is nothing to
   * tell the user about. Only the name and the names of the kinds are sent.
   */
  async kindOf(title: string, kinds: readonly { id: string; name: string }[], income = false): Promise<string | null> {
    const key = `${income ? "+" : "-"}${kinds.length}/${titleKey(title)}`;
    const said = this.#kinds.get(key);
    if (said !== undefined) return said;
    try {
      const { category } = await Promise.race([
        this.#api("category_guess", { title: title.trim().slice(0, 80), categories: kinds.slice(0, 60).map(({ name }) => name.slice(0, 40)), income }),
        new Promise<never>((_, late) => setTimeout(late, KIND_MS)),
      ]);
      const id = category === null ? null : (kinds[category]?.id ?? null);
      // The same name is not asked about twice while the app is open.
      this.#kinds.set(key, id);
      return id;
    } catch {
      return null;
    }
  }

  /**
   * The receipts that were shared by their items before, the latest first,
   * with everyone in them under the id they have now: from these the app
   * learns whose an item usually is (core's receipt/habits.ts). None when
   * the server doesn't answer in time: the receipt is handed out by hand
   * then, as ever, and nobody is told.
   */
  async pastReceipts(): Promise<PastReceipt[]> {
    try {
      const { receipts } = await Promise.race([this.#api("split_habits"), new Promise<never>((_, late) => setTimeout(late, PAST_MS))]);
      const current = this.#currentId();
      return receipts.map(({ date, people, lines }) => ({
        date, people: [...new Set(people.map(current))],
        lines: lines.map(({ weights, ...line }) => {
          const of: Record<string, number> = {};
          for (const [id, weight] of Object.entries(weights?.of ?? {})) of[current(id)] = (of[current(id)] ?? 0) + weight;
          return { ...line, assignees: [...new Set(line.assignees.map(current))], ...(weights ? { weights: { unit: weights.unit, of } } : {}) };
        }),
      }));
    } catch {
      return [];
    }
  }

  /** A link that lets someone see a split and say which of its people they are. */
  invite(split: string): Promise<Invite> {
    return this.#api("invite_create", { split });
  }

  /**
   * The same, on its way to a chat: with a message that has the picture of
   * the split. For one friend, `to`, the link is made for them alone: whoever
   * opens it is them, and isn't asked which of the names is theirs.
   */
  share(split: string, to?: string): Promise<Shared> {
    return this.#api("split_share", { split, ...(to !== undefined && { person: to }) });
  }

  /** An invitation to the app itself, on its way to a chat. `text` goes with the bare link. */
  inviteToApp(): Promise<{ url: string; text: string; message: string | null }> {
    return this.#api("app_share", {});
  }

  /** A link to everything shared with a friend who isn't on Telegram: a page for a browser, with what stands between the two. */
  debtsLink(person: string): Promise<DebtLink> {
    return this.#api("debts_link", { person });
  }

  openInvite(token: string): Promise<InvitePreview> {
    return this.#api("invite_open", { token });
  }

  async acceptInvite(token: string, person: string): Promise<string> {
    const { split } = await this.#api("invite_accept", { token, person });
    // Their name in older splits is this user now: everything has to be read anew.
    await this.#afterwards(true);
    return split;
  }

  /** "That's not me": the name a link was opened for is free again, and what came with it leaves the app. */
  async refuseInvite(person: string): Promise<void> {
    await this.#api("invite_refuse", { person });
    await this.#afterwards();
  }

  /** The link to a group, on its way to a chat. */
  async inviteToGroup(id: string): Promise<GroupInvite> {
    // One that was only made here is not there to be come into yet.
    await this.#send();
    await this.#reach(id);
    return this.#api("group_invite", { id });
  }

  /**
   * Into a group by the link to it. While there are names to choose from
   * (`which`) nothing has come of it yet: `person` is the one that is the
   * user's, or null for none of them.
   */
  async joinGroup(token: string, person?: string | null): Promise<Joining> {
    const came = await this.#api("group_join", { token, ...(person !== undefined && { person }) });
    if (came.which.length > 0) return came;
    await this.#afterwards();
    // In it, and nothing of it is here to be seen: asked once more, it is.
    if (!this.state.groups.some(({ id }) => id === came.group.id)) throw new ApiFailure("offline");
    return came;
  }

  /** What the user answered when Telegram asked whether the bot may write to them. */
  async setCanWrite(canWrite: boolean): Promise<void> {
    this.#set({ me: { ...this.state.me, canWrite } });
    await this.#api("me_save", { canWrite });
    await this.#sendReminders();
  }

  /** The name friends see, in splits and in the bot's messages. Empty: the one from Telegram again. */
  async rename(name: string): Promise<void> {
    const { name: now, named } = await this.#api("me_save", { name });
    this.#set({ me: { ...this.state.me, name: now, named } });
  }

  /**
   * Where friends can pay the user: a few lines everyone they split with sees next to their name. Empty takes it away.
   * `checked` alone says that what is there is still right: the app asks when a friend adds them to a split, see screens/Details.tsx.
   */
  async saveDetails(change: { details: string } | { checked: true }): Promise<void> {
    const paid = await this.#api("details_save", change);
    const me = { ...this.state.me, ...paid };
    this.#heard(me);
    this.#set({ me });
  }

  /** Keeps where to pay the user on this device as well, when it is not what was kept. */
  #heard(me: State["me"]): void {
    const { details, detailsAt } = this.state.me;
    if (me.details !== details || me.detailsAt !== detailsAt) void this.#cache("me", { details: me.details, detailsAt: me.detailsAt }).catch(() => {});
  }

  /**
   * Deletes everything about the user: on the server, in their Telegram
   * cloud and on this device. The server goes first: that part is seen by
   * other people, and it happens in full or not at all. If the cloud then
   * can't be reached, this throws, and asking again finishes the job.
   */
  async deleteAccount(): Promise<void> {
    await this.#api("me_delete", { confirm: true });
    // What this device kept of the addresses that were watched, while the log still says which they were.
    for (const [key] of this.#book.log.list("w:")) await this.#services.local.set(`${this.state.me.id}.wallet.${key.slice(2)}`, "");
    await this.#book.erase();
    // What this device kept of the splits for a fast start, and that the user has been here before.
    await this.#services.local.set(`${this.state.me.id}.splits`, "");
    await this.#services.local.set(`${this.state.me.id}.welcomed`, "");
    await this.#services.local.set(`${this.state.me.id}.me`, "");
    await this.#services.local.set(`${this.state.me.id}.unsent`, "");
    // And what was left unfinished, see unfinished/keeper.ts.
    await this.#services.local.set(`${this.state.me.id}.unfinished`, "");
    this.#unsent = [];
    this.#splits = new Map();
    this.#people = [];
    this.#plans = [];
    this.#groups = [];
    this.#cursor = undefined;
    this.#details = new Map();
    this.#sentReminders = "";
    this.#set({
      gone: true, people: [], splits: [], plans: [], groups: [], debts: new Map(), unsent: new Map(), settings: DEFAULT_SETTINGS, categories: this.#book.categories(),
      expenses: [], repeats: [], bought: [], cloudUsed: 0, wallets: 0, welcomed: false,
    });
  }

  /** The user's own switch for the bot's messages. Files they ask for come either way. */
  async setMuted(muted: boolean): Promise<void> {
    const before = this.state.me.muted;
    this.#set({ me: { ...this.state.me, muted } });
    try {
      await this.#api("me_save", { muted });
    } catch (error) {
      this.#set({ me: { ...this.state.me, muted: before } });
      throw error;
    }
    // Reminders are messages too: the server forgets them, or learns them again.
    await this.#sendReminders();
  }

  // Personal

  /** Calls at the same time share one reading. */
  #refreshPersonal(): Promise<void> {
    return this.#reading ??= this.#readPersonal().finally(() => { this.#reading = null; });
  }

  /**
   * Makes sure that everything is here that was there `ms` ago: what the
   * user did on another device, and what others did. Resolves to whether it
   * is: without a connection it can't be known.
   */
  async fresh(ms: number): Promise<boolean> {
    const since = Date.now() - ms;
    await Promise.all([this.#readAt < since ? this.#refreshPersonal() : null, this.#newsAt < since ? this.#look(true) : null]);
    return this.#readAt >= since && this.#newsAt >= since;
  }

  async #readPersonal(): Promise<void> {
    this.#showPersonal();
    try {
      await this.#book.log.refresh();
      this.#readAt = Date.now();
      await this.#book.catchUp(seconds());
      await this.#services.quiet?.();
    } catch {
      // The cloud didn't answer: what this device remembers is on the screen.
    }
    this.#showPersonal();
  }

  #showPersonal(): void {
    const book = this.#book;
    const expenses = book.expenses();
    this.#set({
      settings: this.#settings(expenses), categories: book.categories(), expenses, repeats: book.repeats(), groups: this.#allGroups(this.state.people),
      cloudUsed: book.log.usage, wallets: [...book.log.list("w:")].length, personal: this.state.personal + 1,
    });
    void this.#sendReminders();
  }

  /** For the parts that come in files of their own (wallets/, exchange/, pay/). There once the app has started. */
  get desk(): Desk {
    const { local, fetch, quiet = async () => {}, wallets = [], files = [], shortcut = null, taken = () => {}, visit = null, site = globalThis.location?.origin ?? "", device } = this.#services;
    return {
      api: this.#api, log: this.#book.log, local: prefixed(local, `${this.state.me.id}.`), fetch, quiet, samples: wallets, files, shortcut, taken, visit, site,
      home: this.#likely, languages: device?.languages ?? [],
    };
  }

  /** Writes lines of the user's log that a part of the app keeps there on its own, and takes others away. */
  note(lines: Iterable<readonly [id: string, value: unknown]>, gone: Iterable<string> = []): Promise<void> {
    return this.#personal(async ({ log }) => { await Promise.all([log.put(lines), log.remove(gone)]); });
  }

  /**
   * Until the user picks a main currency, it is the one their splits are
   * in; with no splits, the one their own expenses are in; and for a
   * newcomer, the one of the country their device is in.
   */
  #settings(expenses: readonly Expense[] = this.state.expenses): Settings {
    const settings = this.#book.settings();
    if (this.#book.log.get<Partial<Settings>>("s:settings")?.currency) return settings;
    return { ...settings, currency: mostUsed(this.#splits.values()) ?? mostUsed(expenses) ?? this.#likely ?? settings.currency };
  }

  /** The currency this device suggests. Worked out once for each place it finds itself in: abroad that takes a moment. */
  async #whereabouts(): Promise<string | null> {
    const device = this.#services.device;
    if (!device) return null;
    const at = `${device.timeZone ?? ""} ${device.languages.join(",")}`;
    const kept = await this.#cached<{ at: string; currency: string | null }>("where");
    if (kept?.at === at) return kept.currency;
    const currency = likelyCurrency(device);
    void this.#cache("where", { at, currency }).catch(() => {});
    return currency;
  }

  /** The example of the first screen is not shown on this device again. */
  async welcome(): Promise<void> {
    if (this.state.welcomed) return;
    this.#set({ welcomed: true });
    await this.#cache("welcomed", true).catch(() => {});
  }

  /** The server gets texts and moments, never amounts, and only when they change. */
  async #sendReminders(): Promise<void> {
    if (this.state.gone) return;
    const { settings, expenses, repeats, categories, me } = this.state;
    const list = settings.remind && me.canWrite && !me.muted ? reminders(expenses, repeats, categories, seconds()) : [];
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

  saveExpense(...expenses: Expense[]): Promise<void> {
    return this.#personal((book) => book.save(...expenses));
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

  /** A new category, or new looks for one there is. */
  saveCategory(category: Category): Promise<void> {
    return this.#personal((book) => book.saveCategory(category));
  }

  /** Expenses of a deleted category stay, and count as "General". */
  deleteCategory(id: string): Promise<void> {
    return this.#personal((book) => book.deleteCategory(id));
  }

  // Files

  /**
   * Everything of the user's as one file, sent to their chat by the bot.
   * Throws `ApiFailure`: "cant_write" until they let the bot write to them.
   */
  async sendCopy(kind: "export" | "copy" = "export"): Promise<void> {
    const now = seconds();
    const name = `${kind === "copy" ? "non-bank-copy" : "non-bank"}-${dayStamp(now)}.json`;
    const { writeBackup } = await copies();
    await this.#api("file_send", { name, kind, file: writeBackup(await this.#backup(now)) });
    // One is in the chat now, whoever asked for it: the next comes a month from here.
    // The file was sent whatever becomes of this note; the cloud gets it with the next change.
    await this.saveSettings({ backupAt: now }).catch(() => {});
  }

  /** The user's spending as a table for a spreadsheet, sent the same way. `point`: what a fraction is written with there. */
  async sendTable(rows: readonly TableRow[], point: string): Promise<void> {
    const { toCsv } = await copies();
    await this.#api("file_send", { name: `non-bank-${dayStamp(seconds())}.csv`, kind: "export", file: toCsv(rows, point) });
  }

  /** What a copy holds: everything personal, and the splits with names, to read. */
  async #backup(now: number): Promise<Backup> {
    const { makeBackup } = await copies();
    const { me, people, splits, groups } = this.state;
    const names = new Map(people.map(({ id, name }) => [id, name]));
    names.set(me.id, me.name);
    const groupOf = new Map(groups.map(({ id, name }) => [id, name]));
    return makeBackup(this.#book, { id: me.id, name: me.name }, splits.map((split) => ({
      id: split.id, kind: split.kind, mode: split.mode, title: split.title, emoji: split.emoji, category: split.category, note: split.note,
      currency: split.currency, total: split.total, date: split.date,
      members: split.members.map(({ id, paid, owed }) => ({ id, name: names.get(id) ?? "", paid, owed })),
      ...(split.group && groupOf.has(split.group) && { group: groupOf.get(split.group)! }),
    })), now);
  }

  /** Brings back what a copy holds. Repeating expenses then add what came due since the copy was made. */
  async restore(backup: Backup): Promise<void> {
    const { restoreBackup } = await copies();
    await this.#personal(async (book) => {
      await restoreBackup(book, backup);
      await book.catchUp(seconds());
    }).then(() => this.#showPersonal());
    void this.#handOver();
  }

  /**
   * Personal expenses live only in the user's Telegram cloud. So that they
   * can be brought back if that is ever lost, a copy goes to the chat with
   * the bot once in thirty days: when the app is opened, as nothing new
   * appears while it is closed. The first one comes thirty days after there
   * is something to copy, not on the first day.
   */
  async #copy(): Promise<void> {
    const { settings, me, expenses, repeats, synced, trouble } = this.state;
    // Only with everything read anew: an old picture of this device is not a copy worth keeping.
    if (this.#copying || !this.#readAt || !synced || trouble !== null || this.state.gone) return;
    if (expenses.length + repeats.length === 0) return;
    const now = seconds();
    this.#copying = true;
    try {
      // The wait begins with the first expense, whether or not the bot may write yet.
      if (settings.backupAt === 0) await this.saveSettings({ backupAt: now });
      else if (settings.copies && me.canWrite && now - settings.backupAt >= COPY_DAYS * 86_400) await this.sendCopy("copy");
    } catch {
      // Not this time: the next opening tries again.
    } finally {
      this.#copying = false;
    }
  }

  /**
   * The cloud keeps a line for every change, and most of what changes is
   * changed again. Once enough of the lines are of the past, they are
   * cleared out, so that they never fill it: while the user does nothing,
   * as it writes the log anew.
   */
  async #tidy(): Promise<void> {
    if (!this.#readAt || this.state.gone || !this.#book.log.worthCompacting) return;
    await this.#services.quiet?.();
    // Not this time is no trouble: nothing is missing, and the next opening tries again.
    await this.#book.log.compact().catch(() => {});
    this.#set({ cloudUsed: this.#book.log.usage });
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
    await this.#afterwards(true);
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

  /**
   * The photos of a receipt the user sent to the bot's chat, by the id in
   * the button under its answer. Rejects when the button is too old, or
   * was somebody else's.
   */
  async photos(id: string): Promise<File[]> {
    const { photo } = this.#services;
    if (!photo) {
      // The server still has to know of it.
      await this.#api("photo_file", { id });
      return [];
    }
    const first = await photo(id, 0);
    const rest = await Promise.all(Array.from({ length: Math.min(first.count, MAX_PHOTOS) - 1 }, (_, i) => photo(id, i + 1)));
    return [first, ...rest].map(({ file }) => file);
  }

  scan(photos: readonly File[]): Promise<Scanned> {
    const { settings, categories } = this.state;
    return this.#services.scan(photos, { currency: settings.currency, categories });
  }

  get sample(): Scanned | undefined {
    return this.#services.sample;
  }

  get onShare(): Services["onShare"] {
    return this.#services.onShare;
  }
  get onStickers(): Services["stickers"] {
    return this.#services.stickers;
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
  splits: Sent[];
  /** Not in what older versions of the app kept. */
  plans?: Plan[];
  groups?: Group[];
  /** When people and plans were last asked for in full, in milliseconds. Not in what older versions kept: they ask at once. */
  fullAt?: number;
}

/** Several Telegram accounts may use the same phone. */
function prefixed(store: LocalStore, prefix: string): LocalStore {
  return { get: (key) => store.get(prefix + key), set: (key, value) => store.set(prefix + key, value), roomy: store.roomy };
}
