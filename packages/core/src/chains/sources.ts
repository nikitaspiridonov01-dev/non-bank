// Where what an address holds, and what happened to it, is read from: the
// public indexes of the networks, asked from the user's own device, with no
// key and no server of ours in between. Each answers in its own words; here
// they are all put into the app's (see moves.ts). Of some networks nobody
// tells what happened without a key: about those our server asks.
//
//   TON        tonapi.io
//   Bitcoin    mempool.space, and blockstream.info should that not answer
//   Litecoin   litecoinspace.org
//   TRON       api.trongrid.io
//   Ethereum and its kin   a public node of each for what is held (publicnode.com);
//              api.routescan.io for what happened, on the two of them it serves
//              without a key, Ethereum and Avalanche; our own server for the
//              rest (see `byServer` in networks.ts)
//   Solana     a public node for what is held; our own server for what happened

import { stableId } from "../id.ts";
import type { Minor } from "../money.ts";
import { type Family, tronAddress } from "./address.ts";
import { type Move, type Side, moveId, toApp } from "./moves.ts";
import { type Network, type NetworkInfo, TOKENS, WRAPPED_SOL, networkOf, networksOf } from "./networks.ts";
import { LATER_TOKEN_PROGRAM, TOKEN_PROGRAM, tokenAccount } from "./solana.ts";

/**
 * Asks an index: a plain GET, or a POST of `body` as JSON. Resolves with
 * the answer read as JSON, and throws `AskError` for anything but a 2xx.
 * Whoever gives it sees to it that no index is asked too often.
 */
export type Ask = (url: string, body?: unknown) => Promise<unknown>;

export class AskError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`an index answered ${status}`);
    this.name = "AskError";
    this.status = status;
  }
}

export interface Holding {
  network: Network;
  currency: string;
  amount: Minor;
}

export interface Look {
  /** What the address holds, a network's own coin first; nothing of a coin is left out, but for the coin itself. */
  holdings: Holding[];
  /** Newest first; only the latest, as many as an index gives at once. */
  moves: Move[];
  /** Networks that told what is held but not what happened this time: their index didn't answer. One that is never asked what happened isn't among them. */
  silent: Network[];
  /** Networks the address was used on where nobody reads what happened: the server has no key for them. One that is never asked what happened isn't among these either. */
  unread?: Network[];
}

/** A network the address was used on, and what can be told of it from outside: `state` is another whenever what the address holds there is, or how many transactions it has sent. */
export interface Used {
  network: Network;
  /** Where the address keeps one of its tokens, when that is what is meant: on Solana each has a place of its own, and what happened there is told apart. */
  account?: string;
  state: string;
}

/** Asks our server what happened at an address, on the networks where that takes a key (`byServer`). */
export type AskServer = (address: string, used: readonly Used[]) => Promise<Pick<Required<Look>, "moves" | "silent" | "unread">>;

/** How many of the latest transactions are asked for. */
const LATEST = 50;

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (typeof value === "object" && value !== null ? value as Json : {});
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.map(object) : []);
const string = (value: unknown): string => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
const number = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : Number(value) || 0);

/** An address that was never used has no page at some indexes: that is an empty answer, not a failure. */
async function orNothing(asked: Promise<unknown>): Promise<unknown> {
  try {
    return await asked;
  } catch (error) {
    if (error instanceof AskError && error.status === 404) return {};
    throw error;
  }
}

/** A network's own coin is always listed, even at nothing; a token only when there is some. */
function holdings(info: NetworkInfo, coin: Minor, tokens: readonly Holding[]): Holding[] {
  const sums = new Map<string, Minor>();
  for (const { currency, amount } of tokens) sums.set(currency, (sums.get(currency) ?? 0) + amount);
  return [
    { network: info.id, currency: info.coin, amount: coin },
    ...[...sums].filter(([, amount]) => amount > 0).map(([currency, amount]) => ({ network: info.id, currency, amount })),
  ];
}

/**
 * Everything there is to know about an address now. `now` is the time given
 * to what isn't in a block yet. Without `askServer` the networks that need
 * it only tell what is held.
 */
export function look(ask: Ask, family: Family, address: string, now: number, askServer?: AskServer): Promise<Look> {
  switch (family) {
    case "ton": return lookTon(ask, address);
    case "btc": return lookCoins(ask, "btc", address, now, ["https://mempool.space/api", "https://blockstream.info/api"]);
    case "ltc": return lookCoins(ask, "ltc", address, now, ["https://litecoinspace.org/api"]);
    case "tron": return lookTron(ask, address);
    case "evm": return lookEvm(ask, address, askServer);
    case "sol": return lookSol(ask, address, askServer);
  }
}

// TON

/** A token of TON as the index describes it, if it is one the app tells apart. */
function jetton(value: unknown): { currency: string; decimals: number } | null {
  const token = TOKENS.ton[string(object(value).address)];
  return token ? { currency: token[0], decimals: token[1] } : null;
}

async function lookTon(ask: Ask, address: string): Promise<Look> {
  const info = networkOf("ton");
  const base = `https://tonapi.io/v2/accounts/${address}`;
  const account = object(await orNothing(ask(base)));
  const held = list(object(await orNothing(ask(`${base}/jettons`))).balances).flatMap((entry): Holding[] => {
    const token = jetton(entry.jetton);
    return token ? [{ network: "ton", currency: token.currency, amount: toApp(string(entry.balance), token.decimals, token.currency) }] : [];
  });
  const all = holdings(info, toApp(number(account.balance), info.decimals, info.coin), held);
  let events: Json[];
  try {
    events = list(object(await orNothing(ask(`${base}/events?limit=${LATEST}`))).events);
  } catch {
    // What it holds is known by now: that much is told, and that the rest isn't.
    return { holdings: all, moves: [], silent: ["ton"] };
  }
  const moves: Move[] = [];
  for (const event of events) {
    // What the index itself calls a fraud is not shown: an address gets such "gifts" unasked.
    if (event.is_scam === true) continue;
    const id = string(event.event_id);
    const names: Record<string, string> = {};
    const party = (value: unknown): string => {
      const { address: at, name } = object(value);
      if (typeof name === "string" && name !== "") names[string(at)] = name;
      return string(at);
    };
    const made: Move[] = [];
    const add = (part: string, currency: string, from: string, to: string, amount: Minor, more: Partial<Move> = {}) => {
      if (amount <= 0 || (from !== address && to !== address)) return;
      made.push({
        id: moveId("ton", id, part), network: "ton", hash: id, time: number(event.timestamp), currency,
        from: from ? [{ address: from, amount }] : [], to: to ? [{ address: to, amount }] : [],
        ...(event.in_progress === true ? { pending: true } : {}), ...more,
      });
    };
    list(event.actions).forEach((action, i) => {
      if (action.status !== "ok") return;
      const type = string(action.type);
      const body = object(action[type]);
      const comment = typeof body.comment === "string" && body.comment.trim() !== "" ? { comment: body.comment.trim().slice(0, 160) } : {};
      if (type === "TonTransfer") {
        add(String(i), info.coin, party(body.sender), party(body.recipient), toApp(number(body.amount), info.decimals, info.coin), comment);
      } else if (type === "JettonTransfer") {
        const token = jetton(body.jetton);
        if (token) add(String(i), token.currency, party(body.sender), party(body.recipient), toApp(string(body.amount), token.decimals, token.currency), comment);
      } else if (type === "SmartContractExec") {
        add(String(i), info.coin, party(body.executor), party(body.contract), toApp(number(body.ton_attached), info.decimals, info.coin));
      } else if (type === "JettonSwap") {
        // A trade at an exchange of the network: what was given, and what was got for it.
        const user = party(body.user_wallet);
        const dex = party(body.router) || string(body.dex);
        const leg = (way: "in" | "out"): [currency: string, amount: Minor] | null => {
          const token = jetton(body[`jetton_master_${way}`]);
          if (token) return [token.currency, toApp(string(body[`amount_${way}`]), token.decimals, token.currency)];
          return body[`ton_${way}`] !== undefined ? [info.coin, toApp(number(body[`ton_${way}`]), info.decimals, info.coin)] : null;
        };
        const gave = leg("in");
        const got = leg("out");
        if (gave) add(`${i}a`, gave[0], user, dex, gave[1], { swap: true });
        if (got) add(`${i}b`, got[0], dex, user, got[1], { swap: true });
      }
    });
    // What the event cost its account beyond what it sent is the network's fee.
    const paid = made.find((move) => move.from[0]?.address === address && move.currency === info.coin) ?? made.find((move) => move.from[0]?.address === address);
    if (paid && number(event.extra) < 0) paid.fee = { amount: toApp(-number(event.extra), info.decimals, info.coin), currency: info.coin, from: address };
    for (const move of made) moves.push(Object.keys(names).length > 0 ? { ...move, names } : move);
  }
  return { holdings: all, moves, silent: [] };
}

// Bitcoin and Litecoin

/** Every address once, with all it gave or got in the transaction. */
function sides(entries: readonly Json[], currency: string): Side[] {
  const sums = new Map<string, bigint>();
  for (const entry of entries) {
    const address = string(entry.scriptpubkey_address);
    if (address) sums.set(address, (sums.get(address) ?? 0n) + BigInt(Math.round(number(entry.value))));
  }
  return [...sums].map(([address, units]) => ({ address, amount: toApp(units, 8, currency) }));
}

async function lookCoins(ask: Ask, id: "btc" | "ltc", address: string, now: number, hosts: readonly string[]): Promise<Look> {
  const info = networkOf(id);
  let failure: unknown;
  /** What an index told of the balance and then failed to tell the rest: it stands if no other index tells everything. */
  let half: Look | null = null;
  for (const host of hosts) {
    try {
      const account = object(await ask(`${host}/address/${address}`));
      const stats = [object(account.chain_stats), object(account.mempool_stats)];
      const balance = stats.reduce((sum, part) => sum + number(part.funded_txo_sum) - number(part.spent_txo_sum), 0);
      const held = holdings(info, toApp(Math.round(balance), 8, info.coin), []);
      half ??= { holdings: held, moves: [], silent: [id] };
      const moves = list(await ask(`${host}/address/${address}/txs`)).map((tx): Move => {
        const status = object(tx.status);
        const hash = string(tx.txid);
        return {
          id: moveId(id, hash), network: id, hash, currency: info.coin,
          time: status.confirmed === true ? number(status.block_time) : now,
          ...(status.confirmed === true ? {} : { pending: true }),
          from: sides(list(tx.vin).map((input) => object(input.prevout)), info.coin),
          to: sides(list(tx.vout), info.coin),
          fee: { amount: toApp(Math.round(number(tx.fee)), 8, info.coin), currency: info.coin },
        };
      });
      return { holdings: held, moves, silent: [] };
    } catch (error) {
      failure = error;
    }
  }
  if (half) return half;
  throw failure;
}

// TRON

async function lookTron(ask: Ask, address: string): Promise<Look> {
  const info = networkOf("tron");
  const base = `https://api.trongrid.io/v1/accounts/${address}`;
  const account = object(list(object(await ask(base)).data)[0]);
  const held = list(account.trc20).flatMap((entry): Holding[] => Object.entries(entry).flatMap(([contract, units]): Holding[] => {
    const token = TOKENS.tron[contract];
    return token ? [{ network: "tron", currency: token[0], amount: toApp(string(units), token[1], token[0]) }] : [];
  }));
  const all = holdings(info, toApp(number(account.balance), info.decimals, info.coin), held);
  try {
    return { holdings: all, moves: await movesTron(ask, base), silent: [] };
  } catch {
    // What it holds is known by now: that much is told, and that the rest isn't.
    return { holdings: all, moves: [], silent: ["tron"] };
  }
}

async function movesTron(ask: Ask, base: string): Promise<Move[]> {
  const info = networkOf("tron");
  const own = list(object(await ask(`${base}/transactions?limit=${LATEST}&only_confirmed=true`)).data);
  const moves: Move[] = [];
  /** What each transaction cost its sender, for the transfers of tokens, which are listed apart. */
  const fees = new Map<string, NonNullable<Move["fee"]>>();
  for (const tx of own) {
    const hash = string(tx.txID);
    const ret = object(list(tx.ret)[0]);
    const contract = object(list(object(tx.raw_data).contract)[0]);
    const value = object(object(contract.parameter).value);
    const from = tronAddress(string(value.owner_address));
    const fee = { amount: toApp(number(ret.fee), info.decimals, info.coin), currency: info.coin, from };
    if (fee.amount > 0) fees.set(hash, fee);
    if (contract.type !== "TransferContract" || (ret.contractRet !== undefined && ret.contractRet !== "SUCCESS")) continue;
    const amount = toApp(number(value.amount), info.decimals, info.coin);
    if (amount <= 0) continue;
    moves.push({
      id: moveId("tron", hash), network: "tron", hash, time: Math.floor(number(tx.block_timestamp) / 1000), currency: info.coin,
      from: [{ address: from, amount }], to: [{ address: tronAddress(string(value.to_address)), amount }],
      ...(fee.amount > 0 ? { fee } : {}),
    });
  }
  const tokens = list(object(await ask(`${base}/transactions/trc20?limit=${LATEST}&only_confirmed=true`)).data);
  tokens.forEach((transfer, i) => {
    const token = TOKENS.tron[string(object(transfer.token_info).address)];
    const hash = string(transfer.transaction_id);
    if (!token || transfer.type !== "Transfer") return;
    const amount = toApp(string(transfer.value), token[1], token[0]);
    if (amount <= 0) return;
    const fee = fees.get(hash);
    moves.push({
      id: moveId("tron", hash, `t${tokens.slice(0, i).filter((other) => other.transaction_id === hash).length}`), network: "tron", hash,
      time: Math.floor(number(transfer.block_timestamp) / 1000), currency: token[0],
      from: [{ address: string(transfer.from), amount }], to: [{ address: string(transfer.to), amount }],
      ...(fee ? { fee } : {}),
    });
  });
  return newestFirst(moves);
}

// Ethereum and its kin

const newestFirst = (moves: Move[]): Move[] => moves.sort((a, b) => b.time - a.time || (a.id < b.id ? 1 : -1));

/** `balanceOf(address)`, as a contract of a token is asked. */
const balanceOf = (address: string) => `0x70a08231${address.slice(2).padStart(64, "0")}`;

/** What one network of the kin told. With `used`, what happened there is for our server to ask. */
type Told = Look & { used?: Used };

async function lookEvm(ask: Ask, address: string, askServer?: AskServer): Promise<Look> {
  let failure: unknown;
  // Every network at once: each has a node of its own to ask, and whoever asks sees that the one index they share isn't asked too often.
  const seen = await Promise.all(networksOf("evm").map(async (info): Promise<Told | null> => {
    const contracts = Object.entries(TOKENS[info.id]);
    let results: Map<number, string>;
    try {
      // One question with several parts: how much of the coin, how many transactions sent, how much of each token.
      const answers = list(await ask(`https://${info.node}.publicnode.com`, [
        { jsonrpc: "2.0", id: 0, method: "eth_getBalance", params: [address, "latest"] },
        { jsonrpc: "2.0", id: 1, method: "eth_getTransactionCount", params: [address, "latest"] },
        ...contracts.map(([contract], i) => ({ jsonrpc: "2.0", id: i + 2, method: "eth_call", params: [{ to: contract, data: balanceOf(address) }, "latest"] })),
      ]));
      results = new Map(answers.map((answer) => [number(answer.id), string(answer.result)]));
    } catch (error) {
      failure = error;
      return null;
    }
    const units = (id: number) => (/^0x[0-9a-f]+$/i.test(results.get(id) ?? "") ? results.get(id)! : "0");
    const coin = toApp(units(0), info.decimals, info.coin);
    const held = contracts.map(([, [currency, decimals]], i): Holding => ({ network: info.id, currency, amount: toApp(units(i + 2), decimals, currency) }));
    const used = BigInt(units(1)) > 0n || coin > 0 || held.some(({ amount }) => amount > 0);
    // An address is good on every one of them, and has been used on few: the others are passed over, but for the first.
    if (!used) return { holdings: info.id === "eth" ? holdings(info, coin, held) : [], moves: [], silent: [] };
    const all = holdings(info, coin, held);
    if (info.byServer) return { holdings: all, moves: [], silent: [], used: { network: info.id, state: stableId("s", units(1), units(0), ...contracts.map((_, i) => units(i + 2))) } };
    try {
      return { holdings: all, moves: await movesEvm(ask, info, address), silent: [] };
    } catch {
      return { holdings: all, moves: [], silent: [info.id] };
    }
  }));
  const answered = seen.filter((one) => one !== null);
  if (answered.length === 0) throw failure;
  // The server is asked about all of them at once, when it is known which they are.
  const rest = answered.flatMap((one) => one.used ?? []);
  const networks = rest.map(({ network }) => network);
  const told = rest.length === 0 || !askServer ? { moves: [], silent: [], unread: networks }
    : await askServer(address, rest).catch(() => ({ moves: [], silent: networks, unread: [] }));
  return {
    holdings: answered.flatMap((one) => one.holdings), silent: [...answered.flatMap((one) => one.silent), ...told.silent],
    moves: newestFirst([...answered.flatMap((one) => one.moves), ...told.moves]), ...(told.unread.length > 0 && { unread: told.unread }),
  };
}

async function movesEvm(ask: Ask, info: NetworkInfo, address: string): Promise<Move[]> {
  const index = (action: string) => ask(`https://api.routescan.io/v2/network/mainnet/evm/${info.chain}/etherscan/api?module=account&action=${action}&address=${address}&page=1&offset=${LATEST}&sort=desc`);
  // With nothing to list the list is empty; a refusal comes as words where the list would be.
  const rows = async (action: string) => {
    const { result } = object(await index(action));
    if (!Array.isArray(result)) throw new AskError(502);
    return list(result);
  };
  const moves: Move[] = [];
  const fees = new Map<string, NonNullable<Move["fee"]>>();
  for (const tx of await rows("txlist")) {
    const hash = string(tx.hash);
    const from = string(tx.from).toLowerCase();
    const fee = { amount: toApp(BigInt(string(tx.gasUsed) || "0") * BigInt(string(tx.gasPrice) || "0"), info.decimals, info.coin), currency: info.coin, from };
    if (fee.amount > 0) fees.set(hash, fee);
    const amount = toApp(string(tx.value), info.decimals, info.coin);
    if (tx.isError === "1" || amount <= 0 || !string(tx.to)) continue;
    moves.push({
      id: moveId(info.id, hash), network: info.id, hash, time: number(tx.timeStamp), currency: info.coin,
      from: [{ address: from, amount }], to: [{ address: string(tx.to).toLowerCase(), amount }],
      ...(fee.amount > 0 ? { fee } : {}),
    });
  }
  const transfers = await rows("tokentx");
  transfers.forEach((transfer, i) => {
    const token = TOKENS[info.id][string(transfer.contractAddress).toLowerCase()];
    const hash = string(transfer.hash);
    if (!token) return;
    const amount = toApp(string(transfer.value), token[1], token[0]);
    if (amount <= 0) return;
    const fee = fees.get(hash);
    moves.push({
      id: moveId(info.id, hash, `t${transfers.slice(0, i).filter((other) => other.hash === hash).length}`), network: info.id, hash,
      time: number(transfer.timeStamp), currency: token[0],
      from: [{ address: string(transfer.from).toLowerCase(), amount }], to: [{ address: string(transfer.to).toLowerCase(), amount }],
      ...(fee ? { fee } : {}),
    });
  });
  return moves;
}

// Solana

/** As many accounts the public node tells of at once. */
const AT_ONCE = 10;
/** Kept by the later of the two programs. */
const LATER: ReadonlySet<string> = new Set([
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH", "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn",
]);

const kept = new Map<string, readonly string[]>();

/** Where an address keeps each of the tokens the app knows, in their order. It is a matter of some milliseconds, and never changes: worked out once. */
export function solanaAccounts(address: string): readonly string[] {
  const known = kept.get(address);
  if (known) return known;
  const accounts = Object.keys(TOKENS.sol).map((mint) => tokenAccount(address, mint, LATER.has(mint) ? LATER_TOKEN_PROGRAM : TOKEN_PROGRAM));
  kept.set(address, accounts);
  return accounts;
}

async function lookSol(ask: Ask, address: string, askServer?: AskServer): Promise<Look> {
  const info = networkOf("sol");
  const tokens = Object.entries(TOKENS.sol);
  const accounts = solanaAccounts(address);
  const all = [address, ...accounts];
  const parts = await Promise.all(Array.from({ length: Math.ceil(all.length / AT_ONCE) }, async (_, i) => {
    const asked = all.slice(i * AT_ONCE, (i + 1) * AT_ONCE);
    const { result } = object(await ask("https://solana-rpc.publicnode.com", {
      jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params: [asked, { encoding: "jsonParsed", commitment: "confirmed" }],
    }));
    const { value } = object(result);
    // A refusal comes as words where the accounts would be.
    if (!Array.isArray(value) || value.length !== asked.length) throw new AskError(502);
    return value as unknown[];
  }));
  const [own, ...places] = parts.flat();
  const lamports = Math.round(number(object(own).lamports));
  /** How much of each token there is, in its smallest units. Null where the address has no place for it: it was never held. */
  const units = places.map((account) => (account === null ? null : string(object(object(object(object(object(account).data).parsed).info).tokenAmount).amount) || "0"));
  let coin = BigInt(lamports);
  const held = tokens.flatMap(([mint, [currency, decimals]], i): Holding[] => {
    const some = units[i];
    if (!some) return [];
    if (mint !== WRAPPED_SOL) return [{ network: "sol", currency, amount: toApp(some, decimals, currency) }];
    coin += BigInt(some);
    return [];
  });
  const seen: Look = { holdings: holdings(info, toApp(coin, info.decimals, info.coin), held), moves: [], silent: [] };
  // One that has nothing and no place for anything was never used, or was left for good.
  if (lamports === 0 && units.every((some) => some === null)) return seen;
  if (!askServer) return { ...seen, unread: ["sol"] };
  // Whatever the wallet signs costs it something: its own list has something new when its coin is another. What came to where it keeps a token is only on the list of that.
  const told = await askServer(address, [
    { network: "sol", state: stableId("s", String(lamports)) },
    ...accounts.flatMap((account, i): Used[] => (units[i] === null ? [] : [{ network: "sol", account, state: stableId("s", units[i]!) }])),
  ]).catch((): Awaited<ReturnType<AskServer>> => ({ moves: [], silent: ["sol"], unread: [] }));
  return { ...seen, moves: newestFirst([...new Map(told.moves.map((move) => [move.id, move])).values()]), silent: told.silent, ...(told.unread.length > 0 && { unread: told.unread }) };
}
