import { describe, expect, it } from "vitest";
import { type Ask, AskError, type Move, NoWayBack, listOf, listed, look, lookBack, moveId, tronAddress, withEarlier } from "../../src/chains/index.ts";

/** An index that answers as `answer` says, and keeps what it was asked. */
function asking(answer: (url: string) => unknown): { ask: Ask; asked: string[] } {
  const asked: string[] = [];
  return { asked, ask: async (url) => { asked.push(url); return answer(url); } };
}
const NOW = 2_000_000_000;
const count = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("a list of an address", () => {
  it("is called by its network, and by the place of a token as well where each is asked about apart", () => {
    expect([listOf("ton"), listOf("sol", "Place1")]).toEqual(["ton", "sol/Place1"]);
    expect([listed("ton"), listed("sol/Place1")]).toEqual([{ network: "ton" }, { network: "sol", account: "Place1" }]);
  });

  it("is read back by the phone only where the phone reads it: the rest is for our server, and what nobody knows is for no one", async () => {
    const { ask, asked } = asking(() => ({}));
    for (const name of ["base", "sol", "sol/Place1", "doge"]) await expect(lookBack(ask, "0xme", name, "100", NOW)).rejects.toBeInstanceOf(NoWayBack);
    expect(asked).toEqual([]);
  });
});

describe("what came before the latest at TON", () => {
  const ME = "0:1111111111111111111111111111111111111111111111111111111111111111";
  const DAN = "0:2222222222222222222222222222222222222222222222222222222222222222";
  const event = (n: number) => ({
    event_id: `e${n}`, timestamp: 100_000 - n, is_scam: false, extra: 0,
    actions: [{ type: "TonTransfer", status: "ok", TonTransfer: { sender: { address: DAN }, recipient: { address: ME }, amount: 1_000_000_000 } }],
  });
  const base = `https://tonapi.io/v2/accounts/${ME}`;
  const index = (pages: Record<string, unknown>) => asking((url) => {
    if (url === base) return { address: ME, balance: 5_000_000_000, status: "active" };
    if (url === `${base}/jettons`) return { balances: [] };
    const page = pages[url.slice(`${base}/events?`.length)];
    if (page === undefined) throw new AskError(404);
    return page;
  });

  it("is where the index says its next ones begin, when it gave as many as it was asked for", async () => {
    const { ask } = index({ "limit=50": { events: count(50).map(event), next_from: 777 } });
    const seen = await look(ask, "ton", ME, NOW);
    expect([seen.moves.length, seen.read]).toEqual([50, { ton: { from: "777", since: 100_000 - 49 } }]);
    // Fewer than it was asked for: there is no more.
    const few = await look(index({ "limit=50": { events: count(49).map(event), next_from: 778 } }).ask, "ton", ME, NOW);
    expect(few.read).toEqual({ ton: null });
  });

  it("is asked for a hundred at a time, from that place on, until a page isn't full", async () => {
    const { ask, asked } = index({
      "limit=100&before_lt=777": { events: count(100).map((n) => event(50 + n)), next_from: 555 },
      "limit=100&before_lt=555": { events: count(30).map((n) => event(150 + n)), next_from: 0 },
    });
    const first = await lookBack(ask, ME, "ton", "777", NOW);
    expect([first.moves.length, first.reach]).toEqual([100, { from: "555", since: 100_000 - 149 }]);
    const second = await lookBack(ask, ME, "ton", first.reach!.from, NOW);
    expect([second.moves.length, second.reach]).toEqual([30, null]);
    expect(asked).toEqual([`${base}/events?limit=100&before_lt=777`, `${base}/events?limit=100&before_lt=555`]);
    // Every one of them once.
    expect(new Set([...first.moves, ...second.moves].map(({ id }) => id)).size).toBe(130);
  });

  it("is not asked for from a place that is none", async () => {
    const { ask, asked } = index({});
    for (const from of ["", "abc", "12&limit=1000", "-5"]) await expect(lookBack(ask, ME, "ton", from, NOW)).rejects.toBeInstanceOf(NoWayBack);
    expect(asked).toEqual([]);
  });
});

describe("what came before the latest at Bitcoin and Litecoin", () => {
  const ME = "bc1qme";
  const id = (n: number) => n.toString(16).padStart(64, "0");
  const tx = (n: number, confirmed = true) => ({
    txid: id(n), fee: 100, status: confirmed ? { confirmed: true, block_time: 900_000 - n } : { confirmed: false },
    vin: [{ prevout: { scriptpubkey_address: "bc1qother", value: 5000 } }], vout: [{ scriptpubkey_address: ME, value: 4900 }],
  });
  const info = { address: ME, chain_stats: { funded_txo_sum: 150_000, spent_txo_sum: 100_000 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 } };

  it("is asked for by the last transaction that is in a block, when the index gave a full page", async () => {
    const full = asking((url) => (url.endsWith("/txs") ? [tx(1000, false), ...count(50).map((n) => tx(n))] : info));
    const seen = await look(full.ask, "btc", ME, NOW);
    expect([seen.moves.length, seen.read]).toEqual([51, { btc: { from: id(49), since: 900_000 - 49 } }]);
    // A page that isn't full is the last one.
    const few = asking((url) => (url.endsWith("/txs") ? [tx(1000, false), ...count(24).map((n) => tx(n))] : info));
    expect((await look(few.ask, "btc", ME, NOW)).read).toEqual({ btc: null });
  });

  it("comes twenty-five at a time, and from the second index when the first doesn't answer", async () => {
    const { ask, asked } = asking((url) => {
      if (url.startsWith("https://mempool.space")) throw new AskError(503);
      return url.endsWith(id(49)) ? count(25).map((n) => tx(50 + n)) : url.endsWith(id(74)) ? count(7).map((n) => tx(75 + n)) : [];
    });
    const first = await lookBack(ask, ME, "btc", id(49), NOW);
    expect([first.moves.length, first.reach]).toEqual([25, { from: id(74), since: 900_000 - 74 }]);
    const second = await lookBack(ask, ME, "btc", id(74), NOW);
    expect([second.moves.length, second.reach]).toEqual([7, null]);
    expect(asked.slice(0, 2)).toEqual([`https://mempool.space/api/address/${ME}/txs/chain/${id(49)}`, `https://blockstream.info/api/address/${ME}/txs/chain/${id(49)}`]);
    // A full page that was the last is followed by an empty one.
    expect(await lookBack(ask, ME, "btc", id(81), NOW)).toEqual({ moves: [], reach: null });
  });

  it("fails when no index answers, and is not asked for from a place that is none", async () => {
    const down = asking(() => { throw new AskError(503); });
    await expect(lookBack(down.ask, ME, "btc", id(1), NOW)).rejects.toBeInstanceOf(AskError);
    for (const from of ["", "t1", id(1).toUpperCase().replace(/0/g, "A"), `${id(1)}/../x`]) await expect(lookBack(down.ask, ME, "btc", from, NOW)).rejects.toBeInstanceOf(NoWayBack);
    expect(down.asked).toHaveLength(2);
  });

  it("is Litecoin's the same way, at Litecoin's own index", async () => {
    const { ask, asked } = asking(() => count(25).map((n) => tx(n)));
    const page = await lookBack(ask, "ltc1qme", "ltc", id(3), NOW);
    expect([page.moves[0]!.currency, page.moves[0]!.network, page.reach?.from]).toEqual(["LTC", "ltc", id(24)]);
    expect(asked).toEqual([`https://litecoinspace.org/api/address/ltc1qme/txs/chain/${id(3)}`]);
  });
});

describe("what came before the latest at TRON", () => {
  // The contract of tether: an address like any other here, and the token the app tells apart.
  const ME = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
  const ME_HEX = "41a614f803b6fd780986a42c78ec9c7f77e6ded13c";
  const SHOP_HEX = "41b234441a8e237b42991028c7b77d17515c7051da";
  const SHOP = tronAddress(SHOP_HEX);
  const base = `https://api.trongrid.io/v1/accounts/${ME}`;
  const coin = (name: string, at: number) => ({
    txID: name, block_timestamp: at, ret: [{ contractRet: "SUCCESS", fee: 1_100_000 }],
    raw_data: { contract: [{ type: "TransferContract", parameter: { value: { owner_address: ME_HEX, to_address: SHOP_HEX, amount: 1_000_000 } } }] },
  });
  const token = (name: string, at: number) => ({ transaction_id: name, block_timestamp: at, from: SHOP, to: ME, value: "5000000", type: "Transfer", token_info: { address: ME, symbol: "USDT", decimals: 6 } });
  const index = (own: (query: URLSearchParams) => unknown[], tokens: (query: URLSearchParams) => unknown[]) => asking((url) => {
    const at = new URL(url);
    if (at.pathname.endsWith("/transactions/trc20")) return { data: tokens(at.searchParams) };
    if (at.pathname.endsWith("/transactions")) return { data: own(at.searchParams) };
    return { success: true, data: [{ balance: 1_500_000, trc20: [] }] };
  });

  it("is everything down to where the list that was cut off ends: the other list tells of earlier times, and those are shown with the latest all the same", async () => {
    // Fifty of the token, the last of them at 99 951 000; and three of the coin, one of them long before.
    const { ask, asked } = index(() => [coin("n1", 99_990_000), coin("n2", 99_960_500), coin("n3", 50_000_000)], () => count(50).map((n) => token(`k${n}`, 100_000_000 - n * 1000)));
    const seen = await look(ask, "tron", ME, NOW);
    expect([seen.moves.length, seen.read]).toEqual([53, { tron: { from: "99951000", since: 99_951 } }]);
    expect(asked.slice(1)).toEqual([`${base}/transactions?limit=50&only_confirmed=true`, `${base}/transactions/trc20?limit=50&only_confirmed=true`]);
    // Neither was cut off: this is all there is.
    const all = index(() => [coin("n1", 99_990_000)], () => count(49).map((n) => token(`k${n}`, 100_000_000 - n * 1000)));
    expect((await look(all.ask, "tron", ME, NOW)).read).toEqual({ tron: null });
  });

  it("is asked for up to that moment, two hundred of each list, and only what both tell whole is taken", async () => {
    // Up to 99 951 000 the token has 300 more, a second apart; the coin has two, one of them from long before.
    const tokens = count(300).map((n) => token(`t${n}`, 99_951_000 - n * 1000));
    const coins = [coin("n2", 99_900_500), coin("n3", 50_000_000)];
    const upTo = (rows: { block_timestamp: number }[]) => (query: URLSearchParams) => rows.filter((row) => row.block_timestamp <= Number(query.get("max_timestamp"))).slice(0, Number(query.get("limit")));
    const { ask, asked } = index(upTo(coins), upTo(tokens));
    const first = await lookBack(ask, ME, "tron", "99951000", NOW);
    // The two hundred of the token, and the coin's that is no older than the last of them; the one from long before waits for its page.
    expect([first.moves.length, first.moves.filter(({ currency }) => currency === "TRX").length, first.reach]).toEqual([201, 1, { from: "99752000", since: 99_752 }]);
    expect(asked).toEqual([
      `${base}/transactions?limit=200&only_confirmed=true&max_timestamp=99951000`, `${base}/transactions/trc20?limit=200&only_confirmed=true&max_timestamp=99951000`,
    ]);
    // The moment a page ended at is asked about again: some of it may have been past the cut.
    const second = await lookBack(ask, ME, "tron", first.reach!.from, NOW);
    expect([second.moves.length, second.moves.filter(({ currency }) => currency === "TRX").length, second.reach]).toEqual([102, 1, null]);
    const ids = [...first.moves, ...second.moves].map(({ id }) => id);
    expect([ids.length, new Set(ids).size]).toEqual([303, 302]);
  });

  it("goes on below a moment only when nothing but that moment came: it would be asked about for ever otherwise", async () => {
    const { ask } = index(() => [], () => count(200).map((n) => token(`s${n}`, 70_000_000)));
    expect((await lookBack(ask, ME, "tron", "70000000", NOW)).reach).toEqual({ from: "69999999", since: 70_000 });
  });

  it("is not taken from an index that tells of later times than it was asked about, or of no times at all", async () => {
    const later = index(() => [coin("n9", 80_000_001)], () => []);
    await expect(lookBack(later.ask, ME, "tron", "80000000", NOW)).rejects.toBeInstanceOf(NoWayBack);
    for (const from of ["", "soon", "1e9", "80000000&limit=9"]) await expect(lookBack(later.ask, ME, "tron", from, NOW)).rejects.toBeInstanceOf(NoWayBack);
    expect(later.asked).toHaveLength(2);
    const blank = index(() => [], () => count(200).map((n) => ({ ...token(`b${n}`, 0), block_timestamp: undefined })));
    await expect(lookBack(blank.ask, ME, "tron", "80000000", NOW)).rejects.toBeInstanceOf(AskError);
  });
});

describe("what came before the latest at Ethereum, where the keyless index is asked", () => {
  const ME = "0x00000000000000000000000000000000000000aa";
  const SHOP = "0x00000000000000000000000000000000000000bb";
  const TETHER = "0xdac17f958d2ee523a2206206994597c13d831ec7";
  const sent = (block: number) => ({ hash: `0xa${block}`, blockNumber: String(block), timeStamp: String(block * 12), from: SHOP, to: ME, value: "250000000000000000", gasUsed: "21000", gasPrice: "1000000000", isError: "0" });
  const tether = (block: number) => ({ hash: `0xb${block}`, blockNumber: String(block), timeStamp: String(block * 12), from: SHOP, to: ME, value: "12500000", contractAddress: TETHER, tokenSymbol: "USDT", tokenDecimal: "6" });
  const index = (txs: unknown, transfers: unknown) => asking((url) => ({ status: "1", message: "OK", result: url.includes("action=txlist") ? txs : transfers }));
  const scan = (chain: number, action: string, more: string) => `https://api.routescan.io/v2/network/mainnet/evm/${chain}/etherscan/api?module=account&action=${action}&address=${ME}&page=1&offset=200&sort=desc${more}`;

  it("is asked for up to a block, two hundred of each list, and only what both tell whole is taken", async () => {
    // Two hundred of the coin down to block 801; and two of the token, one of them from before that.
    const { ask, asked } = index(count(200).map((n) => sent(1000 - n)), [tether(900), tether(700)]);
    const page = await lookBack(ask, ME, "eth", "1000", NOW);
    expect([page.moves.length, page.moves.filter(({ currency }) => currency === "USDT").length, page.reach]).toEqual([201, 1, { from: "801", since: 801 * 12 }]);
    expect(asked).toEqual([scan(1, "txlist", "&endblock=1000"), scan(1, "tokentx", "&endblock=1000")]);
    // On Avalanche the same, at its own number.
    const other = index([sent(5)], []);
    expect((await lookBack(other.ask, ME, "avalanche", "9", NOW)).reach).toBeNull();
    expect(other.asked[0]).toBe(scan(43114, "txlist", "&endblock=9"));
  });

  it("is not taken from an index that tells of later blocks than it was asked about, or that refuses", async () => {
    const later = index([sent(1001)], []);
    await expect(lookBack(later.ask, ME, "eth", "1000", NOW)).rejects.toBeInstanceOf(NoWayBack);
    for (const from of ["", "0x3e8", "latest", "1000&offset=9999"]) await expect(lookBack(later.ask, ME, "eth", from, NOW)).rejects.toBeInstanceOf(NoWayBack);
    expect(later.asked).toHaveLength(2);
    // A refusal comes as words where the list would be: that is no answer, and it is asked again another time.
    await expect(lookBack(index("Max rate limit reached", []).ask, ME, "eth", "1000", NOW)).rejects.toBeInstanceOf(AskError);
    // And rows that don't say which block they are in can't be gone on from.
    await expect(lookBack(index(count(200).map((n) => ({ ...sent(1000 - n), blockNumber: undefined })), []).ask, ME, "eth", "1000", NOW)).rejects.toBeInstanceOf(AskError);
  });
});

describe("earlier moves joined to the ones a device has", () => {
  const move = (hash: string, time: number, more: Partial<Move> = {}): Move => ({
    id: moveId("ton", hash, ""), network: "ton", hash, time, currency: "GRAM", from: [{ address: "other", amount: 100 }], to: [{ address: "me", amount: 100 }], ...more,
  });

  it("stand in their order, each once, and what is waiting for a block stays: an earlier page says nothing of it", () => {
    const kept = [move("p", 5000, { pending: true }), move("a", 4000), move("b", 3000)];
    const all = withEarlier(kept, [move("b", 3000, { comment: "again" }), move("d", 1000), move("c", 2000)], 10);
    expect(all.map(({ hash, pending, comment }) => [hash, pending ?? false, comment ?? ""])).toEqual([["p", true, ""], ["a", false, ""], ["b", false, "again"], ["c", false, ""], ["d", false, ""]]);
  });

  it("are the newest of them when there is room for only so many", () => {
    const all = withEarlier([move("a", 4000), move("b", 3000)], [move("c", 2000), move("d", 1000)], 3);
    expect(all.map(({ hash }) => hash)).toEqual(["a", "b", "c"]);
  });
});
