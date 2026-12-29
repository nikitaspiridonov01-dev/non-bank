import { randomId } from "../../core/src/index.ts";
import type { Bot } from "./bot.ts";
import type { Db, Statement } from "./db.ts";
import type { AskIndex } from "./wallets.ts";

/** The person calling, as Telegram vouches for them. */
export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  /** Without the @. Not everyone has one. */
  username?: string;
  language_code?: string;
  allows_write_to_pm?: boolean;
  /** Not from Telegram: the time zone of the phone, "Europe/Belgrade", as the app says it. */
  zone?: string;
}

export interface Platform {
  db: Db;
  /** Milliseconds since 1970. */
  now: () => number;
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array;
  /** The bot's username without the @, for links to the app. */
  bot: string;
  /**
   * The short name the app has at that bot, for a link of its own: whoever
   * owns the bot gives it one in BotFather (/newapp), and a picture with it.
   * Without one there are only the bot's links.
   */
  app?: string | undefined;
  /** Where the web pages are, like "https://non-bank.app"; empty when there are none. */
  site: string;
  /**
   * How many more times this run may ask the database. A host that limits
   * them per run says so (Cloudflare's free plan: fifty), and the bot leaves
   * the rest of its work for the next run. Without it there is no limit.
   */
  room?: () => number;
  /**
   * A model that answers a question in a few words, for what the app can't
   * work out by itself (see guess.ts). Without it nothing is guessed.
   */
  think?: (system: string, question: string) => Promise<string>;
  /**
   * The index of transfers of the networks that tell them only to those with
   * a key (see wallets.ts). Without it what happened there is told to nobody.
   */
  transfers?: AskIndex;
  /**
   * More lines for the owners' /stats, in Telegram's HTML: what only the host
   * knows of how it is doing, like which models read receipts today.
   */
  health?: () => Promise<readonly string[]>;
}

/** See `Platform.room`. */
export const roomOf = (platform: Pick<Platform, "room">): number => platform.room?.() ?? Number.POSITIVE_INFINITY;

/** A split in a browser, for someone without Telegram. */
export function webLink(site: string, token: string): string {
  return `${site}/s/${token}`;
}

/** Everything shared with one friend, in a browser. */
export function debtsLink(site: string, token: string): string {
  return `${site}/d/${token}`;
}

/** A group, by a link to it. There is nothing to read there: only the picture that goes with the link. */
export function groupLink(site: string, token: string): string {
  return `${site}/g/${token}`;
}

/** Where a user's phone sends its payments with Apple Pay (purchases.ts). */
export function phoneLink(site: string, token: string): string {
  return `${site}/pay/${token}`;
}

/** The picture the page of a link is shown with where links are shown with one (cards.ts). It changes its address with what is on it: a messenger keeps what it was given once. */
export function pictureLink(page: string, version: number): string {
  return `${page}/card.png?v=${version}`;
}

/** The day `ms` is in, as the counts of events have it: by UTC. */
export const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Counts an event of the day `ms` is in. */
export function countEvent(ms: number, event: string, n = 1): Statement {
  return {
    sql: `INSERT INTO stats (day, event, n) VALUES (:day, :event, :n)
          ON CONFLICT (day, event) DO UPDATE SET n = n + excluded.n`,
    params: { day: dayOf(ms), event, n },
  };
}

/** Opens the Mini App, at a place if one is given. */
export function appLink(bot: string, start = "home"): string {
  return `https://t.me/${bot}?startapp=${encodeURIComponent(start)}`;
}

/** The app by a link that goes to a chat on its own: with the picture it was given there, or with the avatar of the bot, where it has no link of its own. */
export function ownLink({ bot, app }: Pick<Platform, "bot" | "app">): string {
  return app ? `https://t.me/${bot}/${app}` : appLink(bot);
}

/** One request: who is asking, when, and the way to the database. */
export class Context {
  /** What it runs on: for something that is asked by nobody in particular as well (access/). */
  readonly platform: Platform;
  readonly db: Db;
  readonly user: TelegramUser;
  /** This user's id among a split's members. */
  readonly me: string;
  /** Milliseconds; the same throughout the request. */
  readonly ms: number;
  readonly now: number;
  readonly bot: string;
  readonly site: string;
  /** What friends see them as: the name from Telegram, or the one they chose; set by `visit`. */
  name = "";
  /** They chose that name themselves; set by `visit`. */
  named = false;
  /** The language they are written to in, as its code; set by `visit`. See words.ts. */
  lang = "en";
  /** Whether Telegram lets the bot write to them; set by `visit`. */
  canWrite = false;
  /** They turned the bot's messages off themselves; set by `visit`. A file they ask for still comes. */
  muted = false;
  /** Where to pay them, in their own words, and when they last said it is right, in seconds; set by `visit`. Empty and 0: they wrote nothing. */
  details = "";
  detailsAt = 0;
  /** When a group they see was last changed, its name or its people, in milliseconds; set by `visit`. 0: they see none. */
  groupsAt = 0;
  /** Payments of their phone that the app hasn't taken yet: how many; set by `visit`. */
  purchases = 0;
  /** For what can't wait in the database for its turn: a file with the user's data, a message they are about to send to a friend. */
  readonly telegram: Bot | null;
  /** See `Platform.think`. */
  readonly think: Platform["think"];
  /** See `Platform.transfers`. */
  readonly transfers: Platform["transfers"];
  readonly #random: Platform["random"];

  constructor(platform: Platform, user: TelegramUser, telegram: Bot | null = null) {
    this.platform = platform;
    this.db = platform.db;
    this.user = user;
    this.telegram = telegram;
    this.me = userPerson(user.id);
    this.ms = platform.now();
    this.now = Math.floor(this.ms / 1000);
    this.bot = platform.bot;
    this.site = platform.site;
    this.think = platform.think;
    this.transfers = platform.transfers;
    this.#random = platform.random;
  }

  newId(length = 16): string {
    return randomId(length, this.#random);
  }

  /** Counts an event of the day. */
  count(event: string, n = 1): Statement {
    return countEvent(this.ms, event, n);
  }

  /** True at most once in `seconds` for the same key. */
  async once(key: string, seconds: number): Promise<boolean> {
    const changed = await this.db.run(
      `INSERT INTO limits (key, until) VALUES (:key, :until)
       ON CONFLICT (key) DO UPDATE SET until = excluded.until WHERE limits.until <= :now`,
      { key, until: this.now + seconds, now: this.now },
    );
    return changed > 0;
  }

  /**
   * True while the key is asked for no more often than once in `seconds` on
   * the whole, with up to `burst` in a row: what was not asked for is saved
   * up, as far as that many.
   */
  async paced(key: string, seconds: number, burst: number): Promise<boolean> {
    const changed = await this.db.run(
      `INSERT INTO limits (key, until) VALUES (:key, :now + :seconds)
       ON CONFLICT (key) DO UPDATE SET until = MAX(limits.until, :now) + :seconds WHERE limits.until <= :now + :room`,
      { key, now: this.now, seconds, room: (burst - 1) * seconds },
    );
    return changed > 0;
  }
}

/** The name Telegram has for someone, as we show it to their friends. */
export function telegramName(user: TelegramUser): string {
  return [user.first_name, user.last_name].filter(Boolean).join(" ").trim().slice(0, 64) || "Someone";
}

/** The name of a time zone, or null for what isn't one here. */
export function zoneNamed(name: string): string | null {
  if (name.length > 64) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return name;
  } catch {
    return null;
  }
}

/** Their @username as Telegram gives it, or null: for none, and for anything that is not one. It ends up in a link. */
export function telegramUsername(user: TelegramUser): string | null {
  return typeof user.username === "string" && /^[A-Za-z0-9_]{4,32}$/.test(user.username) ? user.username : null;
}

export function userPerson(id: number): string {
  return `u${id}`;
}

/** The Telegram id inside "u123", or null for people without an account. */
export function personUser(person: string): number | null {
  return /^u[1-9]\d{0,15}$/.test(person) ? Number(person.slice(1)) : null;
}
