import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { type Method, type Result, type Bot, BotError, type Db, type Platform, type TelegramUser, Upload, call, deliver, handleUpdate, type Update } from "../src/index.ts";

const SCHEMA = ["0010_miniapp", "0011_miniapp_muted", "0012_miniapp_named", "0013_miniapp_plans", "0014_miniapp_photos"]
  .map((name) => readFileSync(new URL(`../../../backend/migrations/${name}.sql`, import.meta.url), "utf8")).join("\n");

export interface Sent { to: number; text: string; buttons: { text: string; url?: string; callback_data?: string }[]; /** The message it answers. */ replyTo?: number }
export interface SentFile { to: number; name: string; type: string; text: string; caption: string }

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
  /** Makes the bot fail the next time: an error to throw. */
  refuse: BotError | null = null;
  /** Without transactions, like Telegram Serverless; stops after this many statements. */
  stopBatchAfter: number | null = null;

  readonly db: Db;
  readonly platform: Platform;
  readonly bot: Bot;

  constructor() {
    this.sqlite.exec(SCHEMA);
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
    this.platform = { db: this.db, now: () => this.ms, random: (bytes) => crypto.getRandomValues(bytes), bot: "test_bot", site: "https://site.test" };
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
        if (method !== "sendMessage") return true;
        const markup = params.reply_markup as { inline_keyboard: Sent["buttons"][] } | undefined;
        const reply = (params.reply_parameters as { message_id: number } | undefined)?.message_id;
        this.sent.push({ to: params.chat_id as number, text: params.text as string, buttons: markup?.inline_keyboard.flat() ?? [], ...(reply === undefined ? {} : { replyTo: reply }) });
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

  call<M extends Method>(method: M, input: Record<string, unknown> = {}): Promise<Result<M>> {
    return call(this.world.platform, this.telegram, method, input, this.world.bot) as Promise<Result<M>>;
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
  async everything(): Promise<Result<"sync">> {
    let page = await this.call("sync");
    const all = page;
    while (page.more) {
      page = await this.call("sync", { cursor: page.cursor });
      all.splits.push(...page.splits);
      all.people = page.people;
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
