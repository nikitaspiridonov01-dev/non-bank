// What a transaction of Solana did, in the app's words. The network tells no
// transfers: a transaction is a list of programs that were run, each with
// words of its own. But with every transaction comes how much each account
// in it had before and after, of the network's coin and of every token, and
// whose each account is. So what is read here is what changed hands: who had
// less afterwards, and who had more. It holds whatever program did it.

import { type Move, type Side, TOKENS, WRAPPED_SOL, fromBase58, moveId, networkOf, toApp } from "../../core/src/chains/index.ts";

/** Both hosts of this code have it: the Worker and the browser that runs the demo. */
declare const TextDecoder: new () => { decode(bytes: Uint8Array<ArrayBuffer>): string };

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (typeof value === "object" && value !== null ? value as Json : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const string = (value: unknown): string => (typeof value === "string" ? value : "");

/** By whom: a plus for who got something, a minus for who gave it, in whole smallest units. */
type Changes = Map<string, bigint>;

function change(changes: Changes, who: string, by: bigint): void {
  const now = (changes.get(who) ?? 0n) + by;
  if (now === 0n) changes.delete(who);
  else changes.set(who, now);
}

const least = (a: bigint, b: bigint) => (a < b ? a : b);

/**
 * As little of the coin as this, beside a token that changed hands, is what
 * the transaction cost or gave back: tips to whoever puts it in a block, and
 * what programs take for the room they keep things in. A tenth of a cent
 * more or less would otherwise make a trade of a payment.
 */
const SMALL = 2_500_000n;
/** So little of it, coming from a stranger and alone, is what advertising costs there. */
const DUST = 100_000n;
/** Some transactions pay a crowd. As many of each side are kept: those with most. */
const MOST = 12;

/** Programs that do nothing but keep the text they are given: the earlier and the later. */
const MEMO: ReadonlySet<string> = new Set(["Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"]);

/** A note is of a letter or a number at least. What only programs read, and what leads to a page somewhere, is none: the second is advertising. */
const isNote = (text: string) => /[\p{L}\p{N}]/u.test(text) && !/^[[{]|\ufffd|\S{25,}|:\/\/|www\.|\w\.(?:com|net|org|io|app|xyz|fun|site|top|vip|pro|claims?)\b/iu.test(text);

/** What the sender wrote along, if a person wrote it: programs leave notes for each other in the same place. */
function comment(message: Json, keys: readonly string[]): string {
  for (const instruction of list(message.instructions).map(object)) {
    if (!MEMO.has(keys[Number(instruction.programIdIndex)] ?? "")) continue;
    const data = string(instruction.data);
    // As long as four hundred letters or so. A longer one is no note, and takes long to spell.
    const bytes = data.length <= 600 ? fromBase58(data) : null;
    if (!bytes) continue;
    const text = new TextDecoder().decode(bytes).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim();
    if (isNote(text)) return text.slice(0, 160);
  }
  return "";
}

/**
 * What the transactions of a list did to an address, newest first. `account`
 * is the one the list is of: the address itself, or where it keeps a token.
 */
export function movesSolana(address: string, account: string, transactions: unknown): Move[] {
  if (!Array.isArray(transactions)) throw new Error("sol: no list of transactions");
  return transactions.flatMap((transaction) => movesIn(address, account, object(transaction)));
}

function movesIn(address: string, account: string, { transaction, meta: about, blockTime }: Json): Move[] {
  const meta = object(about);
  const message = object(object(transaction).message);
  const hash = string(list(object(transaction).signatures)[0]);
  // One that failed changed nothing but what it cost. And without a day there is no place for it among the expenses.
  if (meta.err || !hash || typeof blockTime !== "number") return [];
  const loaded = object(meta.loadedAddresses);
  const keys = [message.accountKeys, loaded.writable, loaded.readonly].flatMap((part) => list(part).map(string));
  const payer = keys[0] ?? "";
  const info = networkOf("sol");

  // Tokens first: they tell which of the accounts are where somebody keeps one.
  const tokens = new Map<string, { decimals: number; changes: Changes }>();
  const owners = new Map<number, string>();
  /** The network's coin as a token, which is how programs handle it: it lies in the account itself. */
  const wrapped = new Map<number, bigint>();
  const count = (balances: unknown, sign: bigint) => {
    for (const { accountIndex, mint, owner, uiTokenAmount } of list(balances).map(object)) {
      const at = Number(accountIndex);
      const { amount, decimals } = object(uiTokenAmount);
      const units = sign * BigInt(string(amount) || "0");
      // The oldest transactions don't say whose an account is. Of the one that was asked about it is known.
      const who = string(owner) || (keys[at] === account ? address : keys[at] ?? "");
      owners.set(at, who);
      if (mint === WRAPPED_SOL) wrapped.set(at, (wrapped.get(at) ?? 0n) + units);
      const token = tokens.get(string(mint)) ?? { decimals: Number(decimals), changes: new Map() };
      tokens.set(string(mint), token);
      change(token.changes, who, units);
    }
  };
  count(meta.preTokenBalances, -1n);
  count(meta.postTokenBalances, 1n);

  // Then the coin. What lies in an account of a token is the price of its place, and given back when it is closed.
  const coin: Changes = new Map(tokens.get(WRAPPED_SOL)?.changes);
  const [before, after] = [list(meta.preBalances), list(meta.postBalances)];
  const places: { who: string; by: bigint }[] = [];
  keys.forEach((key, i) => {
    const by = BigInt(Number(after[i]) || 0) - BigInt(Number(before[i]) || 0);
    const owner = owners.get(i);
    if (owner === undefined) change(coin, key, by);
    else places.push({ who: owner, by: by - (wrapped.get(i) ?? 0n) });
  });
  /** What it cost whoever paid for it: to the network, and for places. */
  let cost = BigInt(Number(meta.fee) || 0);
  change(coin, payer, cost);
  for (const { who, by } of places) {
    if (by > 0n) {
      const paid = least(by, -(coin.get(payer) ?? 0n));
      if (paid <= 0n) continue;
      change(coin, payer, paid);
      cost += paid;
    } else if (by < 0n) {
      const got = [who, payer].find((one) => (coin.get(one) ?? 0n) > 0n);
      if (got === undefined) continue;
      const back = least(-by, coin.get(got)!);
      change(coin, got, -back);
      if (got === payer) cost -= back;
    }
  }

  // What the app doesn't know by name can't be told as a transfer. It tells that what went the other way was a trade: but for what there
  // is only whole ones of, a ticket or a picture. That is a thing, and was bought.
  const strange = [...tokens].filter(([mint, { decimals }]) => !TOKENS.sol[mint] && decimals > 0).map(([, { changes }]) => changes.get(address) ?? 0n);
  const own = coin.get(address) ?? 0n;
  const known = [...tokens].filter(([mint, { changes }]) => mint !== WRAPPED_SOL && TOKENS.sol[mint] && changes.has(address));
  const beside = known.length > 0 || strange.some((by) => by !== 0n);
  if (own !== 0n && beside && own <= SMALL && own >= -SMALL) {
    if (own < 0n && address === payer) cost -= own;
    coin.delete(address);
  }
  const note = comment(message, keys);
  const fee = toApp(cost, info.decimals, info.coin);

  const move = (part: string, changes: Changes, decimals: number, currency: string): Move[] => {
    const by = changes.get(address) ?? 0n;
    if (toApp(by, decimals, currency) === 0) return [];
    const sides = (sign: bigint): Side[] => {
      const all = [...changes].map(([who, units]): Side => ({ address: who, amount: toApp(sign * units, decimals, currency) })).filter(({ amount }) => amount > 0)
        .sort((a, b) => b.amount - a.amount);
      return all.filter((side, i) => i < MOST || side.address === address);
    };
    return [{
      id: moveId("sol", hash, part), network: "sol", hash, time: blockTime, currency, from: sides(-1n), to: sides(1n),
      ...(fee > 0 && { fee: { amount: fee, currency: info.coin, from: payer } }), ...(note && { comment: note }),
      ...(strange.some((other) => other !== 0n && other > 0n !== by > 0n) && { swap: true }),
    }];
  };
  const moves = [
    ...move("", coin, info.decimals, info.coin),
    ...known.flatMap(([mint, { changes }]) => {
      const [currency, decimals] = TOKENS.sol[mint]!;
      return move(currency, changes, decimals, currency);
    }),
  ];
  // Advertising: next to nothing, from somebody who writes to thousands.
  return moves.length === 1 && moves[0]!.currency === info.coin && address !== payer && own > 0n && own <= DUST ? [] : moves;
}
