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
// (alchemy.com/docs/data/transfers-api). What it does and what it doesn't
// was asked of itself, by backend/scripts/transfers.mjs.

import { type Move, NETWORKS, type Network, TOKENS, moveId, networkOf, toApp } from "../../core/src/chains/index.ts";
import { type Context, dayOf } from "./context.ts";
import { type Input, bad, list, matching } from "./input.ts";

/** Asks the index of a network some questions at once, as JSON-RPC has it. Resolves with what each came to, in their order, and throws when any of them came to nothing. */
export type AskIndex = (network: Network, questions: readonly object[]) => Promise<readonly unknown[]>;

/** Thrown by an `AskIndex` for a network its key doesn't open: asking again won't open it. Whatever else it throws is an index that didn't answer this time. */
export class NotOpen extends Error {}

/**
 * A look at one network is two questions of 120 units each, and the key has
 * 30 million of them a month: four thousand looks a day come to 29 million.
 * That is everyone's. One user may look sixty times in a row, which is ten
 * addresses used on six networks each, and once more every five minutes.
 */
const A_DAY = 4000;
const EVERY = 5 * 60;
const AT_ONCE = 60;

/** As many of the latest are asked for each way: of what came, and of what left. */
const LATEST = 50;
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
}

/** What happened at an address of Ethereum's kin on the networks that are named: the latest of each. */
export async function walletMoves(ctx: Context, input: Input): Promise<WalletMoves> {
  const address = matching(input, "address", /^0x[0-9a-f]{40}$/);
  const networks = [...new Set(list(input, "networks", NETWORKS.length).map((name): Network => {
    const info = NETWORKS.find(({ id, byServer }) => id === name && byServer);
    if (!info) throw bad("networks");
    return info.id;
  }))];
  const { transfers } = ctx;
  if (!transfers) return { moves: [], silent: [], unread: networks };
  const answer: WalletMoves = { moves: [], silent: [], unread: [] };
  const today = await ctx.db.get<{ n: number }>("SELECT n FROM stats WHERE day = :day AND event = 'wallet_looks'", { day: dayOf(ctx.ms) });
  let room = A_DAY - (today?.n ?? 0);
  const asked: Network[] = [];
  for (const network of networks) {
    if (room > 0 && (await ctx.paced(`wallet/${ctx.user.id}`, EVERY, AT_ONCE))) {
      room -= 1;
      asked.push(network);
    } else answer.silent.push(network);
  }
  if (asked.length === 0) return answer;
  await Promise.all(asked.map(async (network) => {
    try {
      answer.moves.push(...movesTold(network, await transfers(network, questionsAbout(network, address))));
    } catch (error) {
      (error instanceof NotOpen ? answer.unread : answer.silent).push(network);
    }
  }));
  const failed = answer.silent.filter((network) => asked.includes(network)).length;
  await ctx.db.batch([ctx.count("wallet_looks", asked.length), ...(failed > 0 ? [ctx.count("wallet_looks_failed", failed)] : [])]);
  return answer;
}

/** The questions about an address: what came to it and what left it, newest first, and where that is needed what time it is by the network's own clock. */
export function questionsAbout(network: Network, address: string): object[] {
  const about = {
    fromBlock: "0x0", toBlock: "latest", category: ["external", "erc20", ...(OUTSIDE_ONLY.has(network) ? [] : ["internal"])],
    // Of the tokens only those the app tells apart. The network's own coin comes in any case.
    contractAddresses: Object.keys(TOKENS[network]), withMetadata: true, excludeZeroValue: true, order: "desc", maxCount: `0x${LATEST.toString(16)}`,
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

/**
 * What came of `questionsAbout`, in the app's words: the latest of both
 * lists, newest first. As many as one of them has: further back the other
 * may have had more to tell than it was asked for.
 */
export function movesTold(network: Network, [came, left, last]: readonly unknown[]): Move[] {
  const info = networkOf(network);
  const lists = [came, left].map((part) => object(part).transfers);
  if (!lists.every(Array.isArray)) throw new Error(`${network}: no list of transfers`);
  const clock = object(last);
  const time = (transfer: Json) => (BY_BLOCKS.has(network) ? Number(clock.timestamp) - (Number(clock.number) - Number(transfer.blockNum))
    : Math.floor(Date.parse(string(object(transfer.metadata).blockTimestamp)) / 1000));
  const moves = new Map<string, Move>();
  for (const transfer of (lists as unknown[][]).flat().map(object)) {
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
  return [...moves.values()].sort((a, b) => b.time - a.time || (a.id < b.id ? 1 : -1)).slice(0, LATEST);
}
