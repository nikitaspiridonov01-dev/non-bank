import { describe, expect, it } from "vitest";
import { type Move, TOKENS, WRAPPED_SOL, inBooks, toBase58 } from "../../core/src/chains/index.ts";
import { movesSolana } from "../src/solana.ts";

const [ME, SHOP, POOL, RELAY, STRANGER] = ["Me111", "Shop1", "Pooo1", "Re1ay", "Stran"].map((name) => name.padEnd(44, "1")) as [string, string, string, string, string];
const USDC = Object.entries(TOKENS.sol).find(([, [currency]]) => currency === "USDC")![0];
const BONK = Object.entries(TOKENS.sol).find(([, [currency]]) => currency === "BONK")![0];
const UNKNOWN = "unknown".padEnd(44, "1");
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
/** What an account of a token has to hold of the coin to be there. */
const PLACE = 2_039_280;
const SOL = 1_000_000_000;

interface Told {
  /** What each address had of the coin before and after, in lamports. Who pays for the transaction comes first. */
  coin: [string, number, number][];
  /** What each had of a token before and after, in its smallest units. Null: no place for it. */
  tokens?: { owner: string | null; mint: string; before: number | null; after: number | null; decimals?: number; at?: string }[];
  fee?: number;
  memo?: string;
  hash?: string;
  time?: number | null;
  failed?: boolean;
  /** How many of the accounts of tokens are named not in the transaction itself but in a table it points to. */
  loaded?: number;
}

/** A transaction in the index's own words. */
function transaction({ coin, tokens = [], fee = 5000, memo, hash = "h1", time = 5000, failed = false, loaded = 0 }: Told): unknown {
  const kept = tokens.map(({ owner, mint, before, after, decimals = 6, at = `${owner}/${mint.slice(0, 4)}` }) => ({ owner, mint, before, after, decimals, at }));
  const named = [...coin.map(([address]) => address), ...kept.slice(0, kept.length - loaded).map(({ at }) => at), ...(memo === undefined ? [] : [MEMO])];
  const lies = (mint: string, amount: number | null) => (amount === null ? 0 : PLACE + (mint === WRAPPED_SOL ? amount : 0));
  const balances = (of: "before" | "after") => kept.flatMap(({ owner, mint, decimals, [of]: amount }, i) => (amount === null ? [] : [
    { accountIndex: coin.length + i, mint, ...(owner !== null && { owner }), programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", uiTokenAmount: { amount: String(amount), decimals, uiAmountString: "" } },
  ]));
  return {
    slot: 1, blockTime: time, version: 0,
    transaction: {
      signatures: hash ? [hash] : [],
      message: { accountKeys: named, instructions: memo === undefined ? [] : [{ programIdIndex: coin.length + kept.length, accounts: [], data: toBase58(new TextEncoder().encode(memo)) }] },
    },
    meta: {
      err: failed ? { InstructionError: [0, "Custom"] } : null, fee, loadedAddresses: { writable: kept.slice(kept.length - loaded).map(({ at }) => at), readonly: [] },
      preBalances: [...coin.map(([, before]) => before), ...kept.map(({ mint, before }) => lies(mint, before))],
      postBalances: [...coin.map(([, , after]) => after), ...kept.map(({ mint, after }) => lies(mint, after))],
      preTokenBalances: balances("before"), postTokenBalances: balances("after"),
    },
  };
}

const name = (address: string) => ({ [ME]: "me", [SHOP]: "shop", [POOL]: "pool", [RELAY]: "relay", [STRANGER]: "stranger" })[address] ?? address;
const brief = ({ currency, from, to, fee, comment, swap }: Move) =>
  `${currency} ${from.map((side) => `${name(side.address)} ${side.amount}`).join(" + ")} → ${to.map((side) => `${name(side.address)} ${side.amount}`).join(" + ")}${fee ? `, cost ${name(fee.from!)} ${fee.amount} ${fee.currency}` : ""}${swap ? ", swap" : ""}${comment ? `, “${comment}”` : ""}`;
const read = (told: Told, account = ME) => movesSolana(ME, account, [transaction(told)]).map(brief);
/** What comes of it in the user's books. */
const counted = (told: Told) => inBooks(movesSolana(ME, ME, [transaction(told)]), { own: new Set([ME]), marks: new Map(), known: new Map() }).map(({ move, net, kind, why }) => `${net > 0 ? "+" : ""}${net} ${move.currency} ${why ?? kind}`);

describe("a transaction of Solana", () => {
  it("is told by what changed hands: the coin from one to another, and what it cost whoever signed", () => {
    expect(read({ coin: [[ME, SOL, 0.75 * SOL - 5000], [SHOP, 0, 0.25 * SOL]] })).toEqual(["SOL me 2500 → shop 2500"]);
    // Whoever is in a hurry pays more than a speck.
    expect(read({ coin: [[ME, SOL, 0.75 * SOL - 200_000], [SHOP, 0, 0.25 * SOL]], fee: 200_000 })).toEqual(["SOL me 2500 → shop 2500, cost me 2 SOL"]);
    expect(counted({ coin: [[ME, SOL, 0.75 * SOL - 200_000], [SHOP, 0, 0.25 * SOL]], fee: 200_000 })).toEqual(["-2502 SOL expense"]);
    expect(read({ coin: [[SHOP, 2 * SOL, SOL - 5000], [ME, 0, SOL]] })).toEqual(["SOL shop 10000 → me 10000"]);
  });

  it("tells of a token by whose the accounts are, though the wallet itself isn't named in it", () => {
    const tokens = [{ owner: SHOP, mint: USDC, before: 60_000_000, after: 48_000_000 }, { owner: ME, mint: USDC, before: 5_000_000, after: 17_000_000, at: "mine" }];
    const told: Told = { coin: [[SHOP, SOL, SOL - 5000]], tokens };
    expect(read(told, "mine")).toEqual(["USDC shop 1200 → me 1200"]);
    expect(read({ ...told, tokens: [...tokens].reverse(), loaded: 2 }, "mine")).toEqual(["USDC shop 1200 → me 1200"]);
    // One and the same, whichever of its lists it is on.
    expect(movesSolana(ME, "mine", [transaction(told)])[0]!.id).toBe(movesSolana(ME, ME, [transaction(told)])[0]!.id);
    // The oldest don't say whose an account is: of the one that was asked about it is known all the same.
    expect(read({ ...told, tokens: tokens.map((one, i) => ({ ...one, owner: null, at: ["theirs", "mine"][i]! })) }, "mine")).toEqual(["USDC theirs 1200 → me 1200"]);
  });

  it("counts the place somebody was made for a token among what it cost, and doesn't take one given back for income", () => {
    const paid = { coin: [[ME, SOL, SOL - 5000 - PLACE]] as Told["coin"], tokens: [{ owner: ME, mint: USDC, before: 50_000_000, after: 40_000_000 }, { owner: SHOP, mint: USDC, before: null, after: 10_000_000 }] };
    expect(read(paid)).toEqual(["USDC me 1000 → shop 1000, cost me 20 SOL"]);
    // The coin that was kept as a token is turned back, and its place closed: nothing went anywhere.
    expect(read({ coin: [[ME, SOL, 1.5 * SOL + PLACE - 5000]], tokens: [{ owner: ME, mint: WRAPPED_SOL, before: 0.5 * SOL, after: null, decimals: 9 }] })).toEqual([]);
    expect(read({ coin: [[ME, 1.5 * SOL, SOL - PLACE - 5000]], tokens: [{ owner: ME, mint: WRAPPED_SOL, before: null, after: 0.5 * SOL, decimals: 9 }] })).toEqual([]);
    expect(read({ coin: [[ME, SOL, SOL + PLACE - 5000]], tokens: [{ owner: ME, mint: UNKNOWN, before: 0, after: null }] })).toEqual([]);
    // What only cost something is no transfer.
    expect(read({ coin: [[ME, SOL, SOL - 5000]] })).toEqual([]);
  });

  it("is a trade when one thing came for another: the coin counts whether it is kept as a token or not", () => {
    const trade = {
      coin: [[ME, SOL, 1.5 * SOL - 5000]] as Told["coin"],
      tokens: [{ owner: ME, mint: USDC, before: 50_000_000, after: 0 }, { owner: POOL, mint: USDC, before: 1e12, after: 1e12 + 5e7 }, { owner: POOL, mint: WRAPPED_SOL, before: 9 * SOL, after: 8.5 * SOL, decimals: 9 }],
    };
    expect(read(trade)).toEqual(["SOL pool 5000 → me 5000", "USDC me 5000 → pool 5000"]);
    expect(counted(trade).sort()).toEqual(["+5000 SOL swap", "-5000 USDC swap"]);
    // For what the app has no name for there is only the other half to show, and it says what it is.
    const bought = (decimals: number) => ({ coin: [[ME, 3 * SOL, 2 * SOL - 5000], [SHOP, 0, 0.96 * SOL], [POOL, 0, 0.04 * SOL]] as Told["coin"], tokens: [{ owner: SHOP, mint: UNKNOWN, before: 1, after: 0, decimals }, { owner: ME, mint: UNKNOWN, before: 0, after: 1, decimals }] });
    expect(read(bought(6))).toEqual(["SOL me 10000 → shop 9600 + pool 400, swap"]);
    // There are only whole ones of a ticket or a picture: it was bought.
    expect(read(bought(0))).toEqual(["SOL me 10000 → shop 9600 + pool 400"]);
    expect(counted(bought(0))).toEqual(["-10000 SOL expense"]);
    // A token without a name that came along with the coin was not given for it.
    expect(read({ coin: [[SHOP, 3 * SOL, 2 * SOL - 5000], [ME, 0, SOL]], tokens: [{ owner: SHOP, mint: UNKNOWN, before: 9, after: 0 }, { owner: ME, mint: UNKNOWN, before: 0, after: 9 }] })).toEqual(["SOL shop 10000 → me 10000"]);
  });

  it("stays a payment though a little of the coin went or came beside it", () => {
    const tokens = [{ owner: ME, mint: USDC, before: 50_000_000, after: 40_000_000 }, { owner: SHOP, mint: USDC, before: 0, after: 10_000_000 }];
    // A tip to whoever puts it in a block.
    expect(read({ coin: [[ME, SOL, SOL - 5000 - 1_000_000], [RELAY, 0, 1_000_000]], tokens })).toEqual(["USDC me 1000 → shop 1000, cost me 10 SOL"]);
    // Something given back for a place that was closed on the way.
    expect(read({ coin: [[ME, SOL, SOL - 5000 + 890_000], [POOL, 890_000, 0]], tokens })).toEqual(["USDC me 1000 → shop 1000"]);
    // Somebody else paid for all of it.
    expect(counted({ coin: [[RELAY, SOL, SOL - 200_000], [ME, 0, 0]], fee: 200_000, tokens })).toEqual(["-1000 USDC expense"]);
  });

  it("drops what isn't a transfer: advertising, what failed, and what has no day", () => {
    const speck = { coin: [[STRANGER, SOL, SOL - 5000 - 10_000], [ME, SOL, SOL + 100_000]] as Told["coin"] };
    expect(read(speck)).toEqual([]);
    expect(read({ coin: [[STRANGER, SOL, SOL - 5000 - 500_000], [ME, SOL, SOL + 500_000]] })).toEqual(["SOL stranger 5 → me 5"]);
    const paid = { coin: [[ME, SOL, 0.75 * SOL - 5000], [SHOP, 0, 0.25 * SOL]] as Told["coin"] };
    expect([read({ ...paid, failed: true }), read({ ...paid, time: null }), read({ ...paid, hash: "" })]).toEqual([[], [], []]);
    expect(movesSolana(ME, ME, [])).toEqual([]);
    expect(() => movesSolana(ME, ME, undefined)).toThrow("no list");
  });

  it("names of a crowd those with most, and the wallet itself in any case", () => {
    const crowd = Array.from({ length: 30 }, (_, i): [string, number, number] => [`${i}`.padStart(5, "a"), 0, (i + 2) * SOL]);
    const total = crowd.reduce((sum, [, , got]) => sum + got, 0) + SOL;
    const [move] = movesSolana(ME, ME, [transaction({ coin: [[SHOP, 9999 * SOL, 9999 * SOL - total - 5000], ...crowd, [ME, 0, SOL]] })]);
    expect([move!.to.length, move!.to[0], move!.to.at(-1)]).toEqual([13, { address: crowd.at(-1)![0], amount: 310_000 }, { address: ME, amount: 10_000 }]);
  });

  it("has the note of whoever sent it, when a person wrote one", () => {
    const note = (memo: string) => movesSolana(ME, ME, [transaction({ coin: [[SHOP, SOL, 0.75 * SOL - 5000], [ME, 0, 0.25 * SOL]], memo })])[0]!.comment;
    expect(note(" за пиццу\n🍕 ")).toBe("за пиццу 🍕");
    expect(note(`${"a".repeat(24)} ${"b c".repeat(80)}`)).toHaveLength(160);
    // What programs tell each other, what leads somewhere, and what says nothing.
    for (const memo of ['{"order":17}', "9f2c4e6a8b0d1f3a5c7e9b1d3f5a7c9e", "claim at https://airdrop.example", "You won! Visit free-sol.xyz", "...", "x".repeat(600)]) expect(note(memo), memo).toBeUndefined();
  });

  it("comes in the order of the list, each move under an id of its own", () => {
    const moves = movesSolana(ME, ME, [
      transaction({ hash: "h2", time: 9000, coin: [[ME, SOL, 0.5 * SOL - 5000], [SHOP, 0, 0.5 * SOL]] }),
      transaction({ hash: "h1", time: 8000, coin: [[ME, 2 * SOL, 2 * SOL - 5000]], tokens: [{ owner: ME, mint: USDC, before: 9_000_000, after: 0 }, { owner: SHOP, mint: USDC, before: 0, after: 9_000_000 }, { owner: ME, mint: BONK, before: 900_000, after: 0, decimals: 5 }, { owner: SHOP, mint: BONK, before: 0, after: 900_000, decimals: 5 }] }),
    ]);
    expect(moves.map(({ hash, time, currency, network }) => [hash, time, currency, network])).toEqual([["h2", 9000, "SOL", "sol"], ["h1", 8000, "USDC", "sol"], ["h1", 8000, "BONK", "sol"]]);
    expect(new Set(moves.map(({ id }) => id)).size).toBe(3);
  });
});
