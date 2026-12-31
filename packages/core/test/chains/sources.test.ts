import { describe, expect, it } from "vitest";
import { type Ask, AskError, type AskServer, type Move, TOKENS, look, networksOf, solanaAccounts, tronAddress } from "../../src/chains/index.ts";

/** An index that answers what it is given for an address beginning, and keeps what it was asked. */
function index(answers: Record<string, unknown>): { ask: Ask; asked: string[] } {
  const asked: string[] = [];
  const ask: Ask = async (url) => {
    asked.push(url);
    // The longest beginning that fits: "/txs" is not the account's own page.
    const key = Object.keys(answers).filter((start) => url.startsWith(start)).sort((a, b) => b.length - a.length)[0];
    if (key === undefined) throw new AskError(404);
    const answer = answers[key];
    if (answer instanceof Error) throw answer;
    return typeof answer === "function" ? (answer as (url: string) => unknown)(url) : answer;
  };
  return { ask, asked };
}

const brief = ({ currency, from, to, time, fee, comment, pending, swap, names }: Move) => ({
  currency, time, from: from.map((side) => `${side.address} ${side.amount}`), to: to.map((side) => `${side.address} ${side.amount}`),
  ...(fee ? { fee: `${fee.amount} ${fee.currency}${fee.from ? ` ${fee.from}` : ""}` } : {}),
  ...(comment ? { comment } : {}), ...(pending ? { pending } : {}), ...(swap ? { swap } : {}), ...(names ? { names } : {}),
});

describe("an address of TON", () => {
  const ME = "0:1111111111111111111111111111111111111111111111111111111111111111";
  const DAN = "0:2222222222222222222222222222222222222222222222222222222222222222";
  const DEX = "0:3333333333333333333333333333333333333333333333333333333333333333";
  const TETHER = "0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe";
  const usdt = { address: TETHER, symbol: "USD₮", decimals: 6, verification: "whitelist" };
  const base = `https://tonapi.io/v2/accounts/${ME}`;
  const me = { address: ME, is_scam: false, is_wallet: true };
  const dan = { address: DAN, name: "dan.ton", is_scam: false, is_wallet: true };
  const transfer = (parts: object) => ({ type: "TonTransfer", status: "ok", TonTransfer: parts });
  const events = [
    { event_id: "e1", timestamp: 5000, is_scam: false, extra: 0, actions: [transfer({ sender: dan, recipient: me, amount: 5_000_000_000, comment: " for pizza " })] },
    { event_id: "e2", timestamp: 4000, is_scam: false, extra: -5_000_000, actions: [transfer({ sender: me, recipient: dan, amount: 2_500_000_000 })] },
    { event_id: "e3", timestamp: 3000, is_scam: false, extra: 0, actions: [{ type: "JettonTransfer", status: "ok", JettonTransfer: { sender: dan, recipient: me, amount: "10000000", jetton: usdt } }] },
    // What the index calls a fraud, a failed transfer, a token anyone made under a known name, a speck, and other people's business.
    { event_id: "e4", timestamp: 2900, is_scam: true, extra: 0, actions: [transfer({ sender: dan, recipient: me, amount: 9_000_000_000 })] },
    {
      event_id: "e5", timestamp: 2800, is_scam: false, extra: 0, actions: [
        { ...transfer({ sender: me, recipient: dan, amount: 1_000_000_000 }), status: "failed" },
        { type: "JettonTransfer", status: "ok", JettonTransfer: { sender: dan, recipient: me, amount: "99000000", jetton: { ...usdt, address: "0:fake" } } },
        transfer({ sender: dan, recipient: me, amount: 1 }),
        transfer({ sender: dan, recipient: { address: DEX }, amount: 7_000_000_000 }),
      ],
    },
    {
      event_id: "e6", timestamp: 2000, is_scam: false, extra: -30_000_000, actions: [{
        type: "JettonSwap", status: "ok",
        JettonSwap: { dex: "stonfi", amount_in: "20000000", amount_out: "", ton_out: 15_000_000_000, user_wallet: me, router: { address: DEX, name: "STON.fi" }, jetton_master_in: usdt },
      }],
    },
    { event_id: "e7", timestamp: 1000, is_scam: false, in_progress: true, extra: -10_000_000, actions: [{ type: "SmartContractExec", status: "ok", SmartContractExec: { executor: me, contract: { address: DEX }, ton_attached: 1_000_000_000, operation: "Mint" } }] },
  ];
  const answers = {
    [base]: { address: ME, balance: 12_345_678_900, status: "active" },
    [`${base}/jettons`]: { balances: [{ balance: "22045010", jetton: usdt }, { balance: "5", jetton: { ...usdt, address: "0:fake" } }] },
    [`${base}/events`]: { events },
  };

  it("holds its coin and the tokens the app tells apart", async () => {
    const { ask, asked } = index(answers);
    const seen = await look(ask, "ton", ME, 9000);
    expect(seen.holdings).toEqual([{ network: "ton", currency: "GRAM", amount: 1235 }, { network: "ton", currency: "USDT", amount: 2205 }]);
    expect(seen.silent).toEqual([]);
    expect(asked).toEqual([base, `${base}/jettons`, `${base}/events?limit=50`]);
  });

  it("lists what came and went, with what the sender wrote and what the index calls people", async () => {
    const { moves } = await look(index(answers).ask, "ton", ME, 9000);
    expect(moves.map(brief)).toEqual([
      { currency: "GRAM", time: 5000, from: [`${DAN} 500`], to: [`${ME} 500`], comment: "for pizza", names: { [DAN]: "dan.ton" } },
      // What the event cost beyond what was sent is the fee, and the sender's.
      { currency: "GRAM", time: 4000, from: [`${ME} 250`], to: [`${DAN} 250`], fee: `1 GRAM ${ME}`, names: { [DAN]: "dan.ton" } },
      { currency: "USDT", time: 3000, from: [`${DAN} 1000`], to: [`${ME} 1000`], names: { [DAN]: "dan.ton" } },
      // A trade: tether given, the coin got, each half marked as one.
      { currency: "USDT", time: 2000, from: [`${ME} 2000`], to: [`${DEX} 2000`], swap: true, fee: `3 GRAM ${ME}`, names: { [DEX]: "STON.fi" } },
      { currency: "GRAM", time: 2000, from: [`${DEX} 1500`], to: [`${ME} 1500`], swap: true, names: { [DEX]: "STON.fi" } },
      { currency: "GRAM", time: 1000, from: [`${ME} 100`], to: [`${DEX} 100`], pending: true, fee: `1 GRAM ${ME}` },
    ]);
    expect(new Set(moves.map(({ id }) => id)).size).toBe(moves.length);
  });

  it("is empty, not broken, when it was never used", async () => {
    expect(await look(index({}).ask, "ton", ME, 9000)).toEqual({ holdings: [{ network: "ton", currency: "GRAM", amount: 0 }], moves: [], silent: [], read: { ton: null } });
  });

  it("fails when the index does", async () => {
    await expect(look(index({ [base]: new AskError(429) }).ask, "ton", ME, 9000)).rejects.toMatchObject({ status: 429 });
    // Without its tokens what it holds would be told short: that is no answer either.
    await expect(look(index({ ...answers, [`${base}/jettons`]: new AskError(500) }).ask, "ton", ME, 9000)).rejects.toMatchObject({ status: 500 });
  });

  it("tells what is held when only what happened isn't told", async () => {
    const whole = await look(index(answers).ask, "ton", ME, 9000);
    const seen = await look(index({ ...answers, [`${base}/events`]: new AskError(429) }).ask, "ton", ME, 9000);
    expect(seen).toEqual({ holdings: whole.holdings, moves: [], silent: ["ton"] });
    expect(whole.silent).toEqual([]);
  });
});

describe("an address of Bitcoin", () => {
  const ME = "bc1qme";
  const info = { address: ME, chain_stats: { funded_txo_sum: 150_000, spent_txo_sum: 100_000 }, mempool_stats: { funded_txo_sum: 2000, spent_txo_sum: 0 } };
  const txs = [
    {
      txid: "t2", fee: 100, status: { confirmed: false },
      vin: [{ prevout: { scriptpubkey_address: "bc1qother", value: 5000 } }],
      vout: [{ scriptpubkey_address: ME, value: 2000 }, { scriptpubkey_address: "bc1qother", value: 2900 }],
    },
    {
      txid: "t1", fee: 1000, status: { confirmed: true, block_time: 7000 },
      // Two coins of the same address spent together; a line with no address is a note in the chain, not a payment.
      vin: [{ prevout: { scriptpubkey_address: ME, value: 60_000 } }, { prevout: { scriptpubkey_address: ME, value: 40_000 } }, { is_coinbase: true, prevout: null }],
      vout: [{ scriptpubkey_address: "bc1qshop", value: 60_000 }, { scriptpubkey_address: ME, value: 39_000 }, { scriptpubkey_type: "op_return", value: 0 }],
    },
  ];

  it("holds what it was paid less what it spent, with what waits for a block", async () => {
    const { ask, asked } = index({ "https://mempool.space/api/address/bc1qme": info, "https://mempool.space/api/address/bc1qme/txs": txs });
    const seen = await look(ask, "btc", ME, 9000);
    expect(seen.holdings).toEqual([{ network: "btc", currency: "BTC", amount: 52_000 }]);
    expect(seen.moves.map(brief)).toEqual([
      { currency: "BTC", time: 9000, pending: true, from: ["bc1qother 5000"], to: [`${ME} 2000`, "bc1qother 2900"], fee: "100 BTC" },
      { currency: "BTC", time: 7000, from: [`${ME} 100000`], to: ["bc1qshop 60000", `${ME} 39000`], fee: "1000 BTC" },
    ]);
    expect(asked).toHaveLength(2);
  });

  it("is asked of a second index when the first doesn't answer", async () => {
    const { ask, asked } = index({
      "https://mempool.space/api": new AskError(503),
      "https://blockstream.info/api/address/bc1qme": info, "https://blockstream.info/api/address/bc1qme/txs": [],
    });
    expect((await look(ask, "btc", ME, 9000)).holdings[0]!.amount).toBe(52_000);
    expect(asked.map((url) => new URL(url).host)).toEqual(["mempool.space", "blockstream.info", "blockstream.info"]);
    await expect(look(index({}).ask, "btc", ME, 9000)).rejects.toBeInstanceOf(AskError);
  });

  it("tells what is held when no index tells what happened, and prefers one that tells both", async () => {
    const first = { "https://mempool.space/api/address/bc1qme": info, "https://mempool.space/api/address/bc1qme/txs": new AskError(429) };
    const half = await look(index({ ...first, "https://blockstream.info/api": new AskError(503) }).ask, "btc", ME, 9000);
    expect(half).toEqual({ holdings: [{ network: "btc", currency: "BTC", amount: 52_000 }], moves: [], silent: ["btc"] });
    const whole = await look(index({ ...first, "https://blockstream.info/api/address/bc1qme": info, "https://blockstream.info/api/address/bc1qme/txs": txs }).ask, "btc", ME, 9000);
    expect([whole.moves.length, whole.silent]).toEqual([2, []]);
  });

  it("is Litecoin's the same way, at Litecoin's own index", async () => {
    const { ask } = index({ "https://litecoinspace.org/api/address/ltc1qme": { chain_stats: { funded_txo_sum: 123_456_789, spent_txo_sum: 0 } }, "https://litecoinspace.org/api/address/ltc1qme/txs": [] });
    // Eight decimals of the network, four in the app.
    expect(await look(ask, "ltc", "ltc1qme", 9000)).toEqual({ holdings: [{ network: "ltc", currency: "LTC", amount: 12_346 }], moves: [], silent: [], read: { ltc: null } });
  });
});

describe("an address of TRON", () => {
  const ME = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
  const ME_HEX = "41a614f803b6fd780986a42c78ec9c7f77e6ded13c";
  const SHOP_HEX = "41b234441a8e237b42991028c7b77d17515c7051da";
  const SHOP = tronAddress(SHOP_HEX);
  const base = `https://api.trongrid.io/v1/accounts/${ME}`;
  const sent = (id: string, parts: object, ret: object = { contractRet: "SUCCESS", fee: 1_100_000 }) => ({
    txID: id, block_timestamp: 8_000_000, ret: [ret], raw_data: { contract: [{ type: "TransferContract", parameter: { value: { owner_address: ME_HEX, to_address: SHOP_HEX, ...parts } } }] },
  });
  const answers = {
    [base]: { success: true, data: [{ balance: 1_500_000, trc20: [{ [ME]: "25000000" }, { TFakeFakeFakeFakeFakeFakeFakeFake11: "7" }] }] },
    [`${base}/transactions?`]: {
      data: [
        sent("n1", { amount: 1_000_000 }),
        sent("n2", { amount: 2_000_000 }, { contractRet: "OUT_OF_ENERGY", fee: 0 }),
        // The call that moved a token: only what it cost is taken from here.
        { txID: "k1", block_timestamp: 7_000_000, ret: [{ contractRet: "SUCCESS", fee: 13_844_000 }], raw_data: { contract: [{ type: "TriggerSmartContract", parameter: { value: { owner_address: ME_HEX, contract_address: ME_HEX } } }] } },
      ],
    },
    [`${base}/transactions/trc20`]: {
      data: [
        { transaction_id: "k1", block_timestamp: 7_000_000, from: ME, to: SHOP, value: "5000000", type: "Transfer", token_info: { address: ME, symbol: "USDT", decimals: 6 } },
        { transaction_id: "k2", block_timestamp: 6_000_000, from: SHOP, to: ME, value: "9000000", type: "Transfer", token_info: { address: "TFakeFakeFakeFakeFakeFakeFakeFake11", symbol: "USDT", decimals: 6 } },
        { transaction_id: "k3", block_timestamp: 5_000_000, from: SHOP, to: ME, value: "1200000", type: "Transfer", token_info: { address: ME, symbol: "USDT", decimals: 6 } },
      ],
    },
  };

  it("holds its coin and its tether, and lists both, addresses written the way people write them", async () => {
    const seen = await look(index(answers).ask, "tron", ME, 9000);
    expect(SHOP).toMatch(/^T[1-9A-HJ-NP-Za-km-z]{33}$/);
    expect(seen.holdings).toEqual([{ network: "tron", currency: "TRX", amount: 150 }, { network: "tron", currency: "USDT", amount: 2500 }]);
    expect(seen.moves.map(brief)).toEqual([
      { currency: "TRX", time: 8000, from: [`${ME} 100`], to: [`${SHOP} 100`], fee: `110 TRX ${ME}` },
      // A token's fee is in the network's coin: it stands by the move, and is no part of its amount.
      { currency: "USDT", time: 7000, from: [`${ME} 500`], to: [`${SHOP} 500`], fee: `1384 TRX ${ME}` },
      { currency: "USDT", time: 5000, from: [`${SHOP} 120`], to: [`${ME} 120`] },
    ]);
  });

  it("tells what is held when what happened isn't told, and fails when nothing is", async () => {
    const seen = await look(index({ ...answers, [`${base}/transactions/trc20`]: new AskError(429) }).ask, "tron", ME, 9000);
    expect(seen).toEqual({ holdings: [{ network: "tron", currency: "TRX", amount: 150 }, { network: "tron", currency: "USDT", amount: 2500 }], moves: [], silent: ["tron"] });
    await expect(look(index({ [base]: new AskError(429) }).ask, "tron", ME, 9000)).rejects.toMatchObject({ status: 429 });
  });

  it("is empty before its first transaction", async () => {
    const empty = { success: true, data: [] };
    const seen = await look(index({ [base]: empty }).ask, "tron", ME, 9000);
    expect(seen).toEqual({ holdings: [{ network: "tron", currency: "TRX", amount: 0 }], moves: [], silent: [], read: { tron: null } });
  });
});

describe("an address of Ethereum and its kin", () => {
  const ME = "0x00000000000000000000000000000000000000aa";
  const SHOP = "0x00000000000000000000000000000000000000bb";
  const TETHER = "0xdac17f958d2ee523a2206206994597c13d831ec7";
  const hex = (value: bigint) => `0x${value.toString(16)}`;
  /** A node that says what is held: of the coin, of transactions sent, and of the tokens it is asked about, in the order they are asked. */
  const node = (coin: bigint, sent: number, tokens: Record<string, bigint> = {}) => (url: string, body: unknown) => {
    void url;
    return (body as { id: number; method: string; params: [{ to?: string }] }[]).map(({ id, method, params }) => ({
      jsonrpc: "2.0", id,
      result: method === "eth_getBalance" ? hex(coin) : method === "eth_getTransactionCount" ? hex(BigInt(sent)) : hex(tokens[params[0].to ?? ""] ?? 0n).padEnd(4, "0"),
    }));
  };
  const scan = (chain: number, action: string) => `https://api.routescan.io/v2/network/mainnet/evm/${chain}/etherscan/api?module=account&action=${action}&`;
  const nodes = (parts: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(
    ["ethereum-rpc", "bsc-rpc", "base-rpc", "arbitrum-one-rpc", "optimism-rpc", "polygon-bor-rpc", "avalanche-c-chain-rpc", "gnosis-rpc", "unichain-rpc", "robinhood-rpc"]
      .map((name) => [`https://${name}.publicnode.com`, parts[name] ?? node(0n, 0)]),
  );
  /** `ask` with a body, which the plain index above doesn't pass on. */
  const asking = (answers: Record<string, unknown>) => {
    const asked: string[] = [];
    const ask: Ask = async (url, body) => {
      asked.push(url);
      const key = Object.keys(answers).filter((start) => url.startsWith(start)).sort((a, b) => b.length - a.length)[0];
      if (key === undefined) throw new AskError(404);
      const answer = answers[key];
      if (answer instanceof Error) throw answer;
      return typeof answer === "function" ? (answer as (url: string, body: unknown) => unknown)(url, body) : answer;
    };
    return { ask, asked };
  };
  const txlist = {
    status: "1", message: "OK", result: [
      { hash: "0xa", timeStamp: "9000", from: ME.toUpperCase().replace("0X", "0x"), to: SHOP, value: "1500000000000000000", gasUsed: "21000", gasPrice: "2000000000", isError: "0" },
      { hash: "0xb", timeStamp: "8000", from: SHOP, to: ME, value: "250000000000000000", gasUsed: "21000", gasPrice: "1000000000", isError: "0" },
      { hash: "0xc", timeStamp: "7500", from: ME, to: SHOP, value: "900000000000000000", gasUsed: "21000", gasPrice: "1000000000", isError: "1" },
      // A call to the token's contract: no coin moves, only its cost is taken from here.
      { hash: "0xd", timeStamp: "7000", from: ME, to: TETHER, value: "0", gasUsed: "50000", gasPrice: "4000000000", isError: "0" },
    ],
  };
  const tokentx = {
    status: "1", message: "OK", result: [
      { hash: "0xd", timeStamp: "7000", from: ME, to: SHOP, value: "12500000", contractAddress: TETHER.toUpperCase().replace("0X", "0x"), tokenSymbol: "USDT", tokenDecimal: "6" },
      { hash: "0xe", timeStamp: "6000", from: SHOP, to: ME, value: "777000000", contractAddress: "0x00000000000000000000000000000000000000ff", tokenSymbol: "USDT", tokenDecimal: "6" },
    ],
  };

  it("is asked of every network, and listed where it has been used", async () => {
    const { ask, asked } = asking({
      ...nodes({
        "ethereum-rpc": node(2_000_000_000_000_000_000n, 5, { [TETHER]: 40_000_000n }), "base-rpc": node(10_000_000_000_000_000n, 3),
        "avalanche-c-chain-rpc": node(3_000_000_000_000_000_000n, 1),
      }),
      [scan(1, "txlist")]: txlist, [scan(1, "tokentx")]: tokentx,
      [scan(43114, "txlist")]: { status: "0", message: "No transactions found", result: [] }, [scan(43114, "tokentx")]: { status: "0", message: "No transactions found", result: [] },
    });
    const seen = await look(ask, "evm", ME, 9999);
    expect(seen.holdings).toEqual([
      { network: "eth", currency: "ETH", amount: 2_000_000 }, { network: "eth", currency: "USDT", amount: 4000 },
      { network: "base", currency: "ETH", amount: 10_000 }, { network: "avalanche", currency: "AVAX", amount: 3000 },
    ]);
    expect(seen.silent).toEqual([]);
    // With no server to ask, of Base there is no more to tell than what is held.
    expect(seen.unread).toEqual(["base"]);
    expect(seen.moves.map(brief)).toEqual([
      { currency: "ETH", time: 9000, from: [`${ME} 1500000`], to: [`${SHOP} 1500000`], fee: `42 ETH ${ME}` },
      { currency: "ETH", time: 8000, from: [`${SHOP} 250000`], to: [`${ME} 250000`], fee: `21 ETH ${SHOP}` },
      { currency: "USDT", time: 7000, from: [`${ME} 1250`], to: [`${SHOP} 1250`], fee: `200 ETH ${ME}` },
    ]);
    expect(seen.moves.map(({ network }) => network)).toEqual(["eth", "eth", "eth"]);
    // Ten nodes, and the index only for the networks the address was used on that it serves: of Base it is never asked what happened.
    expect(asked.filter((url) => url.includes("publicnode"))).toHaveLength(10);
    expect(asked.filter((url) => url.includes("routescan")).map((url) => /evm\/(\d+)\/.*action=(\w+)/.exec(url)!.slice(1).join(" ")).sort())
      .toEqual(["1 tokentx", "1 txlist", "43114 tokentx", "43114 txlist"]);
    expect(asked.find((url) => url.includes("routescan"))).toContain(`address=${ME}&page=1&offset=50&sort=desc`);
  });

  it("shows the first of them even when the address is new, and none of the rest", async () => {
    const seen = await look(asking(nodes({})).ask, "evm", ME, 9999);
    expect(seen).toEqual({ holdings: [{ network: "eth", currency: "ETH", amount: 0 }], moves: [], silent: [] });
  });

  it("asks the keyless index what happened only where it serves the network, and leaves the rest to the server", () => {
    // Asked on 26 December 2026, the index said "chain not supported" of Base, BNB Chain, Polygon and Arbitrum, and its own list of networks has no Optimism either.
    expect(networksOf("evm").filter(({ byServer }) => !byServer).map(({ chain }) => chain)).toEqual([1, 43114]);
    expect(networksOf("evm").filter(({ byServer }) => byServer).map(({ chain }) => chain)).toEqual([56, 8453, 42161, 10, 137, 100, 130, 4663]);
    // Solana's own nodes keep what happened for a few days.
    expect(networksOf("sol").map(({ byServer }) => byServer)).toEqual([true]);
  });

  it("asks the server once, about all the networks the address was used on, and tells whether anything there has changed since", async () => {
    const base = { ...nodes({ "base-rpc": node(10_000_000_000_000_000n, 3, { "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": 5_000_000n }), "gnosis-rpc": node(2_000_000_000_000_000_000n, 1) }) };
    const move: Move = { id: "m1", network: "base", hash: "0xf", time: 500, currency: "USDC", from: [{ address: SHOP, amount: 500 }], to: [{ address: ME, amount: 500 }] };
    const told: Parameters<AskServer>[] = [];
    const server: AskServer = async (...about) => { told.push(about); return { moves: [move], silent: [], unread: ["gnosis"] }; };
    const seen = await look(asking(base).ask, "evm", ME, 9999, server);
    expect(seen).toEqual({
      holdings: [
        { network: "eth", currency: "ETH", amount: 0 }, { network: "base", currency: "ETH", amount: 10_000 }, { network: "base", currency: "USDC", amount: 500 },
        // The coin of Gnosis is DAI brought there, and goes by its name.
        { network: "gnosis", currency: "DAI", amount: 200 },
      ],
      moves: [move], silent: [], unread: ["gnosis"],
    });
    expect(told).toHaveLength(1);
    expect(told[0]![0]).toBe(ME);
    expect(told[0]![1].map(({ network }) => network)).toEqual(["base", "gnosis"]);

    // Nothing has changed: the same is said of both. A token more on one of them, or a transaction sent: only of that one something else.
    const states = async (answers: Record<string, unknown>) => {
      await look(asking({ ...base, ...answers }).ask, "evm", ME, 9999, server);
      return told.at(-1)![1].map(({ state }) => state);
    };
    const [onBase, onGnosis] = told[0]![1].map(({ state }) => state);
    expect(onBase).not.toBe(onGnosis);
    expect(await states({})).toEqual([onBase, onGnosis]);
    const [more, same] = await states({ "https://base-rpc.publicnode.com": node(10_000_000_000_000_000n, 3, { "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": 6_000_000n }) });
    expect([more === onBase, same]).toEqual([false, onGnosis]);
    const [still, sent] = await states({ "https://gnosis-rpc.publicnode.com": node(2_000_000_000_000_000_000n, 2) });
    expect([still, sent === onGnosis]).toEqual([onBase, false]);
  });

  it("says that the networks the server was asked about told nothing this time, when it can't be reached", async () => {
    const answers = nodes({ "base-rpc": node(10_000_000_000_000_000n, 3), "ethereum-rpc": node(2_000_000_000_000_000_000n, 5), "robinhood-rpc": node(0n, 0, { "0x5fc5360d0400a0fd4f2af552add042d716f1d168": 1_500_000n }) });
    const seen = await look(asking({ ...answers, [scan(1, "txlist")]: txlist, [scan(1, "tokentx")]: tokentx }).ask, "evm", ME, 9999, () => Promise.reject(new Error("offline")));
    expect(seen.silent).toEqual(["base", "robinhood"]);
    expect(seen.unread).toBeUndefined();
    expect(seen.moves).toHaveLength(3);
    expect(seen.holdings.slice(-2)).toEqual([{ network: "robinhood", currency: "ETH", amount: 0 }, { network: "robinhood", currency: "USDG", amount: 150 }]);
  });

  it("doesn't trouble the server about an address that was used only where the phone asks for itself", async () => {
    let times = 0;
    const seen = await look(asking(nodes({})).ask, "evm", ME, 9999, async () => { times += 1; return { moves: [], silent: [], unread: [] }; });
    expect([times, seen.unread]).toEqual([0, undefined]);
  });

  it("knows each token by a contract written the way it is compared: in small letters", () => {
    for (const { id } of networksOf("evm")) for (const contract of Object.keys(TOKENS[id])) expect(contract).toMatch(/^0x[0-9a-f]{40}$/);
  });

  it("says which networks told what is held but not what happened", async () => {
    const { ask, asked } = asking({
      ...nodes({
        "ethereum-rpc": node(1_000_000_000_000_000_000n, 1), "bsc-rpc": node(3_000_000_000_000_000_000n, 2),
        "avalanche-c-chain-rpc": node(3_000_000_000_000_000_000n, 2), "polygon-bor-rpc": new AskError(500),
      }),
      [scan(1, "txlist")]: new AskError(429),
      // A refusal in the index's own words, where the list would be: the very answer it gave about Base.
      [scan(43114, "txlist")]: { status: "0", message: "chain not supported", result: null },
    });
    const seen = await look(ask, "evm", ME, 9999);
    expect(seen.holdings).toEqual([
      { network: "eth", currency: "ETH", amount: 1_000_000 }, { network: "bnb", currency: "BNB", amount: 300_000 }, { network: "avalanche", currency: "AVAX", amount: 3000 },
    ]);
    // BNB Chain told what is held, and there is nobody to ask the rest: that is no silence of this time.
    expect(seen.silent).toEqual(["eth", "avalanche"]);
    expect(seen.unread).toEqual(["bnb"]);
    expect(seen.moves).toEqual([]);
    expect(asked.some((url) => url.includes("/evm/56/"))).toBe(false);
  });

  it("fails only when no node answers at all", async () => {
    await expect(look(asking({}).ask, "evm", ME, 9999)).rejects.toBeInstanceOf(AskError);
  });
});

describe("an address of Solana", () => {
  const ME = "5mg1LQUQjrqp5GN7dT5L98ZbdWhbR5GJtzKz1fMjSTjZ";
  const NODE = "https://solana-rpc.publicnode.com";
  const TOKEN = Object.fromEntries(Object.entries(TOKENS.sol).map(([, [currency]], i) => [currency, solanaAccounts(ME)[i]!]));
  /** A node that knows these accounts: the wallet by its lamports, each of its tokens by how much is there. */
  const node = (lamports: number | null, tokens: Record<string, string> = {}) => {
    const asked: { method: string; params: [string[], object] }[] = [];
    const ask: Ask = async (url, body) => {
      if (url !== NODE) throw new AskError(404);
      const question = body as { method: string; params: [string[], object] };
      asked.push(question);
      return {
        jsonrpc: "2.0", id: 1,
        result: { context: { slot: 1 }, value: question.params[0].map((account) => {
          if (account === ME) return lamports === null ? null : { lamports, data: ["", "base64"], owner: "11111111111111111111111111111111" };
          const held = Object.entries(tokens).find(([currency]) => TOKEN[currency] === account)?.[1];
          return held === undefined ? null : { lamports: 2_039_280, data: { program: "spl-token", parsed: { type: "account", info: { owner: ME, tokenAmount: { amount: held, decimals: 6 } } } } };
        }) },
      };
    };
    return { ask, asked };
  };

  it("holds its coin and the tokens the app tells apart, each in an account of its own: ten of them are asked about at a time", async () => {
    const { ask, asked } = node(2_500_000_000, { USDC: "12340000", SOL: "500000000", BONK: "0", JTO: "1500000000" });
    const seen = await look(ask, "sol", ME, 9000);
    // What of the coin is kept as a token is the coin all the same.
    expect(seen.holdings).toEqual([{ network: "sol", currency: "SOL", amount: 30_000 }, { network: "sol", currency: "USDC", amount: 1234 }, { network: "sol", currency: "JTO", amount: 150 }]);
    expect(asked.map(({ method, params }) => [method, params[0].length, params[1]])).toEqual([
      ["getMultipleAccounts", 10, { encoding: "jsonParsed", commitment: "confirmed" }], ["getMultipleAccounts", 10, { encoding: "jsonParsed", commitment: "confirmed" }],
    ]);
    expect(asked.flatMap(({ params }) => params[0])).toEqual([ME, ...solanaAccounts(ME)]);
    // With no server to ask, there is no more to tell than what is held.
    expect([seen.moves, seen.silent, seen.unread]).toEqual([[], [], ["sol"]]);
  });

  it("has the server asked what happened: at the wallet, and at every account of a token it has, each by itself", async () => {
    const move: Move = { id: "m1", network: "sol", hash: "h", time: 500, currency: "USDC", from: [{ address: "a", amount: 500 }], to: [{ address: ME, amount: 500 }] };
    const told: Parameters<AskServer>[] = [];
    // Told of twice, once by each list it is on, it is one move.
    const server: AskServer = async (...about) => { told.push(about); return { moves: [{ ...move, id: "m0", time: 400 }, move, move], silent: [], unread: [] }; };
    const held = { USDC: "12340000", BONK: "0" };
    const seen = await look(node(2_500_000_000, held).ask, "sol", ME, 9000, server);
    expect(seen.moves.map(({ id }) => id)).toEqual(["m1", "m0"]);
    expect([seen.silent, seen.unread]).toEqual([[], undefined]);
    expect(told[0]![0]).toBe(ME);
    // One that is empty now had something once.
    expect(told[0]![1].map(({ network, account }) => [network, account])).toEqual([["sol", undefined], ["sol", TOKEN.USDC], ["sol", TOKEN.BONK]]);

    // What each says changes when what is there does, and only then: the others needn't be asked about.
    const states = async (lamports: number, tokens: Record<string, string>) => {
      await look(node(lamports, tokens).ask, "sol", ME, 9000, server);
      return told.at(-1)![1].map(({ state }) => state);
    };
    const [wallet, dollars, bonk] = told[0]![1].map(({ state }) => state);
    expect(await states(2_500_000_000, held)).toEqual([wallet, dollars, bonk]);
    const [still, more, same] = await states(2_500_000_000, { ...held, USDC: "13000000" });
    expect([still, more === dollars, same]).toEqual([wallet, false, bonk]);
    const [cheaper, ...rest] = await states(2_499_995_000, held);
    expect([cheaper === wallet, rest]).toEqual([false, [dollars, bonk]]);
  });

  it("says that nothing was told this time when the server can't be reached, and what is held all the same", async () => {
    const seen = await look(node(1_000_000_000).ask, "sol", ME, 9000, () => Promise.reject(new Error("offline")));
    expect(seen).toEqual({ holdings: [{ network: "sol", currency: "SOL", amount: 10_000 }], moves: [], silent: ["sol"] });
    const unread = await look(node(1_000_000_000).ask, "sol", ME, 9000, async () => ({ moves: [], silent: [], unread: ["sol"] }));
    expect([unread.silent, unread.unread]).toEqual([[], ["sol"]]);
  });

  it("is nothing to ask about where it was never used", async () => {
    let times = 0;
    const seen = await look(node(null).ask, "sol", ME, 9000, async () => { times += 1; return { moves: [], silent: [], unread: [] }; });
    expect(seen).toEqual({ holdings: [{ network: "sol", currency: "SOL", amount: 0 }], moves: [], silent: [] });
    expect(times).toBe(0);
    // Tokens may lie there with no coin at all to send them with.
    await look(node(null, { USDT: "5000000" }).ask, "sol", ME, 9000, async (_, used) => { times += used.length; return { moves: [], silent: [], unread: [] }; });
    expect(times).toBe(2);
  });

  it("fails when the node refuses, or tells of fewer accounts than it was asked about", async () => {
    const refusing = index({ [NODE]: { jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Request blocked" } } });
    await expect(look(refusing.ask, "sol", ME, 9000)).rejects.toBeInstanceOf(AskError);
    const short = index({ [NODE]: { jsonrpc: "2.0", id: 1, result: { value: [null] } } });
    await expect(look(short.ask, "sol", ME, 9000)).rejects.toBeInstanceOf(AskError);
  });
});
