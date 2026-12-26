import { describe, expect, it } from "vitest";
import {
  type Books, type Known, type Mark, type Move, KNOWN_KEY, MARK_KEY, NETWORKS, TOKENS, WALLET_KEY, decodeKnown, decodeMark, decodeWallet, effect, encodeKnown,
  encodeMark, encodeWallet, inBooks, mergeMoves, moveId, saysAnything, toApp, touches, walletId,
} from "../../src/chains/index.ts";
import { COINS, WALLET_LINES } from "../../src/index.ts";

const ME = "me";
const OTHER = "other";

const move = (parts: Partial<Move> & Pick<Move, "from" | "to">): Move => ({
  id: moveId("ton", parts.hash ?? "h", parts.currency ?? ""), network: "ton", hash: "h", time: 1000, currency: "GRAM", ...parts,
});

describe("an amount as a network counts it", () => {
  it("is put into the app's precision for the coin, halves up", () => {
    // Nine decimals of TON become two.
    expect(toApp(1593484656126613, 9, "GRAM")).toBe(159348466);
    // Eighteen of ether become six.
    expect(toApp("0x5328d884ed35f32d", 18, "ETH")).toBe(5992277);
    expect(toApp(12345, 8, "BTC")).toBe(12345);
    expect(toApp("5000000", 6, "USDT")).toBe(500);
    expect(toApp(4_999_999n, 9, "GRAM")).toBe(0);
    expect(toApp(5_000_000n, 9, "GRAM")).toBe(1);
    // A token counted in whole pieces.
    expect(toApp(5, 0, "BTC")).toBe(500_000_000);
    expect(toApp(-25_000_000n, 6, "USDT")).toBe(-2500);
  });

  it("is nothing when it can't be read, and the largest number there is when it is beyond that", () => {
    for (const wrong of ["abc", 1.5, Number.NaN]) expect(toApp(wrong, 6, "USDT")).toBe(0);
    expect(toApp(10n ** 40n, 0, "USDT")).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe("what a move did to the user's addresses", () => {
  const own = new Set([ME]);

  it("left them with the fee on top, where the sender pays one apart from what is sent", () => {
    const out = move({ from: [{ address: ME, amount: 1000 }], to: [{ address: OTHER, amount: 1000 }], fee: { amount: 1, currency: "GRAM", from: ME } });
    expect(effect(out, own)).toEqual({ net: -1001, others: [{ address: OTHER, amount: 1000 }], internal: false, fee: { amount: 1, currency: "GRAM" } });
  });

  it("came to them whole: the fee was the sender's", () => {
    const came = move({ from: [{ address: OTHER, amount: 500 }], to: [{ address: ME, amount: 500 }], fee: { amount: 1, currency: "GRAM", from: OTHER } });
    expect(effect(came, own)).toEqual({ net: 500, others: [{ address: OTHER, amount: 500 }], internal: false, fee: null });
  });

  it("keeps a fee paid in another coin apart from what a token came to", () => {
    const token = move({ currency: "USDT", from: [{ address: ME, amount: 500 }], to: [{ address: OTHER, amount: 500 }], fee: { amount: 1384, currency: "TRX", from: ME } });
    expect(effect(token, own)).toMatchObject({ net: -500, fee: { amount: 1384, currency: "TRX" } });
  });

  it("counts Bitcoin's many ends: what was given less what came back, the fee being what nobody got", () => {
    const paid = move({
      currency: "BTC", from: [{ address: ME, amount: 100_000 }],
      to: [{ address: OTHER, amount: 60_000 }, { address: ME, amount: 39_000 }], fee: { amount: 1000, currency: "BTC" },
    });
    expect(effect(paid, own)).toEqual({ net: -61_000, others: [{ address: OTHER, amount: 60_000 }], internal: false, fee: { amount: 1000, currency: "BTC" } });
    // Someone else's transaction that paid the user: its fee is not theirs.
    const got = move({ currency: "BTC", from: [{ address: OTHER, amount: 5000 }], to: [{ address: ME, amount: 2000 }, { address: OTHER, amount: 2900 }], fee: { amount: 100, currency: "BTC" } });
    expect(effect(got, own)).toEqual({ net: 2000, others: [{ address: OTHER, amount: 5000 }], internal: false, fee: null });
  });

  it("is nobody's expense between two addresses of the user's own", () => {
    const both = new Set([ME, "mine too"]);
    const across = move({ from: [{ address: ME, amount: 700 }], to: [{ address: "mine too", amount: 700 }], fee: { amount: 2, currency: "GRAM", from: ME } });
    expect(effect(across, both)).toEqual({ net: -2, others: [], internal: true, fee: { amount: 2, currency: "GRAM" } });
    // Seen from one of them alone it left, and came to the other.
    expect(effect(across, own).net).toBe(-702);
    expect(effect(across, new Set(["mine too"])).net).toBe(700);
    // Bitcoin sent to oneself costs its fee.
    const round = move({ currency: "BTC", from: [{ address: ME, amount: 5000 }], to: [{ address: ME, amount: 4800 }], fee: { amount: 200, currency: "BTC" } });
    expect(effect(round, own)).toMatchObject({ net: -200, others: [], internal: true });
  });

  it("is nothing where none of the addresses is in it", () => {
    const far = move({ from: [{ address: "a", amount: 5 }], to: [{ address: "b", amount: 5 }] });
    expect(effect(far, own)).toEqual({ net: 0, others: [], internal: false, fee: null });
  });
});

describe("moves in the user's books", () => {
  const books = (parts: Partial<Books> = {}): Books => ({ own: new Set([ME]), marks: new Map(), known: new Map(), ...parts });
  const spent = move({ hash: "a", time: 3000, from: [{ address: ME, amount: 1000 }], to: [{ address: "shop", amount: 1000 }] });
  const earned = move({ hash: "b", time: 2000, from: [{ address: "boss", amount: 9000 }], to: [{ address: ME, amount: 9000 }], comment: "March", names: { boss: "acme.ton" } });

  it("are an expense when they left and income when they came, newest first, under whatever is known of the other end", () => {
    const [first, second] = inBooks([earned, spent], books());
    expect(first).toMatchObject({ move: spent, net: -1000, kind: "expense", who: "shop", title: "", category: "general", note: "" });
    expect(first!.name).toBeUndefined();
    // What the sender wrote along says what it was for; the name the index has for them says who it was.
    expect(second).toMatchObject({ move: earned, net: 9000, kind: "income", who: "boss", name: "acme.ton", title: "March" });
    expect(first!.why).toBeUndefined();
  });

  it("carry what the user said: about the address, for every move with it, and about one move over that", () => {
    const known = new Map<string, Known>([["shop", { name: "Corner café", category: "coffee" }], ["boss", { friend: "p1" }]]);
    const marks = new Map<string, Mark>([[earned.id, { counts: false, note: "a loan back" }]]);
    const [first, second] = inBooks([spent, earned], books({ known, marks, nameOf: (address) => (address === "boss" ? "Dan" : undefined) }));
    expect(first).toMatchObject({ kind: "expense", name: "Corner café", title: "", category: "coffee" });
    // A friend's name comes before the one the index has.
    expect(second).toMatchObject({ kind: "skip", name: "Dan", title: "March", note: "a loan back" });
    // Said by the user, so there is no other reason to give.
    expect(second!.why).toBeUndefined();
    const titled = inBooks([spent], books({ known, marks: new Map([[spent.id, { title: "Flat white", category: "food" }]]) }));
    expect(titled[0]).toMatchObject({ name: "Corner café", title: "Flat white", category: "food" });
    // The user's word comes before the sender's, an empty one too: then who it was with is all there is to show again.
    expect(inBooks([earned], books({ marks: new Map([[earned.id, { title: "Bonus" }]]) }))[0]!.title).toBe("Bonus");
    expect(inBooks([earned], books({ marks: new Map([[earned.id, { title: "" }]]) }))[0]!.title).toBe("");
  });

  it("count as nothing between the user's own addresses, until the user says otherwise", () => {
    const across = move({ hash: "c", from: [{ address: ME, amount: 700 }], to: [{ address: "cold", amount: 700 }] });
    expect(inBooks([across], books())[0]).toMatchObject({ kind: "expense", who: "cold" });
    const mine = books({ own: new Set([ME, "cold"]) });
    expect(inBooks([across], mine)[0]).toMatchObject({ kind: "skip", why: "own", net: 0, others: [] });
    // Counted after all, it is what the way between them cost: the fee, and nothing where there was none.
    expect(inBooks([across], { ...mine, marks: new Map([[across.id, { counts: true }]]) })[0]).toMatchObject({ kind: "skip", net: 0 });
    const paid = { ...across, fee: { amount: 3, currency: "GRAM", from: ME } };
    expect(inBooks([paid], mine)[0]).toMatchObject({ kind: "skip", why: "own", net: -3 });
    expect(inBooks([paid], { ...mine, marks: new Map([[paid.id, { counts: true }]]) })[0]).toMatchObject({ kind: "expense", net: -3 });
  });

  it("tell a trade by its two halves: one coin out, another in, in one transaction", () => {
    const gave = move({ hash: "t", currency: "USDT", from: [{ address: ME, amount: 2000 }], to: [{ address: "dex", amount: 2000 }] });
    const got = move({ hash: "t", currency: "GRAM", from: [{ address: "dex", amount: 1500 }], to: [{ address: ME, amount: 1500 }] });
    for (const shown of inBooks([gave, got], books())) expect(shown).toMatchObject({ kind: "skip", why: "swap" });
    // Two coins out in one transaction is not a trade, nor is the same coin out and in.
    const also = move({ hash: "t", currency: "GRAM", from: [{ address: ME, amount: 10 }], to: [{ address: "dex", amount: 10 }] });
    for (const shown of inBooks([gave, also], books())) expect(shown.kind).toBe("expense");
    // The index said so itself.
    expect(inBooks([{ ...spent, swap: true }], books())[0]).toMatchObject({ kind: "skip", why: "swap" });
  });

  it("leave out what did nothing to the user's addresses", () => {
    const far = move({ hash: "f", from: [{ address: "a", amount: 5 }], to: [{ address: "b", amount: 5 }] });
    expect(inBooks([far, spent], books())).toHaveLength(1);
  });

  it("name the other end of a Bitcoin payment by who got most of it", () => {
    const paid = move({
      hash: "u", currency: "BTC", from: [{ address: ME, amount: 100_000 }],
      to: [{ address: "small", amount: 10_000 }, { address: "big", amount: 89_000 }], fee: { amount: 1000, currency: "BTC" },
    });
    expect(inBooks([paid], books())[0]).toMatchObject({ who: "big", net: -100_000 });
    // The user says the larger one is their own: it was change, and the rest is what was paid.
    expect(inBooks([paid], books({ own: new Set([ME, "big"]) }))[0]).toMatchObject({ who: "small", net: -11_000, kind: "expense" });
  });
});

describe("what a device remembers of an address", () => {
  const at = (hash: string, time: number, parts: Partial<Move> = {}) => move({ hash, time, id: hash, from: [{ address: ME, amount: 1 }], to: [{ address: OTHER, amount: 1 }], ...parts });

  it("grows by what an index tells, newest first, and keeps the newest", () => {
    const kept = [at("c", 300), at("b", 200), at("a", 100)];
    const fresh = [at("e", 500), at("d", 400), at("c", 300, { comment: "now with a note" })];
    expect(mergeMoves(kept, fresh, 10).map(({ id }) => id)).toEqual(["e", "d", "c", "b", "a"]);
    expect(mergeMoves(kept, fresh, 10)[2]!.comment).toBe("now with a note");
    expect(mergeMoves(kept, fresh, 3).map(({ id }) => id)).toEqual(["e", "d", "c"]);
  });

  it("lets go of what waited for a block and is no longer listed, and takes it as it is now when it is", () => {
    const kept = [at("p", 900, { pending: true }), at("q", 800, { pending: true }), at("a", 100)];
    const merged = mergeMoves(kept, [at("q", 650)], 10);
    expect(merged.map(({ id, time, pending }) => [id, time, pending ?? false])).toEqual([["q", 650, false], ["a", 100, false]]);
  });

  it("tells whether an address is one of a move's ends", () => {
    expect(touches(at("a", 1), ME)).toBe(true);
    expect(touches(at("a", 1), OTHER)).toBe(true);
    expect(touches(at("a", 1), "far")).toBe(false);
  });
});

describe("what is kept in the user's log", () => {
  it("is a wallet under an id that follows from its address", () => {
    const id = walletId("btc", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa");
    expect(id).toBe(walletId("btc", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"));
    expect(id).not.toBe(walletId("ltc", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"));
    const wallet = { id, family: "btc" as const, address: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", name: "Savings", added: 1_700_000_000 };
    expect(decodeWallet(id, JSON.parse(JSON.stringify(encodeWallet(wallet))))).toEqual(wallet);
    for (const wrong of [null, 5, [], ["doge", "x", "", 0], ["btc", "", "", 0], ["btc", 7]]) expect(decodeWallet(id, wrong)).toBeNull();
  });

  it("is what the user said about an address, and about a move", () => {
    const known: Known = { name: "Dan", mine: true, friend: "p1", category: "coffee" };
    expect(decodeKnown(JSON.parse(JSON.stringify(encodeKnown(known))))).toEqual(known);
    expect(decodeKnown(encodeKnown({}))).toEqual({});
    expect(decodeKnown("x")).toBeNull();
    for (const mark of [{ counts: false }, { counts: true, category: "salary", title: "March", note: "late" }, { title: "" }, {}] as Mark[]) {
      expect(decodeMark(JSON.parse(JSON.stringify(encodeMark(mark))))).toEqual(mark);
    }
    expect(decodeMark(["?", 5, 7, null])).toEqual({});
    expect(decodeMark(null)).toBeNull();
  });

  it("goes into a copy of the user's data under the keys the copy looks for", () => {
    expect([...WALLET_LINES].sort()).toEqual([KNOWN_KEY, MARK_KEY, WALLET_KEY].sort());
  });

  it("is not kept when it says nothing", () => {
    expect(saysAnything({})).toBe(false);
    expect(saysAnything({ name: "", mine: false })).toBe(false);
    expect(saysAnything({ mine: true })).toBe(true);
    expect(saysAnything({ category: "food" })).toBe(true);
  });
});

describe("the coins of the networks", () => {
  it("are all coins the app knows: how each is written, called and drawn follows from that", () => {
    const codes = new Set([...NETWORKS.map(({ coin }) => coin), ...Object.values(TOKENS).flatMap((tokens) => Object.values(tokens).map(([code]) => code))]);
    expect([...codes].filter((code) => !COINS.includes(code))).toEqual([]);
  });

  it("are told by contracts written the way each network's index writes them", () => {
    for (const { id, family } of NETWORKS) {
      for (const contract of Object.keys(TOKENS[id])) {
        if (family === "evm") expect(contract).toMatch(/^0x[0-9a-f]{40}$/);
        if (family === "ton") expect(contract).toMatch(/^0:[0-9a-f]{64}$/);
        if (family === "tron") expect(contract).toMatch(/^T[1-9A-HJ-NP-Za-km-z]{33}$/);
      }
    }
  });
});
