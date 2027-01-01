// The demo: the real server code on a database in the browser, a few people
// who use it, and the bot's messages shown on the page instead of Telegram.

import { type CloudStore, type LocalStore, linesTotal, mergeMembers, randomId, sameBooks } from "@nonbank/core";
import { type AskIndex, type Bot, type Platform, type TelegramUser, ApiError, BotError, Upload, call, debtsPicture, deliver, groupPicture, handleUpdate, hearPhone, hearShortcut, readAccess, splitPicture, talk } from "@nonbank/server";
import smallApp from "../../public/bot/app.png?inline";
import smallGroup from "../../public/bot/group.png?inline";
import night from "../../public/bot/night.png?inline";
import { type Api, ApiFailure, zone } from "../data/api.ts";
import { type Paid, type Scanned, type Services, Store } from "../data/store.ts";
import { spoken, t } from "../i18n/index.ts";
import { Emitter } from "../lib/emitter.ts";
import { placed, withMe } from "../lib/place.ts";
import { booksOf, closedBooks } from "../lib/simple.ts";
import { SAMPLE_WALLETS, demoFetch, demoIndex } from "./chain.ts";
import { type MemoryDb, memoryDatabase } from "./database.ts";
import { SAMPLE_FILES } from "./files.ts";
import { ASKED, RECEIPT, askedLines, evening, receiptLines } from "./receipt.ts";

/** What the scanner reads here, whatever the photo. */
const sample: Scanned = {
  store: RECEIPT.store, currency: RECEIPT.currency, category: null, total: linesTotal(receiptLines()), bought: evening(Date.now() / 1000), lines: receiptLines(),
};
/** The real scanner says what a receipt is, among the categories the user has: this one always reads a dinner. */
/**
 * The sample is "read" long enough to show what the wait looks like: a few seconds for whoever looks at the demo, and
 * `?scan=<ms>` says how long. A browser that is driven by a test doesn't wait unless it is told to.
 */
const READ_MS = ((): number => {
  // The unit tests build this world too, where there is no page: Node has a `navigator` of its own, and no `location`.
  if (typeof location === "undefined") return 0;
  const asked = Number(new URLSearchParams(location.search).get("scan"));
  return asked > 0 ? Math.min(asked, 120_000) : navigator.webdriver ? 0 : 6200;
})();
const sampleScan: Services["scan"] = async (_, { categories }) => {
  if (READ_MS > 0) await new Promise((resolve) => setTimeout(resolve, READ_MS));
  return { ...sample, category: categories.find(({ id }) => id === "food") ?? null };
};

/**
 * The model that says what an expense is by its name (packages/server's
 * guess.ts) is played here by a handful of words, and takes its time the
 * way a real one does. It is asked where the app's own words are silent
 * (lib/guess.ts): for what is called in another language, or by a name of
 * its own. It answers the way that one is asked to: with the number of a
 * category in the list it was given, or with 0.
 */
const MIND: readonly [words: RegExp, category: keyof typeof t.categories][] = [
  [/ужин|обед|завтрак|кофе|кафе|ресторан|борщ|хинкали|сырник|pekara|cena|almuerzo|paella|abendessen|frühstück|schnitzel|dîner|déjeuner|raclette|carbonara/i, "food"],
  [/продукты|магазин|молоко|mercado|leche|lebensmittel|milch|courses|lait/i, "groceries"],
  [/такси|метро|автобус|бензин|самокат|осаго|billete|patinete|fahrkarte|roller|essence|trottinette|scooter/i, "transport"],
  [/кино|театр|концерт|щелкунчик|квест|entradas|kino|escape/i, "entertainment"],
  [/аптека|врач|стоматолог|линзы|farmacia|lentillas|zahnarzt|brille|médecin|lunettes|glasses/i, "healthcare"],
  [/зарплата|аванс|nómina|gehalt|salaire/i, "salary"],
  [/подарок|валентинк|flower|regalo|geschenk|cadeau/i, "gift"],
];
const THINKS_MS = 1100;
const mind: NonNullable<Platform["think"]> = async (_, question) => {
  await wait(THINKS_MS);
  const [name = "", ...rest] = question.split("\n");
  const kind = MIND.find(([words]) => words.test(name))?.[1];
  // A model is sent the categories by the names the app shows them under.
  const line = kind && rest.find((listed) => /^\d+\. /.test(listed) && listed.replace(/^\d+\. /, "") === t.categories[kind]);
  return line ? String(Number.parseInt(line, 10)) : "0";
};

/**
 * What an iPhone tells of, one payment after another: what a shop is called
 * there and the sum, as the phone writes it. The third is the dinner whose
 * receipt is the sample to scan: whoever has it in the list already is asked
 * whether it is the same. The last is the gate of a station, which doesn't
 * say what a ride costs.
 */
const TOLD: readonly (readonly [shop: string, sum: string])[] = [
  ["PEKARA KOD BRANKE BEOGRAD", "RSD 385.00"],
  ["Flower Corner", "€18.90"],
  [RECEIPT.store, `€${(linesTotal(receiptLines()) / 100).toFixed(2)}`],
  ["City Metro", ""],
];

export type Who = "alex" | "boris" | "dan";

export const CAST = {
  alex: { id: 1001, first_name: "Alex", allows_write_to_pm: true },
  boris: { id: 1003, first_name: "Boris", username: "boris_in_the_demo", allows_write_to_pm: true },
  mila: { id: 1002, first_name: "Mila", username: "mila_in_the_demo", allows_write_to_pm: true },
  dan: { id: 1004, first_name: "Dan", allows_write_to_pm: true },
} satisfies Record<string, TelegramUser>;

export interface BotMessage {
  id: number;
  to: Who;
  /** Telegram HTML with only bold in it. */
  html: string;
  buttons: { text: string; url?: string; callback_data?: string }[];
  /** A document that came with the message. */
  file?: { name: string; type: string; text: string };
}

/** A message the bot has made ready for someone to send to a chat: a picture, a line under it and a button that opens the app. */
export interface ReadyMessage {
  text: string;
  button: string;
  /** Where the button leads. */
  url: string;
  /** An address to show the picture by. */
  picture: string;
}

/** One of the messages the bot offers in the field of a chat, once its name stands there: what the list says of it. `id` is that of the ready message. */
export interface Offer { id: string; title: string; about: string; small: string }

/** A message of the bot's as Telegram is told of it, as far as we use that (packages/server's share.ts). */
interface Prepared {
  title: string;
  description?: string;
  thumbnail_url?: string;
  input_message_content: { message_text: string; link_preview_options: { url: string } };
  reply_markup: { inline_keyboard: [[{ text: string; url: string }]] };
}
/** The pictures among the files of the app that the bot names by their address. */
const FILES: Record<string, string> = { "/app/bot/app.png": smallApp, "/app/bot/group.png": smallGroup, "/app/bot/night.png": night };
/** The pictures it draws, by the first letter of the path: the server's own code, asked as Telegram asks. */
const DRAWN = { d: debtsPicture, g: groupPicture, s: splitPicture };

/** After these, what stands in a group may be another thing for someone: who shared what, where a split stands, and who is in which group. */
const MOVES = /^(split_(save|delete|restore|claim|group)|settle_all|group_(create|change|leave|bring|join)|invite_accept|person_unlink|import_)/;

/** How long a request takes, so that the screens have to deal with it. */
const LATENCY_MS = 120;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A set of stickers at Telegram: what it is called, and its pictures as addresses to show them by. */
export interface StickerSet { title: string; pictures: string[] }

export class World {
  readonly messages = new Emitter<BotMessage>();
  /** Puts the world away: nothing that is still asked in it is answered. */
  readonly close: () => void;
  readonly #platform: Platform;
  readonly #bot: Bot;
  /** Milliseconds added to the clock while the past is being filled in. */
  #shift = 0;
  #quiet = true;
  /** How long a request takes. */
  latency = 0;
  /**
   * Mila comes into a group right after Boris has, where she was put into
   * it as he was. She has no phone on the page to do it from, and it takes
   * three who see a group for its debts to be put into fewer transfers:
   * the page says so (Stage.tsx), and so she comes along there.
   */
  together = false;
  #sent = 0;
  /** The index the server asks what happened at an address. */
  index: AskIndex = demoIndex;
  /** How many payments the iPhone has told of. */
  #told = 0;
  /** What the ready shortcut keeps on somebody's iPhone: the link it was given last. */
  readonly #phones = new Map<Who, string>();
  readonly #storage = new Map<Who, { cloud: CloudStore; phone: Map<string, string> }>();
  /** The payment forms the bot has made, by their links. */
  readonly #invoices = new Map<string, { stars: number; payload: string }>();
  /** What the bot said when it was asked once more before the Stars were taken. */
  #agreed = false;
  /** The messages left for sending, by their ids: what they say, and where their picture is. */
  readonly #ready = new Map<string, ReadyMessage>();
  /** What the bot has answered to its name in the field of a chat, by the question. */
  readonly #offers = new Map<string, Offer[]>();
  /** The sets of stickers the bot has made at Telegram, by their names. */
  readonly #sets = new Map<string, StickerSet>();

  private constructor(db: MemoryDb) {
    this.close = db.close;
    this.#platform = {
      db, now: () => Date.now() + this.#shift, random: (bytes) => crypto.getRandomValues(bytes), bot: "nonbank_bot", site: "https://non-bank.app",
      think: mind, transfers: (network, questions) => this.index(network, questions),
    };
    this.#bot = {
      owners: [],
      call: async (method, params) => {
        if ((method === "sendMessage" || method === "sendDocument") && !this.#quiet) this.#show(params);
        if (method === "createInvoiceLink") {
          const link = `https://t.me/$demo${this.#invoices.size + 1}`;
          const [price] = params.prices as { amount: number }[];
          this.#invoices.set(link, { stars: price?.amount ?? 0, payload: String(params.payload) });
          return link;
        }
        if (method === "answerPreCheckoutQuery") this.#agreed = params.ok === true;
        // A set of stickers is kept as Telegram keeps it: under its name, with the pictures that came along.
        if (method === "getStickerSet") {
          const set = this.#sets.get(String(params.name));
          if (!set) throw new BotError(400, "getStickerSet: Bad Request: STICKERSET_INVALID");
          return { name: params.name, title: set.title, stickers: set.pictures.map((_, at) => ({ file_id: `${String(params.name)}#${at}` })) };
        }
        if (method === "createNewStickerSet") {
          const pictures = (params.stickers as { sticker: string }[]).map(({ sticker }) => params[sticker.replace("attach://", "")]);
          this.#sets.set(String(params.name), {
            title: String(params.title),
            pictures: pictures.map((file) => (file instanceof Upload && typeof file.body !== "string" ? pngLink(file.body) : "")),
          });
        }
        if (method === "savePreparedInlineMessage") return { id: this.#keep(params.result as Prepared) };
        if (method === "answerInlineQuery") {
          this.#offers.set(String(params.inline_query_id), (params.results as Prepared[]).map((each) => (
            { id: this.#keep(each), title: each.title, about: each.description ?? "", small: FILES[new URL(each.thumbnail_url!).pathname]! })));
        }
        return true;
      },
    };
  }

  static async create(fill?: (world: World) => Promise<void>): Promise<World> {
    const world = new World(await memoryDatabase());
    await fill?.(world);
    await world.#tell();
    // All that was written about the past was read long ago.
    await world.#deliver(1000);
    world.#shift = 0;
    world.#quiet = false;
    world.latency = LATENCY_MS;
    return world;
  }

  /** Runs `act` as if it were that many days ago. */
  async ago<T>(days: number, act: () => Promise<T>): Promise<T> {
    this.#shift = -Math.round(days * 86_400_000);
    const came = await act();
    this.#shift = 0;
    return came;
  }

  api(user: TelegramUser): Api {
    return async (method, input = {}) => {
      if (this.latency > 0) await wait(this.latency);
      try {
        // Through JSON, as over the network: neither side can change the other's objects. With the language the app is in and the time
        // zone of the device, as the real one sends them.
        const result = await call(this.#platform, { ...user, language_code: spoken(), zone: zone() }, method, JSON.parse(JSON.stringify(input)), this.#bot);
        if (method === "group_join" && user.id === CAST.boris.id && this.together) await this.#follow(input.token);
        // While the past is filled in, nobody looks: all of it is said once, at the end.
        if (MOVES.test(method) && !this.#quiet) await this.#tell(user.id);
        if (method !== "sync" && !this.#quiet) void this.#deliver();
        return JSON.parse(JSON.stringify(result)) as never;
      } catch (error) {
        if (error instanceof ApiError) throw new ApiFailure(error.code, error.detail);
        throw error;
      }
    };
  }

  /** The app of one person. `scan` replaces the scanner that always reads the sample, `pay` the payment form that is paid as soon as it is shown. */
  store(who: Who, { scan = sampleScan, pay = (link) => this.pay(who, link), ...stage }: Pick<Services, "onShare" | "device" | "pay" | "quiet" | "shortcut" | "stickers" | "taken" | "visit"> & Partial<Pick<Services, "scan">> = {}): Store {
    const { cloud, local } = this.storage(who);
    return new Store({ api: this.api(CAST[who]), user: CAST[who], cloud, local, fetch: demoFetch, wallets: SAMPLE_WALLETS, files: SAMPLE_FILES, scan, sample, pay, site: this.#platform.site, ...stage });
  }

  /** Mila comes into the group of a link as Boris has, if she was put into it and is not there yet. */
  async #follow(token: unknown): Promise<void> {
    const named = await this.#platform.db.get(
      "SELECT 1 FROM invites i JOIN group_people gp ON gp.group_id = i.group_id WHERE i.token = :token AND gp.user_id = :mila AND gp.joined = 0",
      { token: String(token), mila: CAST.mila.id },
    );
    if (named) await this.#ask(CAST.mila)("group_join", { token: String(token) });
  }

  /** The server as somebody's app asks it, with nothing of what the page does around that: no wait, and no messages. */
  #ask(user: TelegramUser): Api {
    return async (method, input = {}) => (await call(this.#platform, { ...user, language_code: spoken(), zone: zone() }, method, input, this.#bot)) as never;
  }

  /**
   * The apps of the others say what stands in the groups whose debts are
   * simplified, as each of them would with its next look (lib/simple.ts).
   * On the page one app is open at a time, and Mila has none at all: the
   * plan of a group would know one side of every debt without this. `but`:
   * whose app has just done something, and says it itself.
   */
  async #tell(but = 0): Promise<void> {
    for (const user of Object.values(CAST)) {
      if (user.id === but) continue;
      const there = await this.#platform.db.get(
        "SELECT 1 FROM group_people gp JOIN groups g ON g.id = gp.group_id WHERE gp.user_id = :user AND gp.joined = 1 AND g.simple = 1 LIMIT 1", { user: user.id });
      if (!there) continue;
      const ask = this.#ask(user);
      const me = `u${user.id}`;
      let page = await ask("sync");
      const sent = [...page.splits];
      while (page.more) sent.push(...(page = await ask("sync", { cursor: page.cursor })).splits);
      // As their app would have them: everyone under the id they have now, and every split in the group it stands in for them (store.ts).
      const groups = page.groups ?? [];
      const current = new Map((page.people ?? []).flatMap(({ id, aliases }) => aliases.map((alias) => [alias, id])));
      const rules = withMe(groups, me);
      const splits = sent.map((split) => placed({ ...split, members: mergeMembers(split.members, (id) => current.get(id) ?? id) }, rules, me));
      const closed = closedBooks(splits, me, groups);
      for (const group of groups) {
        if (!group.plan) continue;
        const books = booksOf(group, splits, me, closed.get(group.id));
        if (!sameBooks(books, group.plan.books)) await ask("group_books", { id: group.id, ...books });
      }
    }
  }

  /** What somebody reads who was given a link to a user's expenses: the user's AI, say. */
  async read(url: string): Promise<string> {
    if (this.latency > 0) await wait(this.latency);
    const { pathname, searchParams } = new URL(url);
    const [, secret = "", path = ""] = /^\/api\/([^/.]*)(.*)$/.exec(pathname) ?? [];
    return (await readAccess(this.#platform, { secret, path, query: Object.fromEntries(searchParams), lang: spoken() })).body;
  }

  /** An AI service connects by such a link, under the name it goes by: as Claude does once its window is confirmed. */
  async connect(url: string, name: string): Promise<void> {
    if (this.latency > 0) await wait(this.latency);
    const [, secret = ""] = /\/api\/([^/.]*)\/mcp/.exec(url) ?? [];
    const { status } = await talk(this.#platform, secret, {
      body: { jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name, version: "1" } } }, version: null, method: null, name: null,
    });
    if (status !== 200) throw new Error(`the service was answered: ${status}`);
  }

  /** The set of stickers a link of Telegram's opens, as the bot made it. Null for a link that isn't one to a set of its making. */
  stickers(link: string): StickerSet | null {
    return this.#sets.get(link.replace("https://t.me/addstickers/", "")) ?? null;
  }

  /** How many Stars a payment form of the bot's asks for. Null for a link that isn't one of its forms. */
  invoice(link: string): number | null {
    return this.#invoices.get(link)?.stars ?? null;
  }

  /**
   * What Telegram does once someone says yes in its payment form: it asks
   * the bot once more, and tells it when the Stars are taken.
   */
  async pay(who: Who, link: string): Promise<Paid> {
    const invoice = this.#invoices.get(link);
    if (!invoice) return "failed";
    const from = CAST[who];
    const about = { currency: "XTR", total_amount: invoice.stars, invoice_payload: invoice.payload };
    this.#agreed = false;
    await this.#speak();
    await handleUpdate(this.#platform, this.#bot, { pre_checkout_query: { id: this.newId(), from, ...about } });
    if (!this.#agreed) return "failed";
    await handleUpdate(this.#platform, this.#bot, {
      message: { message_id: Date.now() % 1_000_000, from, chat: { id: from.id, type: "private" }, successful_payment: { ...about, telegram_payment_charge_id: `demo-${this.newId()}` } },
    });
    return "paid";
  }

  #keep({ input_message_content: says, reply_markup: { inline_keyboard: [[button]] } }: Prepared): string {
    const id = `demo${this.#ready.size + 1}`;
    this.#ready.set(id, { text: says.message_text, button: button.text, url: button.url, picture: says.link_preview_options.url });
    return id;
  }

  /** What a message the bot left for sending looks like in the chat, with its picture drawn as the server draws it when Telegram asks. */
  async ready(id: string): Promise<ReadyMessage | null> {
    const message = this.#ready.get(id);
    if (!message) return null;
    const { pathname } = new URL(message.picture);
    const [, kind, token = ""] = pathname.split("/");
    return { ...message, picture: FILES[pathname] ?? pngLink(await DRAWN[kind as keyof typeof DRAWN](this.#platform, token)) };
  }

  /** What the bot offers when someone types its name in the field of a chat, and `typed` after it. */
  async offers(who: Who, typed: string): Promise<Offer[]> {
    const id = this.newId();
    await this.#speak();
    await handleUpdate(this.#platform, this.#bot, { inline_query: { id, from: { ...CAST[who], language_code: spoken() }, query: typed } });
    const offers = this.#offers.get(id) ?? [];
    this.#offers.delete(id);
    return offers;
  }

  storage(who: Who): { cloud: CloudStore; local: LocalStore } {
    let storage = this.#storage.get(who);
    if (!storage) this.#storage.set(who, (storage = { cloud: memoryCloud(), phone: new Map() }));
    const { cloud, phone } = storage;
    return { cloud, local: { get: async (key) => phone.get(key) ?? null, set: async (key, value) => void phone.set(key, value), roomy: true } };
  }

  /** Their app was closed. The next one finds on the phone what is there now: whatever the closed one still does, it does for nobody. */
  closed(who: Who): void {
    const storage = this.#storage.get(who);
    if (storage) storage.phone = new Map(storage.phone);
  }

  /** Someone pressed a button under the bot's message. */
  async press(who: Who, data: string): Promise<void> {
    await this.#speak();
    await handleUpdate(this.#platform, this.#bot, { callback_query: { id: "1", from: CAST[who], data } });
    await this.#deliver();
  }

  /** Their iPhone tells of a payment, the next one of a few, as if they had set that up themselves in Apple's Shortcuts. With two empty words it is a run by hand. */
  async payByPhone(who: Who, [shop, sum] = TOLD[this.#told++ % TOLD.length]!): Promise<void> {
    await this.#speak();
    const link = await this.api(CAST[who])("pay_link", { set: "on" });
    await hearPhone(this.#platform, link!.url.slice(link!.url.lastIndexOf("/") + 1), [["shop", shop], ["sum", sum]]);
    await this.#deliver();
  }

  /**
   * The shortcut that is given along ready-made is run by hand on somebody's
   * iPhone. Gives the link that this opens: to the app, with what the phone
   * goes by. That phone keeps it, and is known by it the next time.
   */
  async runShortcut(who: Who): Promise<string> {
    const answer = await hearShortcut(this.#platform, [["me", this.#phones.get(who) ?? ""], ["shop", ""], ["sum", ""]]);
    if (typeof answer !== "object") throw new Error(`the shortcut was answered: ${answer}`);
    this.#phones.set(who, answer.open);
    return answer.open;
  }

  /**
   * A friend read a receipt and leaves it to everyone in it to tick their
   * own: the bot asks whoever looks. Dan, who may not be here yet, looks on
   * as Alex. The third of them has ticked already, so that it waits for
   * one person, and is shared out by that person's ticks.
   */
  async askToTick(who: Who): Promise<void> {
    await this.#speak();
    const asked = who === "boris" ? "boris" : "alex";
    const reader = asked === "alex" ? "boris" : "alex";
    const [me, them, third] = [`u${CAST[asked].id}`, `u${CAST[reader].id}`, `u${CAST.mila.id}`];
    const lines = askedLines(them, third);
    const total = linesTotal(lines);
    const now = Math.floor(this.#platform.now() / 1000);
    // The bot writes of it as of anything that is saved: see `api`.
    await this.api(CAST[reader])("split_save", {
      id: this.newId(), base: 0,
      split: {
        kind: "expense", mode: "items", title: ASKED.store, emoji: "🍣", category: "food", note: "", currency: ASKED.currency, total, date: now, bought: evening(now),
        members: [them, me, third].map((id) => ({ id, paid: id === them ? total : 0, owed: id === them ? total : 0 })),
        lines, waiting: { todo: [me] },
      },
    });
  }

  /** Someone sends the bot a photo of a receipt: it answers with a button that opens the app on it. */
  async sendPhoto(who: Who): Promise<void> {
    const { id } = CAST[who];
    await this.#speak();
    await handleUpdate(this.#platform, this.#bot, {
      message: { message_id: Date.now() % 1_000_000, from: CAST[who], chat: { id, type: "private" }, photo: [{ file_id: `demo-${this.newId()}`, file_size: 150_000 }] },
    });
  }

  /**
   * The bot writes to everyone in the language their own app is in. On this
   * page there is one app, looked at through the eyes of each of them in
   * turn (Stage.tsx), so the language it is in is the language of all.
   */
  async #speak(): Promise<void> {
    await this.#platform.db.run("UPDATE users SET lang = :lang WHERE lang <> :lang", { lang: spoken() });
  }

  /** The real bot waits for quick edits to end; here messages come at once. */
  async #deliver(limit?: number): Promise<void> {
    await this.#speak();
    await deliver({ ...this.#platform, now: () => this.#platform.now() + 60_000 }, this.#bot, limit);
  }

  #show(params: Record<string, unknown>): void {
    const who = (Object.keys(CAST) as (keyof typeof CAST)[]).find((name) => CAST[name].id === params.chat_id);
    if (!who || who === "mila") return;
    const markup = params.reply_markup as { inline_keyboard: BotMessage["buttons"][] } | undefined;
    const { document } = params;
    this.messages.emit({
      id: ++this.#sent, to: who, html: String(params.text ?? params.caption ?? ""), buttons: markup?.inline_keyboard.flat() ?? [],
      ...(document instanceof Upload ? { file: { name: document.name, type: document.type, text: String(document.body) } } : {}),
    });
  }

  newId(): string {
    return randomId(16, this.#platform.random);
  }
}

/** A picture of the server's as an address to show it by. */
function pngLink(png: Uint8Array): string {
  return `data:image/png;base64,${btoa(Array.from(png, (byte) => String.fromCharCode(byte)).join(""))}`;
}

function memoryCloud(): CloudStore {
  const items = new Map<string, string>();
  return {
    keys: async () => [...items.keys()],
    get: async (keys) => Object.fromEntries(keys.map((key) => [key, items.get(key) ?? ""])),
    set: async (key, value) => void items.set(key, value),
    remove: async (keys) => keys.forEach((key) => items.delete(key)),
  };
}
