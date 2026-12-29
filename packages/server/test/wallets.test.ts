import { beforeEach, describe, expect, it } from "vitest";
import { type Move, type Network, TOKENS } from "../../core/src/chains/index.ts";
import { NotOpen, movesTold, questionsAbout } from "../src/index.ts";
import { type User, World, code } from "./world.ts";

const ME = "0x1111111111111111111111111111111111111111";
const SHOP = "0x2222222222222222222222222222222222222222";
const DEX = "0x3333333333333333333333333333333333333333";
const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
/** An address of Solana, and where it keeps its dollars. */
const [WALLET, PURSE] = ["5mg1LQUQjrqp5GN7dT5L98ZbdWhbR5GJtzKz1fMjSTjZ", "AaZjPmYu6r8XwzHXcMhnpPM4on5pK8mMY5NWxM7My2j1"];

/** A transfer in the index's own words. */
const transfer = (hash: string, category: string, from: string, to: string | null, value: bigint, more: { at?: string; block?: number; contract?: string; part?: string } = {}) => ({
  blockNum: `0x${(more.block ?? 1).toString(16)}`, uniqueId: `${hash}:${more.part ?? category}`, hash, from, to, value: 1, erc721TokenId: null, erc1155Metadata: [], tokenId: null, asset: "ETH", category,
  rawContract: { value: `0x${value.toString(16)}`, address: more.contract ?? null, decimal: "0x12" }, metadata: { blockTimestamp: more.at ?? "2026-12-20T10:00:00.000Z" },
});
const token = (hash: string, from: string, to: string, value: bigint, more: { at?: string; contract?: string; part?: string } = {}) => transfer(hash, "erc20", from, to, value, { contract: USDC, part: "log:7", ...more });
const WEI = 10n ** 18n;
const DOLLARS = Object.keys(TOKENS.sol)[0]!;
const at = (iso: string) => Date.parse(iso) / 1000;
const brief = ({ currency, time, from, to }: Move) => `${currency} ${from[0]!.address.slice(0, 4)}→${to[0]!.address.slice(0, 4)} ${to[0]!.amount} @${time}`;

describe("what the index tells of an address", () => {
  it("is put into the app's words: what came, what left, and what a contract sent back, newest first", () => {
    const moves = movesTold("base", [
      { transfers: [
        transfer("0xa", "external", SHOP.toUpperCase().replace("0X", "0x"), ME, WEI / 2n, { at: "2026-12-22T10:00:00.000Z" }),
        // The other half of a trade: the coin of the network, which a contract gave for the token.
        transfer("0xb", "internal", DEX, ME, WEI / 100n, { at: "2026-12-21T10:00:00.000Z", part: "internal:0_1" }),
        // A token anyone can make, and what is too little to be anything.
        token("0xc", SHOP, ME, 900_000_000n, { contract: "0x00000000000000000000000000000000000000ff" }), token("0xd", SHOP, ME, 1n),
      ] },
      { transfers: [
        token("0xb", ME, DEX, 30_000_000n, { at: "2026-12-21T10:00:00.000Z" }), token("0xe", ME, SHOP, 12_500_000n, { at: "2026-12-23T02:48:14.000Z", contract: USDC.toUpperCase().replace("0X", "0x") }),
        // A contract was made: there is nobody at the other end.
        transfer("0xf", "external", ME, null, WEI),
      ] },
    ]);
    expect(moves.map(brief)).toEqual([
      `USDC 0x11→0x22 1250 @${at("2026-12-23T02:48:14Z")}`, `ETH 0x22→0x11 500000 @${at("2026-12-22T10:00:00Z")}`,
      ...[`USDC 0x11→0x33 3000 @${at("2026-12-21T10:00:00Z")}`, `ETH 0x33→0x11 10000 @${at("2026-12-21T10:00:00Z")}`].sort((a, b) => moves.map(brief).indexOf(a) - moves.map(brief).indexOf(b)),
    ]);
    expect(moves.every(({ network, fee, pending }) => network === "base" && fee === undefined && pending === undefined)).toBe(true);
    // The two halves of the trade are of one transaction, and two moves.
    expect(moves.filter(({ hash }) => hash === "0xb").map(({ id }) => id)).toHaveLength(2);
    expect(new Set(moves.map(({ id }) => id)).size).toBe(4);
  });

  it("is one move when an address sent something to itself, though it is told as come and as left", () => {
    const own = token("0xa", ME, ME, 5_000_000n);
    expect(movesTold("base", [{ transfers: [own] }, { transfers: [own] }])).toHaveLength(1);
    // Two transfers of one token in one transaction are two.
    expect(movesTold("base", [{ transfers: [] }, { transfers: [token("0xa", ME, SHOP, 5_000_000n), token("0xa", ME, SHOP, 5_000_000n, { part: "log:9" })] }])).toHaveLength(2);
  });

  it("goes no further back than one list does", () => {
    const day = (n: number) => new Date(Date.UTC(2026, 11, 20) - n * 86_400_000).toISOString();
    const came = Array.from({ length: 50 }, (_, i) => token(`0xc${i}`, SHOP, ME, 1_000_000n, { at: day(i * 2) }));
    const left = Array.from({ length: 50 }, (_, i) => token(`0xd${i}`, ME, SHOP, 2_000_000n, { at: day(i) }));
    const moves = movesTold("base", [{ transfers: came }, { transfers: left }]);
    expect(moves).toHaveLength(50);
    // The older half of what came would stand there alone, as if nothing had been spent in all that time.
    expect(Math.min(...moves.map(({ time }) => time))).toBeGreaterThanOrEqual(at(day(49)));
    expect(moves.filter(({ to }) => to[0]!.address === ME)).toHaveLength(17);
  });

  it("has its time by the network's own clock where the index leaves it out", () => {
    const usdc = "0x078d782b760474a361dda0af3839290b0ef57ad6";
    const late = { ...transfer("0xa", "erc20", SHOP, ME, 7_000_000n, { block: 990, contract: usdc, part: "log:1" }), metadata: { blockTimestamp: null } };
    expect(movesTold("unichain", [{ transfers: [late] }, { transfers: [] }, { number: "0x3e8", timestamp: "0x1388" }]).map(brief)).toEqual([`USDC 0x22→0x11 700 @${5000 - 10}`]);
    // Without the clock, and anywhere else without a time, there is no day to put it under: that is no answer.
    expect(() => movesTold("unichain", [{ transfers: [late] }, { transfers: [] }, null])).toThrow("without a time");
    expect(() => movesTold("base", [{ transfers: [{ ...token("0xa", SHOP, ME, 7_000_000n), metadata: null }] }, { transfers: [] }])).toThrow("without a time");
    expect(() => movesTold("base", [{ transfers: [] }, {}])).toThrow("no list");
  });
});

describe("the questions", () => {
  it("are about what came and what left, of the coin and of the tokens the app knows", () => {
    const [came, left, ...more] = questionsAbout("base", ME) as { id: number; method: string; params: [Record<string, unknown>] }[];
    expect(more).toEqual([]);
    expect([came!.id, came!.method, came!.params[0].toAddress, came!.params[0].fromAddress]).toEqual([1, "alchemy_getAssetTransfers", ME, undefined]);
    expect([left!.id, left!.params[0].fromAddress, left!.params[0].toAddress]).toEqual([2, ME, undefined]);
    expect(came!.params[0]).toMatchObject({ category: ["external", "erc20", "internal"], contractAddresses: Object.keys(TOKENS.base), maxCount: "0x32", order: "desc", withMetadata: true, excludeZeroValue: true });
  });

  it("leave out what a network's index refuses to be asked, and ask the clock where it is needed", () => {
    const asked = (network: Network) => (questionsAbout(network, ME) as { method: string; params: [{ category?: string[] }] }[]).map(({ method, params }) => params[0].category?.join(" ") ?? method);
    expect(asked("gnosis")).toEqual(["external erc20", "external erc20"]);
    expect(asked("unichain")).toEqual(["external erc20", "external erc20", "eth_getBlockByNumber"]);
    expect(asked("robinhood")).toEqual(["external erc20 internal", "external erc20 internal"]);
  });

  it("are one on Solana: its latest transactions as they are, for there is no list of transfers", () => {
    expect(questionsAbout("sol", WALLET)).toEqual([{
      jsonrpc: "2.0", id: 1, method: "getTransactionsForAddress",
      // Of a version later than is named here none is told, nor any other on the list: the network has had two so far, and makes more of the second.
      params: [WALLET, { transactionDetails: "full", encoding: "json", maxSupportedTransactionVersion: 9, sortOrder: "desc", limit: 50, commitment: "confirmed", filters: { status: "succeeded" } }],
    }]);
  });
});

describe("a phone that asks what happened", () => {
  let world: World;
  let anna: User;
  /** Which networks were asked about, in order. */
  let asked: Network[];
  beforeEach(() => {
    world = new World();
    anna = world.user(1, "Anna");
    asked = [];
    world.index = async (network) => {
      asked.push(network);
      if (network === "polygon") throw new NotOpen("polygon");
      if (network === "bnb") throw new Error("busy");
      return [{ transfers: [] }, { transfers: network === "base" ? [token("0xe", ME, SHOP, 12_500_000n)] : [] }, null];
    };
  });
  const counted = () => Object.fromEntries(world.rows<{ event: string; n: number }>("SELECT event, n FROM stats WHERE event LIKE 'wallet%'").map(({ event, n }) => [event, n]));

  it("is told of every network it names: what happened, that there was no answer, or that nobody can ask", async () => {
    const said = await anna.call("wallet_moves", { address: ME, networks: ["base", "polygon", "bnb", "arbitrum", "base"] });
    expect(said.moves.map(brief)).toEqual([`USDC 0x11→0x22 1250 @${at("2026-12-20T10:00:00Z")}`]);
    expect([said.silent, said.unread]).toEqual([["bnb"], ["polygon"]]);
    // Each once, however often it was named.
    expect(asked).toEqual(["base", "polygon", "bnb", "arbitrum"]);
    expect(counted()).toEqual({ wallet_looks: 4, wallet_looks_failed: 1 });
  });

  it("is told that nobody can ask where the host has no key, and that costs nothing", async () => {
    world.index = null;
    expect(await anna.call("wallet_moves", { address: ME, networks: ["base", "gnosis"] })).toEqual({ moves: [], silent: [], unread: ["base", "gnosis"] });
    expect(await anna.call("wallet_moves", { address: ME, networks: [] })).toEqual({ moves: [], silent: [], unread: [] });
    expect([counted(), world.rows("SELECT key FROM limits WHERE key LIKE 'wallet/%'")]).toEqual([{}, []]);
  });

  it("asks about an address, on the networks that are for the server to ask, and about nothing else", async () => {
    const ask = (input: Record<string, unknown>) => code(anna.call("wallet_moves", { address: ME, networks: ["base"], ...input }));
    expect(await ask({ address: "vitalik.eth" })).toBe("bad_request: address");
    expect(await ask({ address: ME.replace("0x1", "0xA") })).toBe("bad_request: address");
    expect(await ask({ networks: "base" })).toBe("bad_request: networks");
    // These the phone asks about by itself.
    for (const network of ["eth", "avalanche", "sol", "ton", "plasma", 7]) expect(await ask({ networks: [network] })).toBe("bad_request: networks");
    expect(asked).toEqual([]);
  });

  it("asks about an address of Solana, and about each place where it keeps a token by itself", async () => {
    const questions: unknown[] = [];
    const lists: Record<string, object[]> = {
      [WALLET]: [{ blockTime: 5000, transaction: { signatures: ["h1"], message: { accountKeys: [WALLET, "shop"], instructions: [] } }, meta: { err: null, fee: 5000, preBalances: [2e9, 0], postBalances: [1.5e9 - 5000, 5e8] } }],
      [PURSE]: [{
        blockTime: 4000, transaction: { signatures: ["h2"], message: { accountKeys: ["friend", "theirs", PURSE], instructions: [] } },
        meta: {
          err: null, fee: 5000, preBalances: [1e9, 2039280, 2039280], postBalances: [1e9 - 5000, 2039280, 2039280],
          preTokenBalances: [[1, "friend", "9000000"], [2, WALLET, "0"]].map(([accountIndex, owner, amount]) => ({ accountIndex, owner, mint: DOLLARS, uiTokenAmount: { amount, decimals: 6 } })),
          postTokenBalances: [[1, "friend", "0"], [2, WALLET, "9000000"]].map(([accountIndex, owner, amount]) => ({ accountIndex, owner, mint: DOLLARS, uiTokenAmount: { amount, decimals: 6 } })),
        },
      }],
    };
    world.index = async (network, asked) => {
      questions.push([network, ...asked.map((one) => (one as { params: [string] }).params[0])]);
      return asked.map((one) => ({ data: lists[(one as { params: [string] }).params[0]], paginationToken: null }));
    };
    const seen = async (input: object) => (await anna.call("wallet_moves", { address: WALLET, networks: ["sol"], ...input })).moves.map(({ network, currency, from, to, time }) => [network, currency, from[0], to[0], time]);
    expect(await seen({})).toEqual([["sol", "SOL", { address: WALLET, amount: 5000 }, { address: "shop", amount: 5000 }, 5000]]);
    expect(await seen({ account: PURSE })).toEqual([["sol", "USDC", { address: "friend", amount: 900 }, { address: WALLET, amount: 900 }, 4000]]);
    expect(questions).toEqual([["sol", WALLET], ["sol", PURSE]]);
    expect(counted()).toEqual({ wallet_looks: 2 });
    // An answer that is no list is none.
    world.index = async () => [{ error: "busy" }];
    expect(await anna.call("wallet_moves", { address: WALLET, networks: ["sol"] })).toEqual({ moves: [], silent: ["sol"], unread: [] });

    const ask = (input: Record<string, unknown>) => code(anna.call("wallet_moves", { address: WALLET, networks: ["sol"], ...input }));
    // Each kind of address has networks of its own, and only on this one there is more than one place to ask about.
    expect(await ask({ networks: ["sol", "base"] })).toBe("bad_request: networks");
    expect(await ask({ address: ME, networks: ["base"], account: PURSE })).toBe("bad_request: account");
    for (const account of ["", 7, null, `${PURSE}x`, PURSE.replace("A", "0")]) expect(await ask({ account })).toBe("bad_request: account");
    for (const address of ["", WALLET.slice(0, 31), WALLET.replace("5", "l")]) expect(await ask({ address })).toBe("bad_request: address");
  });

  it("may ask sixty times in a row, and then once every five minutes; the others aren't held up by it", async () => {
    const eight = ["bnb", "base", "arbitrum", "optimism", "polygon", "gnosis", "unichain", "robinhood"];
    for (let i = 0; i < 7; i += 1) await anna.call("wallet_moves", { address: ME, networks: eight });
    expect(asked).toHaveLength(56);
    const said = await anna.call("wallet_moves", { address: ME, networks: eight });
    expect(asked).toHaveLength(60);
    // The four that weren't asked say so, along with the one that is busy.
    expect(new Set(said.silent)).toEqual(new Set(["bnb", "polygon", "gnosis", "unichain", "robinhood"]));
    expect(await anna.call("wallet_moves", { address: ME, networks: ["base"] })).toEqual({ moves: [], silent: ["base"], unread: [] });
    world.ms += 5 * 60_000;
    expect((await anna.call("wallet_moves", { address: ME, networks: ["base"] })).moves).toHaveLength(1);
    expect((await world.user(2, "Boris").call("wallet_moves", { address: ME, networks: ["base"] })).moves).toHaveLength(1);
  });

  it("is told nothing more today once everyone together has asked as often as the key allows", async () => {
    world.sqlite.exec("INSERT INTO stats (day, event, n) VALUES ('2026-12-22', 'wallet_looks', 3999)");
    expect((await anna.call("wallet_moves", { address: ME, networks: ["base", "gnosis"] })).silent).toEqual(["gnosis"]);
    expect((await anna.call("wallet_moves", { address: ME, networks: ["gnosis"] })).silent).toEqual(["gnosis"]);
    expect(asked).toEqual(["base"]);
    world.ms += 86_400_000;
    expect((await anna.call("wallet_moves", { address: ME, networks: ["gnosis"] })).silent).toEqual([]);
  });

  it("leaves no trace of the address: it isn't written down anywhere", async () => {
    await anna.call("wallet_moves", { address: ME, networks: ["base", "gnosis"] });
    const tables = world.rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map(({ name }) => name);
    expect(tables.length).toBeGreaterThan(10);
    for (const table of tables) expect(JSON.stringify(world.rows(`SELECT * FROM "${table}"`)).toLowerCase()).not.toContain(ME.slice(2));
  });
});
