// What the public indexes of the networks would answer about five wallets,
// made up for the demo: one on TON, one of Bitcoin, one of Ethereum and its
// kin, which was used on Base too, one of Solana, and one of TRON that has
// been paid in dollars for three years: there is more of it than an index
// tells at once, and the rest is asked for a page at a time. On Base and
// Solana the server asks what happened. Each answer has the shape its index gives it,
// so the app and the server read them the way they read the real ones
// (packages/core/src/chains/sources.ts, packages/server/src/wallets.ts and
// solana.ts).
// About any other address the indexes are silent here: the demo asks nobody.

import { TOKEN_PROGRAM, WRAPPED_SOL, shown, toBase58, tokenAccount, tronAddress } from "@nonbank/core/chains";
import type { AskIndex } from "@nonbank/server";
import type { Services } from "../data/store.ts";
import { savedCc } from "./cc.ts";

const DAY = 86_400;
const hex = (seed: string, length: number) => seed.repeat(Math.ceil(length / seed.length)).slice(0, length);

// TON

const TON = `0:${hex("5a17c3e9", 64)}`;
const TON_DAN = `0:${hex("d4a0b7", 64)}`;
const TON_MILA = `0:${hex("31fa9c02", 64)}`;
const TON_BEANS = `0:${hex("be4250", 64)}`;
const TON_DEX = `0:${hex("0dec5", 64)}`;
const TON_FROM = `0:${hex("e7c4a981", 64)}`;
const TON_PRIZE = `0:${hex("bad0", 64)}`;
const USDT_ON_TON = "0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe";
const GRAM = 1_000_000_000;

function ton(path: string, now: number): unknown {
  const event = (n: number, days: number, action: Record<string, unknown>, more: Record<string, unknown> = {}) => {
    const type = Object.keys(action)[0]!;
    return { event_id: hex(`a${n}c7`, 64), timestamp: now - Math.round(days * DAY), in_progress: false, is_scam: false, extra: 0, actions: [{ type, status: "ok", ...action }], ...more };
  };
  const coins = (from: string, to: string, amount: number, comment?: string) => ({
    TonTransfer: { sender: { address: from }, recipient: { address: to }, amount: Math.round(amount * GRAM), ...(comment ? { comment } : {}) },
  });
  if (path === "") return { address: TON, balance: 48.25 * GRAM, status: "active" };
  if (path === "/jettons") return { balances: [{ balance: "125500000", jetton: { address: USDT_ON_TON, symbol: "USD₮", decimals: 6 } }] };
  return {
    events: [
      event(1, 1.9, coins(TON, TON_DAN, 12, "pizza night"), { extra: -4_812_345 }),
      event(2, 4.2, { JettonTransfer: { sender: { address: TON_MILA, name: "mila.ton" }, recipient: { address: TON }, amount: "40000000", jetton: { address: USDT_ON_TON }, comment: "tickets" } }),
      event(3, 6.3, { JettonSwap: { user_wallet: { address: TON }, router: { address: TON_DEX, name: "Dex" }, ton_in: 20 * GRAM, amount_out: "13750000", jetton_master_out: { address: USDT_ON_TON } } }, { extra: -61_000_000 }),
      event(4, 9.1, coins(TON, TON_BEANS, 3.5, "Coffee beans"), { extra: -4_512_000 }),
      // What the index itself calls a fraud: the app doesn't show it.
      event(5, 11, coins(TON_PRIZE, TON, 0.000001, "You won! Claim at …"), { is_scam: true }),
      event(6, 13.4, coins(TON_FROM, TON, 80)),
    ],
  };
}

// Bitcoin

const BTC = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
// The others are written like addresses and are nobody's: nothing is ever asked about them.
const BTC_SHOP = "bc1qa5wkgaew2dkv56kfvj49j0av5nml45x9ek9hz6";
/** Where the wallet app put what was left: an address of the same wallet that isn't watched here. */
const BTC_CHANGE = "bc1q9vza2e8x573nczrlzms0wvx3gsqjx7vavgkx0l";
const BTC_FROM = "bc1qm34lsc65zpw79lxes69zkqmk6ee3ewf0j77s3h";
const BTC_FROM_REST = "bc1qd7spv5q28348xl4myc8zmh983w5jx32cjhkn97";

function bitcoin(path: string, now: number): unknown {
  const tx = (n: number, days: number, vin: [string, number][], vout: [string, number][], fee: number) => ({
    txid: hex(`b${n}7e`, 64), status: { confirmed: true, block_time: now - Math.round(days * DAY) }, fee,
    vin: vin.map(([address, value]) => ({ prevout: { scriptpubkey_address: address, value } })),
    vout: vout.map(([address, value]) => ({ scriptpubkey_address: address, value })),
  });
  if (path === "") return { address: BTC, chain_stats: { funded_txo_sum: 370_000, spent_txo_sum: 235_000 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 } };
  return [
    // Paid 0.0004 to a shop: the rest of what the wallet held went on to another address of its own.
    tx(1, 2.6, [[BTC, 235_000]], [[BTC_SHOP, 40_000], [BTC_CHANGE, 193_800]], 1_200),
    tx(2, 10.2, [[BTC_FROM, 500_000]], [[BTC, 250_000], [BTC_FROM_REST, 249_000]], 1_000),
    tx(3, 21, [[BTC_FROM, 121_000]], [[BTC, 120_000]], 1_000),
  ];
}

// TRON. Its index writes an address in hex where it tells of the coin, and the usual way where it tells of tokens.

const tronHex = (seed: string) => `41${hex(seed, 40)}`;
const TRON_HEX = tronHex("7a11e9c3");
const TRON = tronAddress(TRON_HEX);
const [TRON_CLIENT, TRON_LANDLORD, TRON_EXCHANGE, TRON_FRIEND, TRON_SHOP] = ["c11e47", "4e47", "e8c4a9", "f00d", "6a3b"].map(tronHex) as [string, string, string, string, string];
const USDT_ON_TRON = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const SUN = 1_000_000;

/**
 * Everything that happened there in three years, newest first. Month by
 * month: paid twice, the rent, small things every few days, something to
 * an exchange every other month, and the coin itself bought to pay for
 * the transfers with.
 */
function tronHistory(): { days: number; from: string; to: string; dollars?: number; coins?: number }[] {
  const all: ReturnType<typeof tronHistory> = [];
  for (let month = 0; month < 36; month += 1) {
    const start = month * 30.4;
    all.push({ days: start + 0.8, from: TRON_EXCHANGE, to: TRON_HEX, coins: 150 });
    all.push({ days: start + 1.3, from: TRON_CLIENT, to: TRON_HEX, dollars: 1400 + ((month * 37) % 250) });
    all.push({ days: start + 3.1, from: TRON_HEX, to: TRON_LANDLORD, dollars: 650 });
    for (let n = 0; n < 9; n += 1) {
      all.push({ days: start + 2.4 + n * 3.1 + ((month * 7 + n * 13) % 10) / 10, from: TRON_HEX, to: n % 3 === 0 ? TRON_FRIEND : TRON_SHOP, dollars: 12 + ((month * 11 + n * 29) % 70) });
    }
    all.push({ days: start + 16.2, from: TRON_CLIENT, to: TRON_HEX, dollars: 1250 + ((month * 53) % 300) });
    if (month % 2 === 0) all.push({ days: start + 20.5, from: TRON_HEX, to: TRON_EXCHANGE, dollars: 800 + ((month * 91) % 400) });
  }
  return all.sort((a, b) => a.days - b.days);
}

/** As the index answers: what the address holds, or one of its two lists, as many as asked for and none later than asked. */
function tron(path: string, query: URLSearchParams, now: number): unknown {
  if (path === "") return { success: true, data: [{ address: TRON_HEX, balance: 118.4 * SUN, trc20: [{ [USDT_ON_TRON]: "2480500000" }] }] };
  const until = Number(query.get("max_timestamp") ?? Infinity);
  const rows = tronHistory().map((one, n) => ({ ...one, at: (now - Math.round(one.days * DAY)) * 1000, hash: hex(`${n.toString(16).padStart(4, "0")}7c`, 64) }))
    .filter(({ at }) => at <= until);
  const page = <T>(all: T[]) => ({ success: true, data: all.slice(0, Number(query.get("limit") ?? 20)) });
  if (path === "/transactions/trc20") {
    return page(rows.filter(({ dollars }) => dollars !== undefined).map(({ hash, at, from, to, dollars }) => ({
      transaction_id: hash, block_timestamp: at, from: tronAddress(from), to: tronAddress(to), type: "Transfer", value: String(dollars! * 1_000_000),
      token_info: { address: USDT_ON_TRON, symbol: "USDT", decimals: 6, name: "Tether USD" },
    })));
  }
  // Its own transactions: the coin it was sent, and the calls of the token's contract that its own transfers of dollars were made by, each with what it cost.
  return page(rows.filter(({ coins, from }) => coins !== undefined || from === TRON_HEX).map(({ hash, at, from, to, coins }) => ({
    txID: hash, block_timestamp: at, ret: [{ contractRet: "SUCCESS", fee: coins === undefined ? 13.4 * SUN : 1.1 * SUN }],
    raw_data: { contract: [coins === undefined ? { type: "TriggerSmartContract", parameter: { value: { owner_address: from, contract_address: tronHex("a614f803") } } }
      : { type: "TransferContract", parameter: { value: { owner_address: from, to_address: to, amount: coins * SUN } } }] },
  })));
}

// Ethereum and its kin

const EVM = "0x52908400098527886e0f7030069857d2e4169ee7";
const EVM_SHOP = `0x${hex("5b0f", 40)}`;
const EVM_FROM = `0x${hex("c11e47", 40)}`;
const EVM_CAFE = `0x${hex("cafe", 40)}`;
const EVM_DEX = `0x${hex("dec5", 40)}`;
const USDC = { "ethereum-rpc": "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", "base-rpc": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" } as const;
const WEI = 10n ** 18n;
const ether = (amount: number) => `0x${((BigInt(Math.round(amount * 1e6)) * WEI) / 1_000_000n).toString(16)}`;

/** What a node says an address holds: the coin, how many transactions it sent, and each token it is asked about. */
function node(host: string, body: string | undefined): unknown {
  const held = host === "ethereum-rpc" ? { coin: 0.085, sent: 4, usdc: 250 } : host === "base-rpc" ? { coin: 0.0062, sent: 3, usdc: 80 } : { coin: 0, sent: 0, usdc: 0 };
  const asked = JSON.parse(body ?? "[]") as { id: number; method: string; params: [{ to?: string } | string, string] }[];
  return asked.map(({ id, method, params }) => ({
    jsonrpc: "2.0", id,
    result: method === "eth_getBalance" ? ether(held.coin) : method === "eth_getTransactionCount" ? `0x${held.sent.toString(16)}`
      : typeof params[0] === "object" && params[0].to === USDC[host as keyof typeof USDC] ? `0x${(held.usdc * 1e6).toString(16)}` : `0x${"0".repeat(64)}`,
  }));
}

function routescan(chain: string, action: string, now: number): unknown {
  const at = (days: number) => String(now - Math.round(days * DAY));
  const gas = { gasUsed: "21000", gasPrice: "9000000000", isError: "0" };
  // The index serves two of the ten networks: of the others it says so, in the words it has for it.
  if (chain !== "1" && chain !== "43114") return { status: "0", message: "chain not supported", result: null };
  const rows = chain !== "1" ? [] : action === "txlist" ? [
    // The call of the token's contract that the payment at the cafe was made by: it moved no coin, and cost a little of it.
    { hash: `0x${hex("b1", 64)}`, from: EVM, to: USDC["ethereum-rpc"], value: "0", timeStamp: at(1.2), ...gas, gasUsed: "52000" },
    { hash: `0x${hex("e1", 64)}`, from: EVM, to: EVM_SHOP, value: BigInt(ether(0.012)).toString(), timeStamp: at(5.3), ...gas },
    { hash: `0x${hex("e2", 64)}`, from: EVM_FROM, to: EVM, value: BigInt(ether(0.1)).toString(), timeStamp: at(14.5), ...gas },
  ] : [
    { hash: `0x${hex("b1", 64)}`, from: EVM, to: EVM_CAFE, value: "20000000", contractAddress: USDC["ethereum-rpc"], tokenSymbol: "USDC", tokenDecimal: "6", timeStamp: at(1.2) },
    { hash: `0x${hex("e3", 64)}`, from: EVM_FROM, to: EVM, value: "250000000", contractAddress: USDC["ethereum-rpc"], tokenSymbol: "USDC", tokenDecimal: "6", timeStamp: at(8.4) },
  ];
  return { status: rows.length > 0 ? "1" : "0", message: rows.length > 0 ? "OK" : "No transactions found", result: rows };
}

// Solana. Each of these is of the demo's own making, and nobody has a key to it.

const SOL = "5mg1LQUQjrqp5GN7dT5L98ZbdWhbR5GJtzKz1fMjSTjZ";
const SOL_CAFE = "477V7V9Qi8rKV1vEg33ZudRYxsrhVfFsG5fjyDdGDHYm";
const SOL_FRIEND = "5QjyJx5jB1pRYLxTNHqzAKcpxkbgho21T6f3fiy5eb56";
const SOL_FROM = "cCRwE57DMH6Aa6BXnp6LzTJQnKnUFtdbWpxM4Begn1f";
const SOL_DEX = "FZRvEiLiDt3iNqXXfMpGqmMpAbSxj5pBDy3KaPsNZwyc";
const SOL_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
/** What an account of a token has to hold of the coin to be there. */
const PLACE = 2_039_280;
/** Where somebody keeps their dollars there. */
const purse = (owner: string) => tokenAccount(owner, SOL_USDC, TOKEN_PROGRAM);

/** What the node tells of the accounts it is asked about: what lies in the wallet itself, and where it keeps its dollars. The other places aren't there. */
function solanaNode(body: string): unknown {
  const { id, params: [asked] } = JSON.parse(body) as { id: number; params: [string[]] };
  const own = purse(SOL);
  return {
    jsonrpc: "2.0", id,
    result: { context: { slot: 487_548_047 }, value: asked.map((account) => (account === SOL ? { lamports: 449_985_000, owner: "11111111111111111111111111111111", data: ["", "base64"], executable: false, space: 0 }
      : account !== own ? null : {
        lamports: PLACE, owner: TOKEN_PROGRAM, executable: false, space: 165,
        data: { program: "spl-token", parsed: { type: "account", info: { mint: SOL_USDC, owner: SOL, state: "initialized", tokenAmount: { amount: "248000000", decimals: 6, uiAmount: 248, uiAmountString: "248" } } } },
      })) },
  };
}

/** What somebody had of a token before a transaction and after it, in its smallest units. Null: they had no place for it yet. */
type Dollars = [owner: string, before: number | null, after: number, mint?: string];

/** Everything that happened at the wallet or at its purse, newest first, with all the accounts each transaction had in it. */
function solanaHistory(now: number): unknown[] {
  /** `coins`: how much of the coin each account had before and after, with what it cost whoever signed, who is the first of them. */
  const transaction = (n: number, days: number, coins: [string, number, number][], dollars: Dollars[] = [], memo = "") => {
    const kept = dollars.map(([owner, before, after, mint = SOL_USDC]) => ({ owner, mint, before, after, at: mint === SOL_USDC ? purse(owner) : tokenAccount(owner, mint, TOKEN_PROGRAM) }));
    const lies = (mint: string, amount: number | null) => (amount === null ? 0 : PLACE + (mint === WRAPPED_SOL ? amount : 0));
    const balances = (of: "before" | "after") => kept.flatMap(({ owner, mint, [of]: amount }, i) => (amount === null ? [] : [
      { accountIndex: coins.length + i, mint, owner, programId: TOKEN_PROGRAM, uiTokenAmount: { amount: String(amount), decimals: mint === SOL_USDC ? 6 : 9 } },
    ]));
    return {
      blockTime: now - Math.round(days * DAY), slot: 487_000_000 - n, transactionIndex: n, version: 0,
      transaction: {
        signatures: [hex(`${n}Fz7Qk`, 88)],
        message: {
          accountKeys: [...coins.map(([address]) => address), ...kept.map(({ at }) => at), MEMO],
          instructions: memo ? [{ programIdIndex: coins.length + kept.length, accounts: [], data: toBase58(new TextEncoder().encode(memo)) }] : [],
        },
      },
      meta: {
        err: null, fee: 5000, loadedAddresses: { writable: [], readonly: [] },
        preBalances: [...coins.map(([, before]) => before), ...kept.map(({ mint, before }) => lies(mint, before)), 1],
        postBalances: [...coins.map(([, , after]) => after), ...kept.map(({ mint, after }) => lies(mint, after)), 1],
        preTokenBalances: balances("before"), postTokenBalances: balances("after"),
      },
    };
  };
  const BILLION = 1_000_000_000;
  return [
    transaction(1, 1.6, [[SOL, 449_990_000, 449_985_000]], [[SOL, 254_400_000, 248_000_000], [SOL_CAFE, 910_000_000, 916_400_000]]),
    transaction(2, 3.4, [[SOL, 699_995_000, 449_990_000], [SOL_FRIEND, 3 * BILLION, 3.25 * BILLION]], [], "concert ticket"),
    // Dollars sent to where the wallet keeps its own: the wallet isn't named anywhere in it.
    transaction(3, 4.6, [[SOL_FRIEND, 3 * BILLION + 5000, 3 * BILLION]], [[SOL_FRIEND, 60_000_000, 48_000_000], [SOL, 242_400_000, 254_400_000]], "cinema"),
    transaction(4, 5.7, [[SOL, 1.2 * BILLION, 699_995_000]], [[SOL, 212_000_000, 242_400_000], [SOL_DEX, 9_000_000_000, 8_969_600_000], [SOL_DEX, 70 * BILLION, 70.5 * BILLION, WRAPPED_SOL]]),
    // The first of them came along with the place to keep them in, which the sender paid for.
    transaction(5, 8.8, [[SOL_FROM, 900 * BILLION, 900 * BILLION - 5000 - PLACE], [SOL, 1.2 * BILLION, 1.2 * BILLION]], [[SOL_FROM, 5_000_000_000, 4_788_000_000], [SOL, null, 212_000_000]]),
    transaction(6, 16.2, [[SOL_FROM, 901.2 * BILLION + 5000, 900 * BILLION], [SOL, 0, 1.2 * BILLION]]),
  ];
}

/**
 * The index our server asks about the networks that one doesn't serve, and
 * about Solana. On Base the address was used three times: it was paid,
 * exchanged a little for the network's own coin, and paid at the same cafe
 * as on Ethereum.
 */
export const demoIndex: AskIndex = async (network, questions) => {
  const now = Math.floor(Date.now() / 1000);
  if (network === "sol") {
    return (questions as { params: [string] }[]).map(({ params: [account] }) => {
      const data = solanaHistory(now).filter((one) => (one as { transaction: { message: { accountKeys: string[] } } }).transaction.message.accountKeys.includes(account));
      if (data.length === 0) throw new Error("nothing is known here of any other");
      return { data, paginationToken: null };
    });
  }
  const transfer = (n: number, days: number, part: string, from: string, to: string, value: bigint, contract: string | null = null) => {
    const hash = `0x${hex(`ba5e${n}`, 64)}`;
    return {
      hash, uniqueId: `${hash}:${part}`, category: contract ? "erc20" : part.split(":")[0]!, from, to, rawContract: { value: `0x${value.toString(16)}`, address: contract },
      metadata: { blockTimestamp: new Date((now - Math.round(days * DAY)) * 1000).toISOString() },
    };
  };
  const dollars = (n: number, days: number, log: number, from: string, to: string, amount: number) => transfer(n, days, `log:${log}`, from, to, BigInt(amount * 1e6), USDC["base-rpc"]);
  const all = network !== "base" ? [] : [
    dollars(1, 2.3, 12, EVM, EVM_CAFE, 15), dollars(2, 6.8, 31, EVM, EVM_DEX, 10), transfer(2, 6.8, "internal:0_1", EVM_DEX, EVM, BigInt(ether(0.0063))), dollars(3, 9.5, 4, EVM_FROM, EVM, 105),
  ];
  return (questions as { params: [{ toAddress?: string; fromAddress?: string }] }[]).map(({ params: [{ toAddress, fromAddress }] }) => {
    if ((toAddress ?? fromAddress) !== EVM) throw new Error("nothing is known here of any other");
    return { transfers: all.filter(({ from, to }) => (toAddress ? to === toAddress : from === fromAddress)) };
  });
};

/** The addresses to try, as their owners would paste them. */
export const SAMPLE_WALLETS: readonly string[] = [shown({ family: "ton", address: TON }), BTC, EVM, SOL, TRON];

function answer(url: string, body: string | undefined): unknown {
  const { host, pathname, searchParams } = new URL(url);
  const now = Math.floor(Date.now() / 1000);
  const after = (start: string) => (pathname.startsWith(start) ? pathname.slice(start.length) : null);
  if (host === "tonapi.io") {
    const path = after(`/v2/accounts/${TON}`);
    return path === null ? null : ton(path, now);
  }
  if (host === "mempool.space") {
    const path = after(`/api/address/${BTC}`);
    return path === null ? null : bitcoin(path, now);
  }
  // Of the places where a wallet of Solana keeps its tokens the second ten are asked about without it.
  if (host === "solana-rpc.publicnode.com") return solanaNode(body ?? "");
  if (host.endsWith(".publicnode.com")) return body?.includes(EVM) ? node(host.split(".")[0]!, body) : null;
  if (host === "api.routescan.io") {
    const chain = /\/evm\/(\d+)\//.exec(pathname)?.[1] ?? "";
    return searchParams.get("address") === EVM ? routescan(chain, searchParams.get("action") ?? "", now) : null;
  }
  if (host === "api.trongrid.io") {
    const path = after(`/v1/accounts/${TRON}`);
    return path === null ? null : tron(path, searchParams, now);
  }
  // Another index of a network: asked about nothing it has here.
  return /blockstream\.info|litecoinspace\.org|trongrid\.io/.test(host) ? null : undefined;
}

/** Answers what the app asks the outside world: the rates, as CC had them, and the indexes of the networks, about the four wallets above. */
export const demoFetch: Services["fetch"] = async (url, body) => {
  const said = answer(url, body);
  if (said === undefined) return savedCc(url);
  if (said === null) return { ok: false, status: 503, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => said };
};
