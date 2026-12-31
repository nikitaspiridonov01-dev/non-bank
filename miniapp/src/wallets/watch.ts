// The addresses the user watches, kept up to date: what their log says
// about them, what this device remembers of each, and what the networks'
// indexes tell when they are asked, some of them by our server. Screens
// read one picture of it all, and are told when it changes.
//
// Nothing of what happened at an address is written to the user's log: it
// can be asked for again at any time, and would fill the log. What is
// written is only what the user said: which addresses to watch, who is
// behind another address, and what a transfer was.
//
// An index tells the latest at once and the rest a page at a time. The
// latest are asked for whenever a wallet is looked at; what came before is
// read on in the background, page by page, to the first thing that ever
// happened at the address, and kept on the device (vault.ts), so that it
// is read once. When more has happened since the last look than an index
// tells at once, what is missing in between is read first.

import { GENERAL, categoryOf } from "@nonbank/core";
import {
  type Ask, AskError, type AskServer, type Family, type Holding, KNOWN_KEY, type Known, MARK_KEY, type Mark, type Move, type Network, NoWayBack, type Page, type Reach,
  type Shown, type Used, WALLET_KEY, type Wallet,
  alike, decodeKnown, decodeMark, decodeWallet, encodeKnown, encodeMark, encodeWallet, inBooks, listOf, listed, look, lookBack, marksAnything, mergeMoves, networkOf,
  saysAnything, touches, walletId, withEarlier,
} from "@nonbank/core/chains";
import type { Desk, Store } from "../data/store.ts";
import { Emitter } from "../lib/emitter.ts";
import type { Entry, Item } from "../lib/feed.ts";
import { type Room, roomOf } from "./vault.ts";
import { titleOf } from "./words.ts";

/**
 * What is here of the time before the latest transfers:
 * - "reading": it is being fetched, page by page;
 * - "late": it would be, but no index has answered for a while;
 * - "short": an index doesn't tell what came before what is here (`cut` says which);
 * - "most": there is more than this device keeps of one wallet;
 * - "whole": everything that ever happened at the address is here;
 * - "none": nothing was told of what happened yet, so nothing can be said.
 */
export type Earlier = "reading" | "late" | "short" | "most" | "whole" | "none";

/** A wallet as it is known now. */
export interface Seen {
  wallet: Wallet;
  /** When an index last answered about it, in milliseconds. 0: never, and then there is nothing to show of it yet. */
  at: number;
  /** It is being asked about. */
  busy: boolean;
  /** The last time it was asked about, no index answered. */
  failed: boolean;
  holdings: Holding[];
  /** Networks that told what is held and not what happened. */
  silent: Network[];
  /** Networks where nobody can ask what happened. */
  unread: Network[];
  earlier: Earlier;
  /** Networks whose index doesn't tell what came before what is here. */
  cut: Network[];
  /** As many of the latest moves as this device keeps of one wallet. */
  most: number;
}

export interface Picture {
  /** In the order they were added in. */
  wallets: Seen[];
  /** Everything that happened at any of them, as it stands in the user's books: newest first. */
  moves: Shown[];
  byId: ReadonlyMap<string, Shown>;
  /** Every address of the user's own: the watched ones, and those they said are theirs. */
  own: ReadonlySet<string>;
  known: ReadonlyMap<string, Known>;
  marks: ReadonlyMap<string, Mark>;
}

/** What goes into the list of everything that happened, and into what a month cost. */
export interface Feed {
  entries: Entry[];
  items: Item[];
}

interface Kept {
  at: number;
  holdings: Holding[];
  moves: Move[];
  silent: Network[];
  unread: Network[];
  /** What our server told last of each network that is for it to ask about, and of each place there that is told of apart. */
  told: Heard;
  /** How far back each list of the wallet has been read, by the list's name (see `Look.read` in the core). */
  back: Partial<Record<string, Back>>;
}

interface Back {
  /** When its latest were last told, in milliseconds. */
  at: number;
  /** What its source is asked for what comes before, and since when everything is here. With neither it was read to its beginning. */
  from?: string;
  since?: number;
  /** Its source doesn't tell what came before: it isn't asked again. */
  stuck?: true;
  /** More happened since the last look than was told at once: this is what is missing, from a place to go on from down to a moment in seconds. */
  gap?: { from: string; until: number };
}

/** Under a network's name, and under "network/account" (see `Used` in the core). */
type Heard = Partial<Record<string, {
  /** What the address held there, and how much it had sent, when that was told (see `Used` in the core). */
  state: string;
  /** In milliseconds. */
  at: number;
  /** Nothing had changed there since the time before: an index can be a little behind the node that tells what is held. */
  sure: boolean;
  /** That nobody can ask there was what it told. */
  unread: boolean;
}>>;

/** An index can be this far behind its network: what was told at a look is taken to be whole only up to this long before it. In seconds. */
const LAG_S = 3600;
/** A moment between two pages of what happened earlier, on top of what each index asks for. */
const PAGE_MS = 350;
/** No answer about an earlier page: it is asked again after this long, then twice as long, this many times. A look at the wallet starts that anew. */
const RETRY_MS = 20_000;
const RETRIES = 5;
/** As many pages back in one go: an address nothing is ever shown of would be read for ever. */
const PAGES = 600;
/** While earlier pages come in, the screens are told this often, and what is here is written down this often. */
const TELL_MS = 900;
const KEEP_MS = 5000;
/** What was learnt this long ago is asked for again when the app comes to the front, and when a wallet is looked at. */
export const OLD_MS = 10 * 60_000;
export const SEEN_MS = 60_000;
/** What came and left again doesn't show in what is held: once in this long our server is asked what happened even where nothing seems to have. */
const UNSEEN_MS = 24 * 3_600_000;
/** As many questions to our server at once. It has one key for everybody, which may ask only so much in a second. */
const ABREAST = 4;
/** The indexes are free to ask, and ask in return not to be asked too often: this long is left between two questions to one of them. */
const GAPS: Readonly<Record<string, number>> = { "tonapi.io": 1100, "api.routescan.io": 600, "api.trongrid.io": 1200 };
const GAP_MS = 120;
/** An index that says it is asked too often is asked once more, after this long. */
const BUSY_MS = 1600;
/** One that says so again is left alone for this long: whatever else was to be asked of it is told the same at once. */
const REST_MS = 20_000;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The app is on the screen: nothing is read on for a screen nobody sees. */
const watched = () => typeof document === "undefined" || document.visibilityState !== "hidden";

/** How far back the lists are read after a look that told `read` of them. */
function backAfter(before: Kept | undefined, read: Readonly<Record<string, Reach | null>>, now: number): Kept["back"] {
  const back = { ...before?.back };
  for (const [list, reach] of Object.entries(read)) {
    const last = back[list];
    // All of it came at once: there is nothing before it, and nothing in between.
    if (!reach) back[list] = { at: now };
    else if (!last) back[list] = { at: now, from: reach.from, since: reach.since };
    else {
      const known = Math.floor(last.at / 1000) - LAG_S;
      // What was just told doesn't go back to what was told the last time: the rest of it is still to be read.
      back[list] = { ...last, at: now, ...(reach.since > known && { gap: { from: reach.from, until: last.gap?.until ?? known } }) };
    }
  }
  return back;
}

/** What to read next of the time before: what is missing in between first, then the list that goes back least far, so that they all go back about as far. */
function nextOf(kept: Kept, most: number): { list: string; from: string; gap: boolean } | null {
  const lists = Object.entries(kept.back).flatMap(([list, back]) => (back && !back.stuck ? [{ list, back }] : []));
  const torn = lists.find(({ back }) => back.gap);
  if (torn) return { list: torn.list, from: torn.back.gap!.from, gap: true };
  if (kept.moves.length >= most) return null;
  const [next] = lists.filter(({ back }) => back.from !== undefined).sort((a, b) => (b.back.since ?? 0) - (a.back.since ?? 0));
  return next ? { list: next.list, from: next.back.from!, gap: false } : null;
}

/** Asks the indexes one at a time each, with a moment in between. */
function asker(fetch: Desk["fetch"], wait: (ms: number) => Promise<void>): Ask {
  const turns = new Map<string, Promise<unknown>>();
  /** Until when each index is left alone. */
  const rests = new Map<string, number>();
  const once = async (url: string, body?: unknown): Promise<unknown> => {
    // No connection, or no answer in time.
    const answer = await fetch(url, body === undefined ? undefined : JSON.stringify(body)).catch(() => { throw new AskError(0); });
    if (!answer.ok) throw new AskError(answer.status);
    return answer.json();
  };
  return (url, body) => {
    const host = new URL(url).host;
    let went = true;
    const asked = (turns.get(host) ?? Promise.resolve()).then(async () => {
      // Several wallets, or one address on several networks, have many things to ask of one index: told that it is busy, they don't each wait to hear it again.
      if (Date.now() < (rests.get(host) ?? 0)) {
        went = false;
        throw new AskError(429);
      }
      try {
        return await once(url, body);
      } catch (error) {
        if (!(error instanceof AskError) || error.status !== 429) throw error;
        await wait(BUSY_MS);
        return await once(url, body).catch((again: unknown) => {
          if (again instanceof AskError && again.status === 429) rests.set(host, Date.now() + REST_MS);
          throw again;
        });
      }
    });
    // What wasn't asked needs no moment after it.
    const gap = () => (went ? wait(GAPS[host] ?? GAP_MS) : undefined);
    turns.set(host, asked.then(gap, gap));
    return asked;
  };
}

export class Watcher {
  readonly #store: Store;
  readonly #desk: Desk;
  readonly #ask: Ask;
  readonly #changed = new Emitter();
  readonly #kept = new Map<string, Kept>();
  readonly #busy = new Set<string>();
  readonly #failed = new Set<string>();
  readonly #room: Promise<Room>;
  /** As many moves of a wallet as the room has place for, once that is known. */
  #most = 0;
  readonly #wait: (ms: number) => Promise<void>;
  /** The wallets whose earlier pages are being read. */
  readonly #digging = new Set<string>();
  /** How often in a row no index answered about an earlier page of a wallet. */
  readonly #tries = new Map<string, number>();
  /** Everything that is under way of that, for tests. */
  #dug: Promise<void> = Promise.resolve();
  #telling: ReturnType<typeof setTimeout> | undefined;
  readonly #keeping = new Map<string, ReturnType<typeof setTimeout>>();
  #wallets: Wallet[] = [];
  /** What this device remembers has been read. */
  #loaded = new Set<string>();
  #personal = -1;
  #people: unknown = null;
  #picture: Picture | null = null;
  #feed: { of: Picture; categories: unknown; feed: Feed } | null = null;

  constructor(store: Store, { wait = pause, room }: { wait?: (ms: number) => Promise<void>; room?: Room } = {}) {
    this.#store = store;
    this.#desk = store.desk;
    this.#wait = wait;
    this.#ask = asker(this.#desk.fetch, wait);
    this.#room = (room ? Promise.resolve(room) : roomOf(this.#desk.local, `${store.state.me.id}.`)).then((found) => {
      this.#most = found.most;
      return found;
    });
    this.#read();
    store.subscribe(() => {
      const { personal, people } = store.state;
      if (personal !== this.#personal) this.#read();
      // Friends give the moves with their addresses a name.
      else if (people !== this.#people) {
        this.#people = people;
        this.#tell();
      }
    });
    // Back from another app, the wallet's own perhaps: what happened there is worth a look. And what was being read of earlier times is read on.
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible") return;
        void this.refresh(OLD_MS).then(() => { for (const { id } of this.#wallets) this.#dig(id); });
      });
    }
  }

  subscribe = this.#changed.on;

  /** Every wallet has been asked about at least once, or is being. For tests. */
  settled(): Promise<void> {
    return this.#ready;
  }

  /** Nothing is being read of earlier times any more, nor waiting to be. For tests. */
  async dug(): Promise<void> {
    let last: Promise<void>;
    do {
      last = this.#dug;
      await last;
    } while (last !== this.#dug);
  }

  #ready: Promise<void> = Promise.resolve();

  /** The user's log may have changed: on this device, or on another one. */
  #read(): void {
    this.#personal = this.#store.state.personal;
    this.#people = this.#store.state.people;
    const { log } = this.#desk;
    this.#wallets = [...log.list<unknown>(WALLET_KEY)].flatMap(([key, value]) => decodeWallet(key.slice(WALLET_KEY.length), value) ?? [])
      .sort((a, b) => a.added - b.added || (a.id < b.id ? -1 : 1));
    const fresh = this.#wallets.filter(({ id }) => !this.#loaded.has(id));
    for (const { id } of fresh) this.#loaded.add(id);
    if (fresh.length > 0) {
      this.#ready = Promise.all([this.#ready, ...fresh.map((wallet) => this.#recall(wallet))]).then(() => {});
    }
    this.#tell();
  }

  /** What this device remembers of a wallet comes first; the networks are asked when that is old, or when there is nothing. */
  async #recall(wallet: Wallet): Promise<void> {
    /** Kept by a version that read only the latest: it is asked how far back those go, however lately it looked. */
    let before = false;
    try {
      const kept = await (await this.#room).get(`wallet.${wallet.id}`) as Partial<Kept> | null;
      if (kept && typeof kept.at === "number" && Array.isArray(kept.holdings) && Array.isArray(kept.moves) && !this.#kept.has(wallet.id)) {
        // The rest came with later versions of the app.
        const { silent, unread, told, back } = kept;
        this.#kept.set(wallet.id, {
          at: kept.at, holdings: kept.holdings, moves: kept.moves, silent: Array.isArray(silent) ? silent : [], unread: Array.isArray(unread) ? unread : [], told: told ?? {},
          back: back && typeof back === "object" ? back : {},
        });
        before = !back || typeof back !== "object";
        this.#tell();
      }
    } catch {
      // Nothing that can be read: it is asked for anew.
    }
    await this.refresh(before ? 0 : OLD_MS, wallet.id);
    // Looked at a moment ago, it wasn't asked about now: what is left of earlier times is read on all the same.
    this.#dig(wallet.id);
  }

  #tell(): void {
    clearTimeout(this.#telling);
    this.#telling = undefined;
    this.#picture = null;
    this.#changed.emit();
  }

  /** Writes down what is known of a wallet: at once, or `soon`, when more is about to come. */
  #keep(id: string, soon = false): void {
    const write = () => {
      this.#keeping.delete(id);
      const kept = this.#kept.get(id);
      if (kept) void this.#room.then((room) => room.set(`wallet.${id}`, kept)).catch(() => {});
    };
    if (soon) {
      if (!this.#keeping.has(id)) this.#keeping.set(id, setTimeout(write, KEEP_MS));
      return;
    }
    clearTimeout(this.#keeping.get(id));
    write();
  }

  /** Asks the networks about every wallet, or one, that was last asked about `older` milliseconds ago or more. */
  async refresh(older = 0, only?: string): Promise<void> {
    const now = Date.now();
    const due = this.#wallets.filter(({ id }) => (only === undefined || id === only) && !this.#busy.has(id) && now - (this.#kept.get(id)?.at ?? 0) >= older);
    if (due.length === 0) return;
    for (const { id } of due) this.#busy.add(id);
    this.#tell();
    await Promise.all(due.map(async (wallet) => {
      try {
        const { most } = await this.#room;
        const was = this.#kept.get(wallet.id);
        const told: Heard = { ...was?.told };
        const seen = await look(this.#ask, wallet.family, wallet.address, Math.floor(Date.now() / 1000), (address, used) => this.#askServer(address, used, told, was?.back ?? {}));
        await this.#desk.quiet();
        // No longer watched by the time the answer came: nothing of it is kept.
        if (!this.#wallets.some(({ id }) => id === wallet.id)) return void this.#busy.delete(wallet.id);
        const before = this.#kept.get(wallet.id);
        // A network that didn't tell what happened this time keeps what it told before.
        const still = (before?.moves ?? []).filter((move) => seen.silent.includes(move.network));
        const kept: Kept = {
          at: Date.now(), holdings: seen.holdings, silent: seen.silent, unread: seen.unread ?? [], told, moves: mergeMoves(before?.moves ?? [], [...seen.moves, ...still], most),
          back: backAfter(before, seen.read ?? {}, Date.now()),
        };
        this.#kept.set(wallet.id, kept);
        this.#failed.delete(wallet.id);
        this.#keep(wallet.id);
        // The indexes answer: whatever is left of earlier times is worth another try.
        this.#tries.delete(wallet.id);
      } catch {
        this.#failed.add(wallet.id);
      }
      this.#busy.delete(wallet.id);
      this.#dig(wallet.id);
      this.#tell();
    }));
  }

  /** Reads on what happened at a wallet before what is here, a page at a time, for as long as there is more and the app is on the screen. */
  #dig(id: string): void {
    if (this.#digging.has(id) || !this.#kept.has(id)) return;
    this.#digging.add(id);
    const done = this.#pages(id).catch((): "read" => "read").then((went) => {
      this.#digging.delete(id);
      if (went === "nothing") return;
      this.#keep(id);
      this.#tell();
      // No answer just now: once more in a while, each time twice as long, and then no more until the wallet is looked at again.
      const tries = this.#tries.get(id) ?? 0;
      if (went === "unanswered" && tries <= RETRIES) this.#dug = Promise.all([this.#dug, this.#wait(RETRY_MS * 2 ** (tries - 1)).then(() => this.#dig(id))]).then(() => {});
    });
    this.#dug = Promise.all([this.#dug, done]).then(() => {});
  }

  /** Returns how it went: there was "nothing" to read, something was "read", or a page was left "unanswered". */
  async #pages(id: string): Promise<"nothing" | "read" | "unanswered"> {
    const { most } = await this.#room;
    for (let n = 0; n < PAGES; n += 1) {
      const wallet = this.#wallets.find((one) => one.id === id);
      const kept = this.#kept.get(id);
      const next = kept && nextOf(kept, most);
      if (!wallet || !next || !watched() || (this.#tries.get(id) ?? 0) > RETRIES) return n > 0 ? "read" : "nothing";
      if (n === 0) this.#tell();
      let page: Page | null;
      try {
        page = await this.#earlier(wallet, next.list, next.from);
        // An index that names the same place again would be asked about it for ever.
        if (page.reach?.from === next.from) page = null;
      } catch (error) {
        if (!(error instanceof NoWayBack)) {
          this.#tries.set(id, (this.#tries.get(id) ?? 0) + 1);
          return "unanswered";
        }
        page = null;
      }
      const now = this.#kept.get(id);
      if (!now) return "read";
      const back = now.back[next.list];
      if (!back) return "read";
      let after: Back = back;
      if (!page) after = { ...back, stuck: true };
      // A look in the meantime may have changed where this list is to be read on from: the place that was just asked about is then no longer the one.
      else if (next.gap && back.gap?.from === next.from) {
        const { gap, ...rest } = back;
        // It ended before the moment that is known: then everything that ever happened in it is here.
        if (!page.reach) after = { at: back.at };
        else after = page.reach.since <= gap.until ? rest : { ...rest, gap: { from: page.reach.from, until: gap.until } };
      } else if (!next.gap && back.from === next.from) {
        const { from: _, since: __, ...rest } = back;
        after = page.reach ? { ...rest, from: page.reach.from, since: page.reach.since } : rest;
      }
      this.#kept.set(id, { ...now, moves: page ? withEarlier(now.moves, page.moves, most) : now.moves, back: { ...now.back, [next.list]: after } });
      this.#tries.delete(id);
      this.#keep(id, true);
      // The picture is another at once for whoever asks; the screens are told now and then.
      this.#picture = null;
      this.#telling ??= setTimeout(() => this.#tell(), TELL_MS);
      await this.#wait(PAGE_MS);
    }
    return "read";
  }

  /** What happened in a list before a place: asked of its index, or of our server where that takes a key. */
  async #earlier(wallet: Wallet, list: string, from: string): Promise<Page> {
    const { network, account } = listed(list);
    if (!networkOf(network)?.byServer) return lookBack(this.#ask, wallet.address, list, from, Math.floor(Date.now() / 1000));
    const answer = await this.#desk.api("wallet_moves", { address: wallet.address, networks: [network], ...(account !== undefined && { account }), before: from });
    if (answer.unread.includes(network)) throw new NoWayBack(list);
    // It is asked only so often, for everybody: another time.
    if (answer.silent.includes(network) || answer.read?.[list] === undefined) throw new AskError(429);
    return { moves: answer.moves, reach: answer.read[list] };
  }

  /** Has what is left of a wallet's earlier times read on after no index answered for a while. */
  resume(id: string): void {
    this.#tries.delete(id);
    this.#dig(id);
    this.#tell();
  }

  /**
   * Has our server ask what happened, on the networks where that takes a
   * key. It has one for everybody, with only so many questions a day: they
   * are for the networks where something may have happened, and what the
   * address holds there tells that by itself. Something new is asked about
   * twice, the second time when the app next looks at this wallet.
   */
  async #askServer(address: string, used: readonly Used[], told: Heard, back: Kept["back"]): ReturnType<AskServer> {
    const now = Date.now();
    const key = ({ network, account }: Used) => listOf(network, account);
    const due = used.filter((one) => {
      const last = told[key(one)];
      // And once more where it isn't known how far back the list was read: that came with a later version of the app.
      return !last?.sure || last.state !== one.state || now - last.at >= UNSEEN_MS || (!back[key(one)] && !last.unread);
    });
    // Networks are asked about together, and a place that is told of apart by itself.
    const together = due.filter(({ account }) => account === undefined);
    const questions = [...(together.length > 0 ? [together] : []), ...due.filter(({ account }) => account !== undefined).map((one) => [one])];
    const moves: Move[] = [];
    const silent = new Set<Network>();
    const read: Record<string, Reach | null> = {};
    for (let i = 0; i < questions.length; i += ABREAST) {
      await Promise.all(questions.slice(i, i + ABREAST).map(async (asked) => {
        const networks = asked.map(({ network }) => network);
        const account = asked[0]!.account;
        const answer = await this.#desk.api("wallet_moves", { address, networks, ...(account !== undefined && { account }) })
          .catch((): Awaited<ReturnType<AskServer>> => ({ moves: [], silent: networks, unread: [] }));
        moves.push(...answer.moves);
        Object.assign(read, answer.read);
        for (const network of answer.silent) silent.add(network);
        for (const one of asked) {
          if (answer.silent.includes(one.network)) continue;
          told[key(one)] = { state: one.state, at: now, sure: told[key(one)]?.state === one.state, unread: answer.unread.includes(one.network) };
        }
      }));
    }
    const unread = new Set(used.filter((one) => told[key(one)]?.unread && !silent.has(one.network)).map(({ network }) => network));
    return { moves, silent: [...silent], unread: [...unread], read };
  }

  /** What is here of a wallet's earlier times (see `Earlier`). */
  #earlierOf(id: string, kept: Kept | undefined): Pick<Seen, "earlier" | "cut"> {
    const lists = Object.entries(kept?.back ?? {}).flatMap(([list, back]) => (back ? [{ list, back }] : []));
    if (!kept || lists.length === 0) return { earlier: "none", cut: [] };
    if (nextOf(kept, this.#most)) return { earlier: (this.#tries.get(id) ?? 0) > RETRIES ? "late" : "reading", cut: [] };
    const cut = [...new Set(lists.filter(({ back }) => back.stuck && (back.from !== undefined || back.gap)).map(({ list }) => listed(list).network))];
    if (cut.length > 0) return { earlier: "short", cut };
    // With as many as there is room for, the oldest may have been left out even when every list was read to its beginning.
    return { earlier: lists.some(({ back }) => back.from !== undefined) || kept.moves.length >= this.#most ? "most" : "whole", cut: [] };
  }

  picture = (): Picture => {
    if (this.#picture) return this.#picture;
    const { log } = this.#desk;
    const known = new Map([...log.list<unknown>(KNOWN_KEY)].flatMap(([key, value]): [string, Known][] => {
      const said = decodeKnown(value);
      return said ? [[key.slice(KNOWN_KEY.length), said]] : [];
    }));
    const marks = new Map([...log.list<unknown>(MARK_KEY)].flatMap(([key, value]): [string, Mark][] => {
      const said = decodeMark(value);
      return said ? [[key.slice(MARK_KEY.length), said]] : [];
    }));
    const own = new Set([...this.#wallets.map(({ address }) => address), ...[...known].filter(([, said]) => said.mine).map(([address]) => address)]);
    // What went from one watched wallet to another is told by both: it is one move.
    const all = new Map<string, Move>();
    for (const { id } of this.#wallets) for (const move of this.#kept.get(id)?.moves ?? []) all.set(move.id, move);
    const { people } = this.#store.state;
    const moves = inBooks([...all.values()], {
      own, marks, known,
      nameOf: (address) => people.find(({ id }) => id === known.get(address)?.friend)?.name,
    });
    return (this.#picture = {
      wallets: this.#wallets.map((wallet): Seen => {
        const kept = this.#kept.get(wallet.id);
        return {
          wallet, at: kept?.at ?? 0, busy: this.#busy.has(wallet.id), failed: this.#failed.has(wallet.id),
          holdings: kept?.holdings ?? [], silent: kept?.silent ?? [], unread: kept?.unread ?? [], ...this.#earlierOf(wallet.id, kept), most: this.#most,
        };
      }),
      moves, byId: new Map(moves.map((shown) => [shown.move.id, shown])), own, known, marks,
    });
  };

  /** What counts of it all, for the list of everything and for what a month cost. The same object while nothing changed. */
  feed = (): Feed => {
    const of = this.picture();
    const { categories } = this.#store.state;
    if (this.#feed?.of === of && this.#feed.categories === categories) return this.#feed.feed;
    const feed: Feed = { entries: [], items: [] };
    for (const shown of of.moves) {
      if (shown.kind === "skip") continue;
      const { move, category, note } = shown;
      const title = titleOf(shown);
      // Who it was with is looked for along with the note.
      feed.items.push({ id: move.id, date: move.time, expense: null, split: null, title, category, note: [note, shown.name].filter(Boolean).join(" ") });
      feed.entries.push({
        id: move.id, expense: null, date: move.time, emoji: categoryOf(categories, category).emoji, title, category, income: shown.kind === "income",
        amount: Math.abs(shown.net), currency: move.currency, note, of: null, repeated: false,
      });
    }
    this.#feed = { of, categories, feed };
    return feed;
  };

  /** Starts watching an address. Adding one that is watched already changes nothing. Returns the wallet's id. */
  async add(family: Family, address: string, name: string): Promise<string> {
    const id = walletId(family, address);
    if (this.#wallets.some((wallet) => wallet.id === id)) return id;
    const wallet: Wallet = { id, family, address, name: name.trim(), added: Math.floor(Date.now() / 1000) };
    // Whatever was said about this address when it was someone else's: it is one of the user's own now.
    const said = this.picture().known.get(address);
    await this.#store.note([[WALLET_KEY + id, encodeWallet(wallet)]], said ? [KNOWN_KEY + address] : []);
    return id;
  }

  async rename(id: string, name: string): Promise<void> {
    const wallet = this.#wallets.find((one) => one.id === id);
    if (wallet) await this.#store.note([[WALLET_KEY + id, encodeWallet({ ...wallet, name: name.trim() })]]);
  }

  /**
   * Stops watching. What was said about its moves goes with it, unless another watched wallet has the same move.
   * Returns the way to take that back: the wallet and what was said are written again, and the networks are asked anew.
   */
  async remove(id: string): Promise<() => Promise<void>> {
    const wallet = this.#wallets.find((one) => one.id === id);
    if (!wallet) return async () => {};
    const others = this.#wallets.filter((one) => one.id !== id).map(({ address }) => address);
    const { marks } = this.picture();
    const said = (this.#kept.get(id)?.moves ?? []).flatMap((move): [string, unknown][] => {
      const mark = marks.get(move.id);
      return mark && !others.some((address) => touches(move, address)) ? [[MARK_KEY + move.id, encodeMark(mark)]] : [];
    });
    this.#kept.delete(id);
    this.#loaded.delete(id);
    this.#failed.delete(id);
    this.#tries.delete(id);
    clearTimeout(this.#keeping.get(id));
    this.#keeping.delete(id);
    void this.#room.then((room) => room.set(`wallet.${id}`, null)).catch(() => {});
    await this.#store.note([], [WALLET_KEY + id, ...said.map(([key]) => key)]);
    return () => this.#store.note([[WALLET_KEY + id, encodeWallet(wallet)], ...said]);
  }

  /** What the user says about an address: it holds for every move with it. Saying nothing takes the line away. */
  async know(address: string, said: Known): Promise<void> {
    if (saysAnything(said)) await this.#store.note([[KNOWN_KEY + address, encodeKnown(said)]]);
    else await this.#store.note([], [KNOWN_KEY + address]);
  }

  /**
   * What the user says about one move, over what was said before. Whether it
   * counts is said of every move that goes the same way with the same
   * address, so it is kept with the address: what was said of single ones of
   * them before gives way to it. Only a move with nobody at its other end
   * keeps that to itself.
   */
  async mark(id: string, changes: Mark): Promise<void> {
    const { marks, known, byId, moves } = this.picture();
    const shown = byId.get(id);
    const who = shown?.who;
    const mark: Mark = { ...marks.get(id), ...changes };
    let about = who === undefined ? undefined : known.get(who);
    const lines: [string, unknown][] = [];
    const gone: string[] = [];
    /** A mark that says nothing any more is no line of the log. */
    const keep = (move: string, said: Mark) => {
      if (marksAnything(said)) lines.push([MARK_KEY + move, encodeMark(said)]);
      else if (marks.has(move)) gone.push(MARK_KEY + move);
    };
    if (changes.counts !== undefined && shown && who !== undefined && shown.net !== 0) {
      about = { ...about, counts: { ...about?.counts, [shown.net > 0 ? "in" : "out"]: changes.counts } };
      delete mark.counts;
      for (const other of moves) {
        const said = marks.get(other.move.id);
        if (other.move.id === id || said?.counts === undefined || !alike(shown, other)) continue;
        const { counts: _, ...rest } = said;
        keep(other.move.id, rest);
      }
    }
    // A category chosen for a move is what its address is paid for from now on, where nothing else is said.
    if (changes.category && changes.category !== GENERAL && who) about = { ...about, category: changes.category };
    keep(id, mark);
    if (who !== undefined && about && about !== known.get(who)) lines.push([KNOWN_KEY + who, encodeKnown(about)]);
    await this.#store.note(lines, gone);
  }
}

const watchers = new WeakMap<Store, Watcher>();

/** One for each store: whoever asks gets the same. */
export function watcherOf(store: Store): Watcher {
  let watcher = watchers.get(store);
  if (!watcher) watchers.set(store, (watcher = new Watcher(store)));
  return watcher;
}
