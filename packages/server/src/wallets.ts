// What happened at an address on the networks whose index answers only
// those with a key. The host has one and never gives it away, so the phone
// asks us, and we ask the index. What an address holds, and everything
// about the other networks, the phone reads for itself
// (packages/core/src/chains/sources.ts).
//
// Which addresses a user watches is their own note in their Telegram cloud.
// Here an address only passes through: none is written down, nor who asked
// about which.
//
// The index is Alchemy's, asked by its `alchemy_getAssetTransfers`
// (alchemy.com/docs/data/transfers-api), and on Solana, which has no such
// list, by `getTransactionsForAddress`: what comes of that is read in
// solana.ts. What it does and what it doesn't was asked of itself, by
// backend/scripts/transfers.mjs.

import { type Move, NETWORKS, type Network, type Page, type Reach, TOKENS, listOf, moveId, networkOf, toApp } from "../../core/src/chains/index.ts";
import { type Context, dayOf } from "./context.ts";
import { type Input, bad, list, matching } from "./input.ts";
import { movesSolana } from "./solana.ts";

/** Asks the index of a network some questions at once, as JSON-RPC has it. Resolves with what each came to, in their order, and throws when any of them came to nothing. */
export type AskIndex = (network: Network, questions: readonly object[]) => Promise<readonly unknown[]>;

/** Thrown by an `AskIndex` for a network its key doesn't open: asking again won't open it. Whatever else it throws is an index that didn't answer this time. */
export class NotOpen extends Error {}

/**
 * A look at one network is two questions of 120 units each, and the key has
 * 30 million of them a month: four thousand looks a day come to 29 million.
 * On Solana it is one question of 100, about the address or about the place
 * it keeps one of its tokens in. That is everyone's. One user may look sixty
 * times in a row, which is ten addresses used on six networks each, and once
 * more every five minutes.
 */
const A_DAY = 4000;
const EVERY = 5 * 60;
const AT_ONCE = 60;
/**
 * What happened earlier is read a page at a time, for as long as there is
 * more: thirty pages in a row for one user, and three more every minute.
 * A quarter of the day's looks is never spent on it: the latest come first.
 */
const BACK_EVERY = 20;
const BACK_AT_ONCE = 30;
const KEPT_FOR_LATEST = A_DAY / 4;

/** As many of the latest are asked for each way: of what came, and of what left. */
const LATEST = 50;
/** And as many of what came before a place, each way. On Solana a page is as it is: a list of that many is half a megabyte there. */
const EARLIER = 200;
/** A place to go on from, as an index names it: a block in sixteens, or two numbers with a colon on Solana. */
const PLACE = /^(0x[0-9a-f]{1,12}|\d{1,12}:\d{1,9})$/;
/** Where the index doesn't list what contracts send. What a trade gave back in the network's own coin isn't told there. */
const OUTSIDE_ONLY: ReadonlySet<Network> = new Set(["gnosis", "unichain"]);
/** Where a transfer comes with its block and without its time. A block comes every second there, and always has: the last one tells when any was. */
const BY_BLOCKS: ReadonlySet<Network> = new Set(["unichain"]);

export interface WalletMoves {
  moves: Move[];
  /** Networks that told nothing this time. */
  silent: Network[];
  /** Networks nobody here can ask. */
  unread: Network[];
  /** Every list that was read, by its name, with how far back: null when to its beginning (see `Look.read` in the core). */
  read: Record<string, Reach | null>;
}

const EVM = /^0x[0-9a-f]{40}$/;
const SOLANA = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * What happened at an address on the networks that are named, all of its
 * own kind: the latest of each. On Solana that is of one `account` of the
 * address at a time, where it is named: a list is half a megabyte there,
 * and reading several at once takes longer than the host allows.
 *
 * With `before`, a place that an earlier answer named for a list
 * (`read`), it is what happened before that place, on that one network.
 */
export async function walletMoves(ctx: Context, input: Input): Promise<WalletMoves> {
  const family = EVM.test(String(input.address)) ? "evm" as const : "sol" as const;
  const address = matching(input, "address", family === "evm" ? EVM : SOLANA);
  const networks = [...new Set(list(input, "networks", NETWORKS.length).map((name): Network => {
    const info = NETWORKS.find((one) => one.id === name && one.byServer && one.family === family);
    if (!info) throw bad("networks");
    return info.id;
  }))];
  if (family === "evm" && input.account !== undefined) throw bad("account");
  const account = input.account === undefined ? address : matching(input, "account", SOLANA);
  const before = input.before === undefined ? undefined : matching(input, "before", PLACE);
  if (before !== undefined && (networks.length !== 1 || before.startsWith("0x") !== (family === "evm"))) throw bad("before");
  const { transfers } = ctx;
  if (!transfers) return { moves: [], silent: [], unread: networks, read: {} };
  const answer: WalletMoves = { moves: [], silent: [], unread: [], read: {} };
  const today = await ctx.db.get<{ n: number }>("SELECT n FROM stats WHERE day = :day AND event = 'wallet_looks'", { day: dayOf(ctx.ms) });
  let room = A_DAY - (today?.n ?? 0) - (before === undefined ? 0 : KEPT_FOR_LATEST);
  const paced = () => (before === undefined ? ctx.paced(`wallet/${ctx.user.id}`, EVERY, AT_ONCE) : ctx.paced(`wallet-back/${ctx.user.id}`, BACK_EVERY, BACK_AT_ONCE));
  const asked: Network[] = [];
  for (const network of networks) {
    if (room > 0 && (await paced())) {
      room -= 1;
      asked.push(network);
    } else answer.silent.push(network);
  }
  if (asked.length === 0) return answer;
  await Promise.all(asked.map(async (network) => {
    try {
      const told = await transfers(network, questionsAbout(network, account, before));
      const page = network === "sol" ? pageSolana(address, account, object(told[0])) : movesTold(network, told, before);
      answer.moves.push(...page.moves);
      answer.read[listOf(network, account === address ? undefined : account)] = page.reach;
    } catch (error) {
      // What an index can't be asked, and what it answers with something else than it was asked for, is not to be asked again.
      (error instanceof NotOpen || error instanceof Astray ? answer.unread : answer.silent).push(network);
    }
  }));
  const failed = answer.silent.filter((network) => asked.includes(network)).length;
  await ctx.db.batch([ctx.count("wallet_looks", asked.length), ...(failed > 0 ? [ctx.count("wallet_looks_failed", failed)] : [])]);
  return answer;
}

/** An index answered with something else than it was asked for: with what happened after the place it was to go back from. */
class Astray extends Error {}

/**
 * The questions about an address: what came to it and what left it, newest
 * first, and where that is needed what time it is by the network's own
 * clock. With `before`, about what happened up to that place.
 */
export function questionsAbout(network: Network, address: string, before?: string): object[] {
  if (network === "sol") {
    // Transactions come in versions, and one of a later version than named here is refused, and the list along with it.
    const how = {
      transactionDetails: "full", encoding: "json", maxSupportedTransactionVersion: 9, sortOrder: "desc", limit: LATEST, commitment: "confirmed", filters: { status: "succeeded" },
      ...(before !== undefined && { paginationToken: before }),
    };
    return [{ jsonrpc: "2.0", id: 1, method: "getTransactionsForAddress", params: [address, how] }];
  }
  const about = {
    fromBlock: "0x0", toBlock: before ?? "latest", category: ["external", "erc20", ...(OUTSIDE_ONLY.has(network) ? [] : ["internal"])],
    // Of the tokens only those the app tells apart. The network's own coin comes in any case.
    contractAddresses: Object.keys(TOKENS[network]), withMetadata: true, excludeZeroValue: true, order: "desc",
    maxCount: `0x${(before === undefined ? LATEST : EARLIER).toString(16)}`,
  };
  const questions = [
    { method: "alchemy_getAssetTransfers", params: [{ toAddress: address, ...about }] }, { method: "alchemy_getAssetTransfers", params: [{ fromAddress: address, ...about }] },
    ...(BY_BLOCKS.has(network) ? [{ method: "eth_getBlockByNumber", params: ["latest", false] }] : []),
  ];
  return questions.map((question, i) => ({ jsonrpc: "2.0", id: i + 1, ...question }));
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (typeof value === "object" && value !== null ? value as Json : {});
const string = (value: unknown): string => (typeof value === "string" ? value : "");

/** What a list of Solana told, with where the index says the one before it begins. */
export function pageSolana(address: string, account: string, { data, paginationToken }: Json): Page {
  const moves = movesSolana(address, account, data);
  const since = Number(object((data as unknown[]).at(-1)).blockTime);
  return { moves, reach: typeof paginationToken === "string" && PLACE.test(paginationToken) && Number.isFinite(since) ? { from: paginationToken, since } : null };
}

/**
 * What came of `questionsAbout`, in the app's words, newest first: of both
 * lists, down to where the first of them was cut off. Further back the
 * other may have had more to tell than it was asked for: that block is
 * where the page before begins, and it is asked about again, since some of
 * it may be past the cut.
 */
export function movesTold(network: Network, [came, left, last]: readonly unknown[], before?: string): Page {
  const info = networkOf(network);
  const lists = [came, left].map((part) => object(part).transfers);
  if (!lists.every(Array.isArray)) throw new Error(`${network}: no list of transfers`);
  const clock = object(last);
  const time = (transfer: Json) => (BY_BLOCKS.has(network) ? Number(clock.timestamp) - (Number(clock.number) - Number(transfer.blockNum))
    : Math.floor(Date.parse(string(object(transfer.metadata).blockTimestamp)) / 1000));
  const limit = before === undefined ? LATEST : EARLIER;
  const block = (transfer: Json) => Number(transfer.blockNum);
  const until = before === undefined ? Infinity : Number(before);
  const rows = (lists as unknown[][]).map((part) => part.map(object));
  if (rows.flat().some((transfer) => block(transfer) > until)) throw new Astray(network);
  const ends = rows.filter((part) => part.length >= limit).map((part) => Math.min(...part.map(block)));
  if (ends.some((end) => !Number.isFinite(end))) throw new Error(`${network}: a transfer without a block`);
  const whole = Math.max(0, ...ends);
  let since = Infinity;
  const moves = new Map<string, Move>();
  for (const transfer of rows.flat()) {
    if (block(transfer) < whole) continue;
    since = Math.min(since, time(transfer));
    const contract = object(transfer.rawContract);
    const token = transfer.category === "erc20" ? TOKENS[network][string(contract.address).toLowerCase()] : [info.coin, info.decimals] as const;
    if (!token) continue;
    const [currency, decimals] = token;
    const amount = toApp(string(contract.value), decimals, currency);
    const [from, to] = [string(transfer.from).toLowerCase(), string(transfer.to).toLowerCase()];
    // Nobody at the other end: a contract was made.
    if (amount <= 0 || !from || !to) continue;
    const hash = string(transfer.hash);
    const at = time(transfer);
    // Without a day there is no place for it among the expenses, and a made-up one would be worse than none.
    if (!hash || !Number.isFinite(at)) throw new Error(`${network}: a transfer without a ${hash ? "time" : "hash"}`);
    // The index tells the transfers of one transaction apart by what comes after its hash: "log:53", "internal:0_1". The transaction itself is the one that needs no such word.
    const id = moveId(network, hash, transfer.category === "external" ? "" : string(transfer.uniqueId).slice(hash.length + 1));
    // What an address sent to itself is in both lists.
    moves.set(id, { id, network, hash, time: at, currency, from: [{ address: from, amount }], to: [{ address: to, amount }] });
  }
  // Only when nothing but that block came does the page before begin below it: it would be asked for ever otherwise.
  const from = `0x${(whole >= until ? whole - 1 : whole).toString(16)}`;
  return {
    moves: [...moves.values()].sort((a, b) => b.time - a.time || (a.id < b.id ? 1 : -1)),
    reach: whole > 0 && Number.isFinite(since) ? { from, since } : null,
  };
}
