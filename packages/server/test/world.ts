import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { type AskIndex, type Method, type Result, type Bot, BotError, type Db, type Platform, type TelegramUser, Upload, call, deliver, handleUpdate, type Update } from "../src/index.ts";

/** What makes the Mini App's tables, step by step: the first nine steps are of the iPhone app. */
const MIGRATIONS = new URL("../../../backend/migrations/", import.meta.url);
const SCHEMA = readdirSync(MIGRATIONS).filter((name) => name >= "0010" && name.endsWith(".sql")).sort()
  .map((name) => readFileSync(new URL(name, MIGRATIONS), "utf8")).join("\n");

/** A sync in full: nothing in it is left out as unchanged. */
export type Full = Omit<Result<"sync">, "people" | "plans" | "groups">
  & { people: NonNullable<Result<"sync">["people"]>; plans: NonNullable<Result<"sync">["plans"]>; groups: NonNullable<Result<"sync">["groups"]> };

export interface Sent {
  to: number; text: string; buttons: { text: string; url?: string; callback_data?: string }[];
  /** The message it answers. */
  replyTo?: number;
  /** The address of the moving picture the text stands under. */
  picture?: string;
  /** It comes without a sound. */
  quiet?: true;
}
export interface SentFile { to: number; name: string; type: string; text: string; caption: string }
/** A set of stickers as Telegram keeps it: whose it is, what it is called, and the stickers as they came. */
export interface StickerSet { owner: number; title: string; stickers: { emoji: string[]; file: string; png: Uint8Array }[] }

/** A whole server in memory: database, clock, bot, and people who use it. */
export class World {
  readonly sqlite = new DatabaseSync(":memory:");
  ms = Date.UTC(2026, 11, 22, 12, 0, 0);
  queries = 0;
  sent: Sent[] = [];
  /** Documents the bot sent. */
  files: SentFile[] = [];
  /** Every call to the bot, by method. */
  calls: string[] = [];
  /** The button that opens the app in someone's chat with the bot, by the chat: what it says, and where it leads. */
  menus = new Map<number, readonly [text: string, url: string]>();
  /** Payment forms the bot asked Telegram for. */
  invoices: { title: string; payload: string; currency: string; token: unknown; stars: number }[] = [];
  /** Messages left with Telegram for someone to send: whose, what they say, the picture over it and the button under it. */
  prepared: { id: string; to: number; text: string; picture: string; button: { text: string; url: string } }[] = [];
  /** What the bot offers whoever types its name in a chat: the answer to each such question. */
  offered: { id: string; items: { title: string; about: string; text: string; picture: string; button: { text: string; url: string } }[] }[] = [];
  /** What the bot said when Telegram asked before taking the Stars. */
  checkouts: { id: string; ok: boolean; error?: string }[] = [];
  /** The sets of stickers Telegram has, by name. */
  sets = new Map<string, StickerSet>();
  /** Stickers the bot sent: to whom, which one of a set, and the buttons under it. */
  stickers: { to: number; file: string; buttons: Sent["buttons"] }[] = [];
  /** Makes the bot fail the next time: an error to throw. */
  refuse: BotError | null = null;
  /** Without transactions, like Telegram Serverless; stops after this many statements. */
  stopBatchAfter: number | null = null;
  /** The model of the host: what it is asked, and what it says. None unless a test gives one. */
  mind: ((system: string, question: string) => Promise<string>) | null = null;
  /** The index of transfers on the networks that want a key for it. None unless a test gives one. */
  index: AskIndex | null = null;

  readonly db: Db;
  readonly platform: Platform;
  readonly bot: Bot;

  constructor() {
    this.sqlite.exec(SCHEMA);
    const mind = () => this.mind ?? undefined;
    const index = () => this.index ?? undefined;
    const run = (sql: string, params: Record<string, string | number | null> = {}) => {
      this.queries += 1;
      // Databases refuse parameters a statement doesn't use, so tests do as well.
      return this.sqlite.prepare(sql).run(params);
    };
    this.db = {
      all: async (sql, params = {}) => { this.queries += 1; return this.sqlite.prepare(sql).all(params) as never; },
      get: async (sql, params = {}) => { this.queries += 1; return (this.sqlite.prepare(sql).get(params) ?? null) as never; },
      run: async (sql, params) => Number(run(sql, params).changes),
      batch: async (statements) => {
        if (this.stopBatchAfter !== null) {
          const until = this.stopBatchAfter;
          this.stopBatchAfter = null;
          statements.slice(0, until).forEach(({ sql, params }) => run(sql, params));
          throw new Error("stopped in the middle");
        }
        this.sqlite.exec("BEGIN");
        try {
          const counts = statements.map(({ sql, params }) => Number(run(sql, params).changes));
          this.sqlite.exec("COMMIT");
          return counts;
        } catch (error) {
          this.sqlite.exec("ROLLBACK");
          throw error;
        }
      },
    };
    this.platform = {
      db: this.db, now: () => this.ms, random: (bytes) => crypto.getRandomValues(bytes), bot: "test_bot", site: "https://site.test",
      // A host with no model has none; a test that wants one sets `mind`.
      get think() { return mind(); },
      get transfers() { return index(); },
    };
    this.bot = {
      owners: [1],
      call: async (method, params) => {
        this.calls.push(method);
        if (this.refuse) {
          const error = this.refuse;
          this.refuse = null;
          throw error;
        }
        if (method === "sendDocument") {
          const { name, type, body } = params.document as Upload;
          const text = typeof body === "string" ? body : new TextDecoder().decode(body);
          this.files.push({ to: params.chat_id as number, name, type, text, caption: params.caption as string });
          return { message_id: this.files.length };
        }
        if (method === "createInvoiceLink") {
          const [price] = params.prices as { amount: number }[];
          this.invoices.push({ title: params.title as string, payload: params.payload as string, currency: params.currency as string, token: params.provider_token, stars: price!.amount });
          return `https://t.me/$form${this.invoices.length}`;
        }
        const messageOf = (result: Record<string, any>) => {
          const { message_text: text, link_preview_options: shown } = result.input_message_content;
          // As Telegram has it: large, and over the text.
          if (shown.prefer_large_media !== true || shown.show_above_text !== true) throw new Error("a small picture");
          return { text: text as string, picture: shown.url as string, button: result.reply_markup.inline_keyboard[0][0] as { text: string; url: string } };
        };
        if (method === "savePreparedInlineMessage") {
          const { user_id, result } = params as { user_id: number; result: Record<string, any> };
          const id = `ready${this.prepared.length + 1}`;
          this.prepared.push({ id, to: user_id, ...messageOf(result) });
          return { id, expiration_date: this.now + 600 };
        }
        if (method === "answerInlineQuery") {
          const results = params.results as Record<string, any>[];
          // As Telegram has it: up to fifty of them, each under an id of its own of up to 64 bytes; and what is one user's own is shown to nobody else.
          if (results.length > 50 || new Set(results.map(({ id }) => id)).size < results.length || results.some(({ id }) => !id || id.length > 64)) throw new Error("bad results");
          if (params.is_personal !== true) throw new Error("shown to everyone");
          this.offered.push({ id: params.inline_query_id as string, items: results.map((result) => ({ title: result.title, about: result.description, ...messageOf(result) })) });
          return true;
        }
        if (method === "answerPreCheckoutQuery") {
          this.checkouts.push({ id: params.pre_checkout_query_id as string, ok: params.ok as boolean, ...(typeof params.error_message === "string" && { error: params.error_message }) });
          return true;
        }
        if (method === "getStickerSet") {
          const set = this.sets.get(params.name as string);
          if (!set) throw new BotError(400, "getStickerSet: Bad Request: STICKERSET_INVALID");
          return { name: params.name, title: set.title, stickers: set.stickers.map(({ emoji }, at) => ({ file_id: `${params.name}#${at}`, emoji: emoji[0] })) };
        }
        if (method === "createNewStickerSet") {
          const { user_id: owner, name, title, stickers } = params as { user_id: number; name: string; title: string; stickers: Record<string, any>[] };
          // As Telegram has it (core.telegram.org/bots/api#createnewstickerset): a name of letters, digits and single
          // underscores that begins with a letter and ends in the bot's own, a title, and from one to fifty stickers.
          if (!/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/i.test(name) || name.length > 64 || !name.toLowerCase().endsWith(`_by_${this.platform.bot}`)) throw new BotError(400, "createNewStickerSet: Bad Request: invalid sticker set name is specified");
          if (this.sets.has(name)) throw new BotError(400, "createNewStickerSet: Bad Request: sticker set name is already occupied");
          if (typeof owner !== "number" || title.length < 1 || title.length > 64 || stickers.length < 1 || stickers.length > 50) throw new Error("a bad set");
          this.sets.set(name, {
            owner, title,
            stickers: stickers.map(({ sticker, format, emoji_list: emoji }) => {
              // Each is a file that comes along with the call, under the name the list has for it.
              const file = params[String(sticker).replace(/^attach:\/\//, "")];
              if (!String(sticker).startsWith("attach://") || !(file instanceof Upload) || file.type !== "image/png" || typeof file.body === "string") throw new Error("a sticker without its file");
              if (format !== "static" || !Array.isArray(emoji) || emoji.length < 1 || emoji.length > 20) throw new Error("a bad sticker");
              return { emoji, file: file.name, png: file.body };
            }),
          });
          return true;
        }
        if (method === "sendSticker") {
          const markup = params.reply_markup as { inline_keyboard: Sent["buttons"][] } | undefined;
          this.stickers.push({ to: params.chat_id as number, file: params.sticker as string, buttons: markup?.inline_keyboard.flat() ?? [] });
          return { message_id: this.stickers.length };
        }
        if (method === "setChatMenuButton") {
          const { text, web_app } = params.menu_button as { text: string; web_app: { url: string } };
          this.menus.set(params.chat_id as number, [text, web_app.url]);
          return true;
        }
        if (method !== "sendMessage" && method !== "sendAnimation") return true;
        const markup = params.reply_markup as { inline_keyboard: Sent["buttons"][] } | undefined;
        const reply = (params.reply_parameters as { message_id: number } | undefined)?.message_id;
        this.sent.push({
          to: params.chat_id as number, text: (params.text ?? params.caption) as string, buttons: markup?.inline_keyboard.flat() ?? [],
          ...(reply === undefined ? {} : { replyTo: reply }), ...(typeof params.animation === "string" && { picture: params.animation }),
          ...(params.disable_notification === true && { quiet: true }),
        });
        return { message_id: this.sent.length };
      },
    };
  }

  wait(seconds: number): void {
    this.ms += seconds * 1000;
  }
  get now(): number {
    return Math.floor(this.ms / 1000);
  }

  user(id: number, first_name: string, more: Partial<TelegramUser> = {}): User {
    return new User(this, { id, first_name, allows_write_to_pm: true, ...more });
  }

  /** Lets the bot send everything that is due and returns the new messages. */
  async messages(): Promise<Sent[]> {
    this.sent = [];
    while ((await deliver(this.platform, this.bot)) > 0);
    return this.sent;
  }
  update(update: Update): Promise<void> {
    return handleUpdate(this.platform, this.bot, update);
  }
  rows<T = Record<string, unknown>>(sql: string): T[] {
    return this.sqlite.prepare(sql).all() as T[];
  }
}

export class User {
  readonly world: World;
  readonly telegram: TelegramUser;
  readonly id: string;
  constructor(world: World, telegram: TelegramUser) {
    this.world = world;
    this.telegram = telegram;
    this.id = `u${telegram.id}`;
  }

  /** A sync asked for in full has the people, the groups and the plans in it; the light one is `look`. */
  call(method: "sync", input?: Record<string, unknown>): Promise<Full>;
  call<M extends Method>(method: M, input?: Record<string, unknown>): Promise<Result<M>>;
  async call<M extends Method>(method: M, input: Record<string, unknown> = {}): Promise<Result<M>> {
    const result = (await call(this.world.platform, this.telegram, method, input, this.world.bot)) as Result<M>;
    if (method === "sync") sameAsByReadingAll(this.world, this.telegram.id, input, result as Result<"sync">);
    return result;
  }

  /** What the app asks every half a minute: only what is new since `cursor`. */
  look(cursor: string): Promise<Result<"sync">> {
    return this.call<"sync">("sync", { cursor, light: true }) as Promise<Result<"sync">>;
  }

  /** Adds a friend by name. */
  async add(name: string): Promise<string> {
    return (await this.call("person_save", { name })).id;
  }

  /** Saves a new split: people as [id, paid, share]. */
  async split(id: string, people: [string, number, number][], more: Record<string, unknown> = {}): Promise<string> {
    await this.call("split_save", { id, base: 0, split: splitOf(this.world, people, more) });
    return id;
  }

  /** Everything a fresh app would load. */
  async everything(): Promise<Full> {
    let page = await this.call("sync");
    const all = page;
    while (page.more) {
      page = await this.call("sync", { cursor: page.cursor });
      all.splits.push(...page.splits);
      all.people = page.people;
      all.groups = page.groups;
      all.cursor = page.cursor;
    }
    return all;
  }

  /** Opens an invite and says which name is theirs. */
  async join(token: string, name?: string): Promise<string> {
    const { people } = await this.call("invite_open", { token });
    const person = people.find((p) => p.name === name) ?? people[0];
    return (await this.call("invite_accept", { token, person: person?.id ?? "p00000000" })).split;
  }
}

export function splitOf(world: World, people: [string, number, number][], more: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: "expense", mode: "amounts", title: "Dinner", emoji: "🍕", category: "food", note: "", currency: "EUR",
    total: people.reduce((acc, [, paid]) => acc + paid, 0), date: world.now - 60,
    members: people.map(([id, paid, owed]) => ({ id, paid, owed })), ...more,
  };
}

/** The code of the error a call ends with. */
export async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "ok";
  } catch (error) {
    const { code: value, detail } = error as { code?: string; detail?: string };
    return value ? (detail ? `${value}: ${detail}` : value) : String(error);
  }
}

/**
 * Every sync of every test is checked against the plain way to answer it:
 * reading all of the user's splits and keeping the ones that changed. The
 * server finds them by an index over the rows of the people in a split,
 * which is right only as long as every change of a split stamps those rows.
 *
 * One difference is meant: someone who is out of a split is told so once,
 * and not again each time the split changes after they left.
 */
function sameAsByReadingAll(world: World, user: number, input: Record<string, unknown>, result: Result<"sync">): void {
  const match = typeof input.cursor === "string" ? /^(\d{1,15})(?:\.([0-9A-Za-z-]{8,64}))?$/.exec(input.cursor) : null;
  const [since, after] = !match ? [0, ""] : match[2] ? [Number(match[1]), match[2]] : [Math.max(Number(match[1]) - 5000, 0), "~"];
  const all = world.sqlite.prepare(
    `SELECT s.id, s.version, s.deleted_at, mine.gone, mine.changed_at AS seen, max(s.changed_at, mine.changed_at) AS changed
       FROM (SELECT split_id, min(gone) AS gone, max(changed_at) AS changed_at FROM split_people WHERE user_id = :user GROUP BY split_id) mine
       JOIN splits s ON s.id = mine.split_id
      WHERE max(s.changed_at, mine.changed_at) > :since OR (max(s.changed_at, mine.changed_at) = :since AND s.id > :after)
      ORDER BY changed, s.id`,
  ).all({ user, since, after }) as { id: string; version: number; deleted_at: number | null; gone: number; seen: number }[];
  // A page that is cut short may be cut at another place: nothing to compare.
  if (all.length >= 200) return;
  const there = all.filter((row) => row.gone === 0 && row.deleted_at === null).map((row) => `${row.id} v${row.version}`);
  const got = result.splits.map((split) => `${split.id} v${split.version}`);
  if (JSON.stringify(got) !== JSON.stringify(there)) {
    throw new Error(`sync for ${user} since ${since}: by the index ${JSON.stringify(got)}, by reading all ${JSON.stringify(there)}`);
  }
  if (input.cursor === undefined) return;
  const gone = all.filter((row) => row.gone === 1 || row.deleted_at !== null);
  const told = new Set(result.gone);
  const extra = result.gone.filter((id) => !gone.some((row) => row.id === id));
  // Left before `since`, and nothing about their own part in it has changed after: they know already.
  const missing = gone.filter((row) => !told.has(row.id) && !(row.gone === 1 && row.seen < since));
  if (extra.length > 0 || missing.length > 0) {
    throw new Error(`sync for ${user} since ${since}: gone by the index ${JSON.stringify(result.gone)}, by reading all ${JSON.stringify(gone.map((row) => row.id))}`);
  }
}
