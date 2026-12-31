// What a network knows about an address is transactions: who gave, who got.
// What the user wants to know is simpler: what came to me, what left, and
// with whom. This turns the one into the other.
//
// A transaction doesn't say who its people are, nor what it was for. So:
//  - its effect is counted for the user's own addresses, all of them
//    together: what moves between two of them is nobody's expense;
//  - the other end is an address until the user says who it is, once, and
//    that is remembered for everything else to do with that address;
//  - what it counts as, an expense, income or nothing, follows from where
//    the money went, and can be said otherwise: said of one, it is said of
//    every one that goes the same way with the same address.

import { GENERAL } from "../categories.ts";
import { stableId } from "../id.ts";
import { type Minor, minorDigits } from "../money.ts";
import type { Family } from "./address.ts";
import type { Network } from "./networks.ts";

/** An address the user watches. */
export interface Wallet {
  id: string;
  family: Family;
  address: string;
  name: string;
  /** Unix seconds. */
  added: number;
}

/** The same on every device: adding an address twice gives one wallet. */
export const walletId = (family: Family, address: string): string => stableId("w", family, address);

export interface Side {
  address: string;
  amount: Minor;
}

/** One coin changing hands in one transaction. */
export interface Move {
  /** Short, and the same on every device. */
  id: string;
  network: Network;
  hash: string;
  /** Unix seconds. */
  time: number;
  /** Not in a block yet. */
  pending?: boolean;
  /** The coin, under the code the app has for it. Amounts are in the app's precision for it. */
  currency: string;
  /** Bitcoin has many of each; the others one. */
  from: Side[];
  to: Side[];
  /**
   * What the network took. Where one address pays it on top of what it
   * sends, that is `from`; where it is simply what the givers gave and
   * nobody got, as in Bitcoin, there is no `from`.
   */
  fee?: { amount: Minor; currency: string; from?: string };
  /** What the sender wrote along. */
  comment?: string;
  /** What the network's index calls some of the addresses. */
  names?: Readonly<Record<string, string>>;
  /** One half of a trade of one coin for another. */
  swap?: boolean;
}

export const moveId = (network: Network, hash: string, part = ""): string => stableId("m", network, hash, part);

/**
 * An amount as a network counts it, in whole smallest units, in the app's
 * precision for that coin: 18 decimals of ether become 6. Halves go up.
 */
export function toApp(units: bigint | number | string, decimals: number, currency: string): Minor {
  let value: bigint;
  try {
    value = BigInt(units);
  } catch {
    return 0;
  }
  const negative = value < 0n;
  if (negative) value = -value;
  const digits = minorDigits(currency);
  const by = 10n ** BigInt(Math.abs(decimals - digits));
  const scaled = decimals > digits ? (value + by / 2n) / by : value * by;
  const amount = scaled > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(scaled);
  return negative ? -amount : amount;
}

export interface Effect {
  /** What came to the given addresses (+) or left them (−), with the fee where it was paid in the same coin. */
  net: Minor;
  /** Who got what left, or who gave what came. */
  others: Side[];
  /** Everything that left came back: both ends are among the given addresses. */
  internal: boolean;
  /** What the network took from these addresses, in `currency`; nothing when someone else paid. */
  fee: { amount: Minor; currency: string } | null;
}

const total = (sides: readonly Side[]) => sides.reduce((sum, side) => sum + side.amount, 0);

/** What a move did to a set of addresses. */
export function effect(move: Move, own: ReadonlySet<string>): Effect {
  const gave = total(move.from.filter((side) => own.has(side.address)));
  const got = total(move.to.filter((side) => own.has(side.address)));
  const pays = move.fee !== undefined && (move.fee.from === undefined ? gave > 0 : own.has(move.fee.from));
  // Bitcoin's fee is already what the givers gave and nobody got.
  const onTop = pays && move.fee!.from !== undefined && move.fee!.currency === move.currency ? move.fee!.amount : 0;
  const net = got - gave - onTop;
  const strangers = (sides: readonly Side[]) => sides.filter((side) => !own.has(side.address));
  return {
    net,
    others: net < 0 ? strangers(move.to) : net > 0 ? strangers(move.from) : [],
    internal: gave > 0 && strangers(move.to).length === 0,
    fee: pays ? { amount: move.fee!.amount, currency: move.fee!.currency } : null,
  };
}

/** What a move counts as in the user's books. "skip": nothing, it is only kept on the wallet's page. */
export type Kind = "expense" | "income" | "skip";

/** What the user said about one move. */
export interface Mark {
  /** Whether it counts at all. Which of the two it is, an expense or income, follows from where the money went. */
  counts?: boolean;
  category?: string;
  title?: string;
  note?: string;
}

/** What the user said about an address: it holds for every move with it. */
export interface Known {
  name?: string;
  /** One of the user's own, though not watched. */
  mine?: boolean;
  /** A friend of the app's, by id. */
  friend?: string;
  /** What paying this address usually is. */
  category?: string;
  /**
   * Whether what comes from it (`in`) and what goes to it (`out`) counts.
   * Said of one transfer, it is said of every one that goes the same way
   * with this address, the ones still to come too: nobody says it again
   * for each.
   */
  counts?: { in?: boolean; out?: boolean };
}

/** A move as it stands in the user's books. */
export interface Shown {
  move: Move;
  net: Minor;
  others: Side[];
  fee: Effect["fee"];
  kind: Kind;
  /** Why it counts as nothing, where that wasn't the user's own word: both ends are theirs, or it is half of a trade. */
  why?: "own" | "swap";
  /** The other end, where there is one: of several, the one that got or gave most. */
  who?: string;
  /** What the other end is called, where anything says: the user's word for it, a friend's name, or what the index calls it. */
  name?: string;
  /** What it was for: the user's word, or what the sender wrote along. Empty when nothing says: then who it was with is all there is to show. */
  title: string;
  category: string;
  note: string;
}

export interface Books {
  /** Every address of the user's: the watched ones, and those they said are theirs. */
  own: ReadonlySet<string>;
  marks: ReadonlyMap<string, Mark>;
  known: ReadonlyMap<string, Known>;
  /** What else an address is called: a friend's name. */
  nameOf?: (address: string) => string | undefined;
}

/**
 * Every move that did something to the user's addresses, newest first. A
 * trade of one coin for another is told by its two halves, one in and one
 * out in different coins in one transaction, and counts as nothing: nothing
 * was spent, it only changed its form.
 */
export function inBooks(moves: readonly Move[], books: Books): Shown[] {
  const effects = moves.map((move) => ({ move, ...effect(move, books.own) })).filter(({ net, internal }) => net !== 0 || internal);
  const directions = new Map<string, Set<string>>();
  for (const { move, net, internal } of effects) {
    if (internal) continue;
    const key = `${move.network}/${move.hash}`;
    directions.set(key, (directions.get(key) ?? new Set()).add(`${net > 0 ? "+" : "-"}${move.currency}`));
  }
  const traded = (move: Move) => {
    const seen = [...(directions.get(`${move.network}/${move.hash}`) ?? [])];
    return seen.some((one) => seen.some((other) => one[0] !== other[0] && one.slice(1) !== other.slice(1)));
  };
  return effects.map(({ move, net, others, internal, fee }): Shown => {
    const mark = books.marks.get(move.id) ?? {};
    const who = [...others].sort((a, b) => b.amount - a.amount)[0]?.address;
    const known = who === undefined ? undefined : books.known.get(who);
    const why = internal ? "own" as const : move.swap || traded(move) ? "swap" as const : undefined;
    // What was said of this one comes first; then what was said of all that go this way with its address.
    const said = mark.counts ?? (net === 0 ? undefined : known?.counts?.[net > 0 ? "in" : "out"]);
    // What came to nothing counts as nothing, whatever is said of it.
    const kind = net === 0 || !(said ?? !why) ? "skip" : net < 0 ? "expense" : "income";
    const name = who === undefined ? undefined : known?.name || books.nameOf?.(who) || move.names?.[who];
    return {
      move, net, others, fee, kind, who,
      ...(name ? { name } : {}),
      ...(why && said === undefined ? { why } : {}),
      title: mark.title ?? move.comment ?? "",
      category: mark.category ?? known?.category ?? GENERAL,
      note: mark.note ?? "",
    };
  }).sort((a, b) => b.move.time - a.move.time || (a.move.id < b.move.id ? 1 : -1));
}

/**
 * What a device remembers of an address, with what an index has just told:
 * an index gives only the latest, so the list grows as it is looked at.
 * What was waiting for a block and is no longer listed has been dropped by
 * the network, or replaced. The newest `most` are kept.
 */
export function mergeMoves(kept: readonly Move[], fresh: readonly Move[], most: number): Move[] {
  const byId = new Map<string, Move>();
  for (const move of kept) if (!move.pending) byId.set(move.id, move);
  for (const move of fresh) byId.set(move.id, move);
  return [...byId.values()].sort((a, b) => b.time - a.time || (a.id < b.id ? 1 : -1)).slice(0, most);
}

/**
 * The same with what an index told of earlier times, when it was asked to
 * go on from where its latest ended. That says nothing of what is waiting
 * for a block: those stay.
 */
export function withEarlier(kept: readonly Move[], earlier: readonly Move[], most: number): Move[] {
  const byId = new Map(kept.map((move) => [move.id, move]));
  for (const move of earlier) byId.set(move.id, move);
  return [...byId.values()].sort((a, b) => b.time - a.time || (a.id < b.id ? 1 : -1)).slice(0, most);
}

/** Whether an address is one of a move's ends. */
export const touches = (move: Move, address: string): boolean => [...move.from, ...move.to].some((side) => side.address === address);

// How these are kept in the user's log (see log.ts): short lines under short keys.

const text = (value: unknown, max: number): string => (typeof value === "string" ? value.slice(0, max) : "");

export const WALLET_KEY = "w:";
export const KNOWN_KEY = "a:";
export const MARK_KEY = "x:";
/** The longest name of a wallet or of an address. */
export const MAX_WALLET_NAME = 32;

const FAMILIES: readonly Family[] = ["ton", "btc", "ltc", "tron", "evm", "sol"];

export const encodeWallet = ({ family, address, name, added }: Wallet): unknown[] => [family, address, name.slice(0, MAX_WALLET_NAME), added];

export function decodeWallet(id: string, value: unknown): Wallet | null {
  if (!Array.isArray(value)) return null;
  const [family, address, name, added] = value as unknown[];
  if (!FAMILIES.includes(family as Family) || typeof address !== "string" || address === "") return null;
  return { id, family: family as Family, address, name: text(name, MAX_WALLET_NAME), added: typeof added === "number" ? added : 0 };
}

const yesNo = (value: boolean | undefined): unknown => (value === undefined ? "" : value ? 1 : 0);

/** Whether what goes each way counts is written only where it was said: a line without it stays as short as it was. */
export const encodeKnown = ({ name = "", mine = false, friend = "", category = "", counts }: Known): unknown[] => [
  name.slice(0, MAX_WALLET_NAME), mine ? 1 : 0, friend, category,
  ...(counts?.in !== undefined || counts?.out !== undefined ? [yesNo(counts.in), yesNo(counts.out)] : []),
];

export function decodeKnown(value: unknown): Known | null {
  if (!Array.isArray(value)) return null;
  const [name, mine, friend, category, coming, going] = value as unknown[];
  const out: Known = {};
  const counts: NonNullable<Known["counts"]> = {};
  if (coming === 0 || coming === 1) counts.in = coming === 1;
  if (going === 0 || going === 1) counts.out = going === 1;
  if (counts.in !== undefined || counts.out !== undefined) out.counts = counts;
  if (text(name, MAX_WALLET_NAME)) out.name = text(name, MAX_WALLET_NAME);
  if (mine === 1) out.mine = true;
  if (text(friend, 64)) out.friend = text(friend, 64);
  if (text(category, 64)) out.category = text(category, 64);
  return out;
}

/** Whether there is anything in what was said about an address worth a line of the log. That something doesn't count is something said. */
export const saysAnything = ({ counts, ...rest }: Known): boolean =>
  counts?.in !== undefined || counts?.out !== undefined || Object.values(rest).some((part) => part !== undefined && part !== "" && part !== false);

/** The same of what was said about one move. A title taken away is something said: the guessed one is not wanted. */
export const marksAnything = ({ counts, category, title, note }: Mark): boolean =>
  counts !== undefined || title !== undefined || Boolean(category) || Boolean(note);

/** Whether two moves go the same way with the same address: then what is said of one about counting is said of the other. */
export const alike = (a: Shown, b: Shown): boolean => a.who !== undefined && a.who === b.who && a.net !== 0 && b.net !== 0 && a.net > 0 === b.net > 0;

export const encodeMark = ({ counts, category = "", title, note = "" }: Mark): unknown[] =>
  [counts === undefined ? "" : counts ? 1 : 0, category, title ?? null, note];

export function decodeMark(value: unknown): Mark | null {
  if (!Array.isArray(value)) return null;
  const [counts, category, title, note] = value as unknown[];
  const out: Mark = {};
  if (counts === 0 || counts === 1) out.counts = counts === 1;
  if (text(category, 64)) out.category = text(category, 64);
  // An empty title is a title too: the user took away the one that was guessed.
  if (typeof title === "string") out.title = title.slice(0, 160);
  if (text(note, 2000)) out.note = text(note, 2000);
  return out;
}
