// The part about wallets: what the user's log says, what this device
// remembers and what the networks' indexes tell, as one picture. The indexes
// answer here as they do in the demo, in their own shapes, and so does the
// one our server asks.

import { CC_API, GENERAL } from "@nonbank/core";
import { KNOWN_KEY, MARK_KEY, type Network, type Recognised, WALLET_KEY, recognise } from "@nonbank/core/chains";
import { NotOpen } from "@nonbank/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Api, ApiFailure } from "../src/data/api.ts";
import { Store } from "../src/data/store.ts";
import { SAMPLE_WALLETS, demoFetch } from "../src/demo/chain.ts";
import { fill } from "../src/demo/story.ts";
import { CAST, World } from "../src/demo/world.ts";
import { FEW, MANY, type Room, roomOf } from "../src/wallets/vault.ts";
import { OLD_MS, Watcher } from "../src/wallets/watch.ts";
import { titleOf, whoOf } from "../src/wallets/words.ts";

const [TON, BTC, EVM, SOL, TRON] = SAMPLE_WALLETS.map((text) => recognise(text)!) as [Recognised, Recognised, Recognised, Recognised, Recognised];
/** Where the change of the demo's payment in Bitcoin went: an address of the same wallet that isn't watched. */
const CHANGE = "bc1q9vza2e8x573nczrlzms0wvx3gsqjx7vavgkx0l";
const SHOP = "bc1qa5wkgaew2dkv56kfvj49j0av5nml45x9ek9hz6";
const SENDER = "0xc11e47c11e47c11e47c11e47c11e47c11e47c11e";

let world: World;

beforeEach(async () => {
  world = await World.create(async (w) => { await fill(w); });
  world.latency = 0;
});
afterEach(() => world.close());

/**
 * Alex's phone, with a network that tells what it was asked and can be cut:
 * `busy` is how many of the next questions are told that there are too many,
 * and `refuse` says which are told so whenever they are asked. `server` is
 * about which networks our server was asked, each time it was, and `sent`
 * how many transactions more than in the demo the address sent on Base.
 * `places` is what of an address the server was asked about by itself, and
 * `dollars` how many the wallet of Solana holds, if not as in the demo.
 * `before` is from which places on the server was asked to go back, and
 * `says` what it answers in place of the demo's, where it returns anything.
 * `open` is the app opened once more on the same phone: what the log and the
 * device hold is still there; `room` is where it keeps what happened at the
 * wallets, if not on the phone as it is.
 */
function phone() {
  const network = {
    on: true, busy: 0, refuse: (_url: string): boolean => false, asked: [] as string[], waits: [] as number[], quiet: async () => {}, server: [] as Network[][], deaf: false, sent: 0,
    places: [] as (string | undefined)[], dollars: "", before: [] as (string | undefined)[], says: (_input: Record<string, unknown>): unknown => undefined,
  };
  const { cloud, local } = world.storage("alex");
  const open = async (room?: Room) => {
    const store = new Store({
      api: (async (method, input) => {
        if (method === "wallet_moves") {
          network.server.push(input!.networks as Network[]);
          network.places.push(input!.account as string | undefined);
          network.before.push(input!.before as string | undefined);
          if (network.deaf) throw new ApiFailure("offline");
          const said = network.says(input!);
          if (said !== undefined) return said;
        }
        return world.api(CAST.alex)(method, input);
      }) as Api,
      user: CAST.alex, cloud, local, scan: async () => { throw new Error(); }, quiet: () => network.quiet(),
      fetch: async (url, body) => {
        const { host } = new URL(url);
        // The rates come the same way: they aren't what is counted here.
        if (host === new URL(CC_API).host) return demoFetch(url, body);
        network.asked.push(host);
        if (!network.on) throw new Error("offline");
        if (network.refuse(url)) return { ok: false, status: 429, json: async () => ({}) };
        if (network.busy > 0) {
          network.busy -= 1;
          return { ok: false, status: 429, json: async () => ({}) };
        }
        const answer = await demoFetch(url, body);
        if (network.dollars && host === "solana-rpc.publicnode.com") {
          return { ...answer, json: async () => JSON.parse(JSON.stringify(await answer.json()).replace('"amount":"248000000"', `"amount":"${network.dollars}"`)) };
        }
        if (network.sent === 0 || host !== "base-rpc.publicnode.com") return answer;
        const said = await answer.json() as { id: number; result: string }[];
        const count = (JSON.parse(body!) as { id: number; method: string }[]).find(({ method }) => method === "eth_getTransactionCount")!.id;
        return { ...answer, json: async () => said.map((one) => (one.id === count ? { ...one, result: `0x${(Number(one.result) + network.sent).toString(16)}` } : one)) };
      },
    });
    await store.start();
    const watcher = new Watcher(store, { wait: async (ms) => void network.waits.push(ms), room });
    await watcher.settled();
    return { store, watcher };
  };
  return { network, local, open };
}

/** Does something as if it were this much later: by then an index that was left alone is asked again. */
async function later(ms: number, act: () => Promise<unknown>): Promise<void> {
  const real = Date.now;
  Date.now = () => real() + ms;
  try {
    await act();
  } finally {
    Date.now = real;
  }
}
const MINUTE = 60_000;

const lines = (store: Store, prefix: string) => [...store.desk.log.list<unknown>(prefix)].map(([key]) => key);
const titles = (watcher: Watcher) => watcher.picture().moves.map((shown) => titleOf(shown));
/** What happened on one network. */
const on = (watcher: Watcher, network: Network) => watcher.picture().moves.filter(({ move }) => move.network === network);

describe("a watched address", () => {
  it("is asked about once it is added, and shows what it holds and what happened there", async () => {
    const { network, open } = phone();
    const { store, watcher } = await open();
    expect(store.state.wallets).toBe(0);
    expect(network.asked).toEqual([]);

    const id = await watcher.add(TON.family, TON.address, " Everyday ");
    await watcher.settled();
    expect(store.state.wallets).toBe(1);
    expect(lines(store, WALLET_KEY)).toEqual([WALLET_KEY + id]);
    const [seen] = watcher.picture().wallets;
    expect(seen).toMatchObject({ wallet: { id, family: "ton", address: TON.address, name: "Everyday" }, busy: false, failed: false, silent: [] });
    expect(seen!.at).toBeGreaterThan(0);
    expect(seen!.holdings).toEqual([{ network: "ton", currency: "GRAM", amount: 4825 }, { network: "ton", currency: "USDT", amount: 12550 }]);
    expect(new Set(network.asked)).toEqual(new Set(["tonapi.io"]));
    // Newest first. The two halves of a trade are there and count as nothing; what the index calls a scam isn't there at all.
    expect(watcher.picture().moves.map(({ kind, why, net, move }) => [kind, why ?? "", net, move.currency])).toEqual([
      ["expense", "", -1200, "GRAM"], ["income", "", 4000, "USDT"], ["skip", "swap", -2006, "GRAM"], ["skip", "swap", 1375, "USDT"],
      ["expense", "", -350, "GRAM"], ["income", "", 8000, "GRAM"],
    ]);
    // Adding it again changes nothing.
    expect(await watcher.add(TON.family, TON.address, "Again")).toBe(id);
    expect(watcher.picture().wallets.map(({ wallet }) => wallet.name)).toEqual(["Everyday"]);
  });

  it("puts what counts among everything that happened: named by what it was for, or by who it was with", async () => {
    const { store, watcher } = await phone().open();
    await watcher.add(TON.family, TON.address, "");
    await watcher.settled();
    expect(titles(watcher).slice(0, 5)).toEqual(["pizza night", "tickets", "Exchange", "Exchange", "Coffee beans"]);
    // Nothing says what the last one was for, or who sent it: the address, written short as wallets write it.
    expect(titles(watcher)[5]).toMatch(/^From UQ.{4}….{4}$/);
    // The index knows the sender of the tickets by name, and the trade's other side.
    expect(watcher.picture().moves.map((shown) => whoOf(shown))).toEqual(["", "From mila.ton", "Dex", "Dex", "", ""]);

    const feed = watcher.feed();
    expect(feed.entries.map(({ title, income, amount, currency, expense }) => [title, income, amount, currency, expense])).toEqual([
      ["pizza night", false, 1200, "GRAM", null], ["tickets", true, 4000, "USDT", null], ["Coffee beans", false, 350, "GRAM", null],
      [titles(watcher)[5], true, 8000, "GRAM", null],
    ]);
    expect(feed.items.map(({ title, expense, split, category }) => [title, expense, split, category])).toEqual(feed.entries.map(({ title }) => [title, null, null, GENERAL]));
    // Who it was with is found by the search along with the note.
    expect(feed.items[1]!.note).toBe("mila.ton");
    // The same list while nothing changed: a screen that reads it isn't drawn again for nothing.
    expect(watcher.feed()).toBe(feed);
    expect(watcher.picture()).toBe(watcher.picture());
    expect(store.state.wallets).toBe(1);
  });

  it("is told apart on every network it is good on", async () => {
    const { network, open } = phone();
    const { watcher } = await open();
    await watcher.add(EVM.family, EVM.address, "");
    await watcher.settled();
    const [seen] = watcher.picture().wallets;
    expect(seen!.holdings).toEqual([
      { network: "eth", currency: "ETH", amount: 85000 }, { network: "eth", currency: "USDC", amount: 25000 },
      { network: "base", currency: "ETH", amount: 6200 }, { network: "base", currency: "USDC", amount: 8000 },
    ]);
    const told = watcher.picture().moves.map(({ move, net, kind, why }) => [move.network, move.currency, net, why ?? kind]);
    // The two halves of a trade are of one moment.
    expect([...told.slice(0, 3), ...told.slice(3, 5).sort(), ...told.slice(5)]).toEqual([
      ["eth", "USDC", -2000, "expense"], ["base", "USDC", -1500, "expense"], ["eth", "ETH", -12189, "expense"],
      ["base", "ETH", 6300, "swap"], ["base", "USDC", -1000, "swap"],
      ["eth", "USDC", 25000, "income"], ["base", "USDC", 10500, "income"], ["eth", "ETH", 100000, "income"],
    ]);
    expect([seen!.silent, seen!.unread]).toEqual([[], []]);
    // What happened on Base our server asks: the phone has no key for its index. Where the address was never used nobody is asked.
    expect(network.server).toEqual([["base"]]);
    // What was paid for the transfer of a token is in another coin: it is shown, and isn't part of what the token cost.
    expect(watcher.picture().moves[0]!.fee).toEqual({ amount: 468, currency: "ETH" });
    expect(network.asked).toContain("api.routescan.io");
    // One index is asked one thing at a time, with a moment in between.
    expect(network.waits.length).toBeGreaterThan(0);
  });
});

describe("what the user says", () => {
  it("about an address holds for every move with it: a name, a friend, or that it is their own", async () => {
    const { store, watcher } = await phone().open();
    await watcher.add(TON.family, TON.address, "");
    await watcher.settled();
    const [pizza, , , , , gift] = watcher.picture().moves;
    const dan = store.state.people.find(({ name }) => name === "Dan")!;

    await watcher.know(pizza!.who!, { friend: dan.id });
    expect(lines(store, KNOWN_KEY)).toEqual([KNOWN_KEY + pizza!.who!]);
    let shown = watcher.picture().byId.get(pizza!.move.id)!;
    // What the sender wrote still says what it was for; the friend's name says who it went to.
    expect([shown.name, titleOf(shown), whoOf(shown)]).toEqual(["Dan", "pizza night", "To Dan"]);
    expect(watcher.feed().items[0]!.note).toBe("Dan");

    await watcher.know(gift!.who!, { name: "Grandma" });
    shown = watcher.picture().byId.get(gift!.move.id)!;
    expect([titleOf(shown), whoOf(shown)]).toEqual(["From Grandma", ""]);

    // A friend's new name is theirs here too.
    await store.renamePerson(dan.id, "Daniel");
    expect(whoOf(watcher.picture().byId.get(pizza!.move.id)!)).toBe("To Daniel");

    // Nothing left to say: the line goes.
    await watcher.know(gift!.who!, {});
    expect(lines(store, KNOWN_KEY)).toEqual([KNOWN_KEY + pizza!.who!]);
    expect(titleOf(watcher.picture().byId.get(gift!.move.id)!)).toBe(titleOf(gift!));
  });

  it("shows what its networks tell once nothing is scrolled any more", async () => {
    const { network, open } = phone();
    const { watcher } = await open();
    let still = () => {};
    network.quiet = () => new Promise((go) => { still = go; });
    await watcher.add(BTC.family, BTC.address, "");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([watcher.picture().moves.length, watcher.picture().wallets[0]!.busy]).toEqual([0, true]);
    network.quiet = async () => {};
    still();
    await watcher.settled();
    expect([watcher.picture().moves.length > 0, watcher.picture().wallets[0]!.busy]).toEqual([true, false]);
  });

  it("makes the change of a payment in Bitcoin no part of what it cost", async () => {
    const { watcher } = await phone().open();
    await watcher.add(BTC.family, BTC.address, "");
    await watcher.settled();
    expect(watcher.picture().wallets[0]!.holdings).toEqual([{ network: "btc", currency: "BTC", amount: 135000 }]);
    const paid = watcher.picture().moves[0]!;
    // All that left the address, to the shop and back to the wallet's other address: as far as anyone can tell.
    expect(paid).toMatchObject({ kind: "expense", net: -235000, who: CHANGE, fee: { amount: 1200, currency: "BTC" } });
    expect(paid.others.map(({ address }) => address).sort()).toEqual([SHOP, CHANGE].sort());

    await watcher.know(CHANGE, { mine: true });
    const now = watcher.picture().byId.get(paid.move.id)!;
    expect(now).toMatchObject({ kind: "expense", net: -41200, who: SHOP });
    expect(now.others).toEqual([{ address: SHOP, amount: 40000 }]);
    expect(watcher.picture().own.has(CHANGE)).toBe(true);
    expect(watcher.feed().entries[0]).toMatchObject({ amount: 41200, currency: "BTC", income: false });

    // Not theirs after all.
    await watcher.know(CHANGE, {});
    expect(watcher.picture().byId.get(paid.move.id)!.net).toBe(-235000);
  });

  it("about one move: whether it counts, what it was, and under which category, which its address keeps", async () => {
    const { store, watcher } = await phone().open();
    await watcher.add(EVM.family, EVM.address, "");
    await watcher.settled();
    const [, , usdc, eth] = on(watcher, "eth");
    expect([usdc!.who, eth!.who]).toEqual([SENDER, SENDER]);
    // The same sender is known on Base as well: who an address is doesn't depend on the network.
    const base = on(watcher, "base").at(-1)!;
    expect(base.who).toBe(SENDER);

    await watcher.mark(usdc!.move.id, { category: "rent" });
    // The other transfers from the same sender are under it too.
    expect([eth, base].map((one) => watcher.picture().byId.get(one!.move.id)!.category)).toEqual(["rent", "rent"]);
    expect(lines(store, KNOWN_KEY)).toEqual([KNOWN_KEY + SENDER]);
    await watcher.mark(eth!.move.id, { category: GENERAL });
    expect([usdc, eth].map((one) => watcher.picture().byId.get(one!.move.id)!.category)).toEqual(["rent", GENERAL]);

    await watcher.mark(usdc!.move.id, { title: "Rent from the flatmate", note: "for March" });
    expect(watcher.picture().byId.get(usdc!.move.id)).toMatchObject({ title: "Rent from the flatmate", note: "for March", category: "rent" });
    expect(watcher.feed().items.find(({ id }) => id === usdc!.move.id)).toMatchObject({ title: "Rent from the flatmate", note: "for March", category: "rent" });
    // The user's title taken away: it is named by who it was with again.
    await watcher.mark(usdc!.move.id, { title: undefined });
    expect(titleOf(watcher.picture().byId.get(usdc!.move.id)!)).toBe(titleOf(usdc!));

    // Whether it counts is said of all that came from this sender: nobody says it again for each.
    const counted = watcher.feed().entries.length;
    const kinds = () => [usdc, eth, base].map((one) => watcher.picture().byId.get(one!.move.id)!.kind);
    await watcher.mark(usdc!.move.id, { counts: false });
    expect(watcher.picture().byId.get(usdc!.move.id)).toMatchObject({ kind: "skip", note: "for March" });
    expect(watcher.picture().byId.get(usdc!.move.id)!.why).toBeUndefined();
    expect(kinds()).toEqual(["skip", "skip", "skip"]);
    expect(watcher.feed().entries.length).toBe(counted - 3);
    // It is kept with the address, next to what it is usually paid for: the marks of the two say only what else was said of them.
    expect(watcher.picture().known.get(SENDER)).toEqual({ category: "rent", counts: { in: false } });
    expect(lines(store, MARK_KEY).sort()).toEqual([MARK_KEY + usdc!.move.id, MARK_KEY + eth!.move.id].sort());
    expect([usdc, eth].map((one) => watcher.picture().marks.get(one!.move.id)!.counts)).toEqual([undefined, undefined]);
    // Said the other way of another one, all of them count again.
    await watcher.mark(eth!.move.id, { counts: true });
    expect(kinds()).toEqual(["income", "income", "income"]);
    expect(watcher.feed().entries.length).toBe(counted);
    expect(watcher.picture().known.get(SENDER)).toEqual({ category: "rent", counts: { in: true } });
  });

  it("lets what was said of single transfers before give way to what is said of them all", async () => {
    const { store, watcher } = await phone().open();
    await watcher.add(EVM.family, EVM.address, "");
    await watcher.settled();
    const [, , usdc, eth] = on(watcher, "eth");
    // As a copy of the app from before kept it: each transfer with a word of its own, one of them with nothing else to say.
    await store.note([[MARK_KEY + usdc!.move.id, [0, "", null, ""]], [MARK_KEY + eth!.move.id, [1, "", null, "kept"]]]);
    expect([usdc, eth].map((one) => watcher.picture().byId.get(one!.move.id)!.kind)).toEqual(["skip", "income"]);
    await watcher.mark(eth!.move.id, { counts: false });
    expect([usdc, eth].map((one) => watcher.picture().byId.get(one!.move.id)!.kind)).toEqual(["skip", "skip"]);
    // The mark that said nothing else is gone; the other keeps its note.
    expect(lines(store, MARK_KEY)).toEqual([MARK_KEY + eth!.move.id]);
    expect(watcher.picture().marks.get(eth!.move.id)).toEqual({ note: "kept" });
    await watcher.mark(usdc!.move.id, { counts: true });
    expect([usdc, eth].map((one) => watcher.picture().byId.get(one!.move.id)!.kind)).toEqual(["income", "income"]);
    expect(lines(store, MARK_KEY)).toEqual([MARK_KEY + eth!.move.id]);
  });

  it("counts a trade or a move between their own wallets if they say so", async () => {
    const { watcher } = await phone().open();
    await watcher.add(TON.family, TON.address, "");
    await watcher.settled();
    const sold = watcher.picture().moves[2]!;
    expect(sold).toMatchObject({ kind: "skip", why: "swap" });
    await watcher.mark(sold.move.id, { counts: true });
    const now = watcher.picture().byId.get(sold.move.id)!;
    expect(now.kind).toBe("expense");
    expect(now.why).toBeUndefined();
    expect(watcher.feed().entries.some(({ id }) => id === sold.move.id)).toBe(true);
  });
});

describe("what a device remembers", () => {
  it("is shown at once the next time, and the networks are asked again only when it is old", async () => {
    const { network, local, open } = phone();
    const first = await open();
    const id = await first.watcher.add(TON.family, TON.address, "");
    await first.watcher.settled();
    const asked = network.asked.length;
    expect(asked).toBeGreaterThan(0);
    const kept = JSON.parse((await local.get(`${first.store.state.me.id}.wallet.${id}`))!) as { at: number; moves: unknown[]; holdings: unknown[] };
    expect([kept.moves.length, kept.holdings.length]).toEqual([6, 2]);

    // The app opened again a moment later: everything is there, and nobody was asked.
    const second = await open();
    expect(second.store.state.wallets).toBe(1);
    expect(second.watcher.picture().wallets[0]).toMatchObject({ failed: false, busy: false });
    expect(second.watcher.picture().moves.length).toBe(6);
    expect(network.asked.length).toBe(asked);
    await second.watcher.refresh(OLD_MS);
    expect(network.asked.length).toBe(asked);
    // Asked for by hand, it is fetched whatever its age.
    await second.watcher.refresh();
    expect(network.asked.length).toBeGreaterThan(asked);

    // What was learnt long ago is asked for again as the app opens.
    await second.watcher.dug();
    await local.set(`${first.store.state.me.id}.wallet.${id}`, JSON.stringify({ ...kept, at: Date.now() - OLD_MS - 1000 }));
    const before = network.asked.length;
    const third = await open();
    expect(network.asked.length).toBeGreaterThan(before);
    expect(third.watcher.picture().wallets[0]!.at).toBeGreaterThan(Date.now() - 60_000);
  });

  it("stays when no index answers, and a wallet nobody has answered about says so", async () => {
    const { network, open } = phone();
    const { watcher } = await open();
    network.on = false;
    const id = await watcher.add(TON.family, TON.address, "");
    await watcher.settled();
    expect(watcher.picture().wallets[0]).toMatchObject({ at: 0, failed: true, busy: false, holdings: [] });

    network.on = true;
    await watcher.refresh(0, id);
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: false });
    expect(watcher.picture().moves.length).toBe(6);

    // The connection is lost again: what is known stays, and it is told that the last try failed.
    network.on = false;
    await watcher.refresh();
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: true });
    expect(watcher.picture().wallets[0]!.holdings.length).toBe(2);
    expect(watcher.picture().moves.length).toBe(6);
  });

  it("asks an index that is busy once more, after a while", async () => {
    const { network, open } = phone();
    const { watcher } = await open();
    network.busy = 1;
    await watcher.add(TON.family, TON.address, "");
    await watcher.settled();
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: false });
    expect(watcher.picture().moves.length).toBe(6);
    expect(Math.max(...network.waits)).toBeGreaterThan(1500);
  });
});

describe("an index that is busy", () => {
  it("is left alone once it has said so twice: what is held is shown, and what happened is said not to be known", async () => {
    const { network, open } = phone();
    const { watcher } = await open();
    network.refuse = (url) => new URL(url).host === "api.routescan.io";
    await watcher.add(EVM.family, EVM.address, "");
    await watcher.settled();
    const [seen] = watcher.picture().wallets;
    expect(seen).toMatchObject({ failed: false, busy: false, silent: ["eth"] });
    expect(seen!.holdings.length).toBe(4);
    expect([on(watcher, "eth").length, on(watcher, "base").length]).toEqual([0, 4]);
    // It was asked once, and once more after a while.
    const times = () => network.asked.filter((host) => host === "api.routescan.io").length;
    expect(times()).toBe(2);
    // Asked for again by hand at once, the nodes tell what is held anew, and the index isn't troubled.
    await watcher.refresh();
    expect([times(), watcher.picture().wallets[0]!.silent]).toEqual([2, ["eth"]]);

    // It answers again: asked for by hand a while later, what happened is there.
    network.refuse = () => false;
    await later(MINUTE, () => watcher.refresh());
    expect(watcher.picture().wallets[0]).toMatchObject({ silent: [] });
    expect(on(watcher, "eth").length).toBe(4);
  });

  it("doesn't take away what a network told before when it tells only what is held this time", async () => {
    const { network, local, open } = phone();
    const { store, watcher } = await open();
    const id = await watcher.add(TON.family, TON.address, "");
    await watcher.settled();
    expect(watcher.picture().moves.length).toBe(6);

    // The account and its tokens are told, the list of what happened isn't.
    network.refuse = (url) => url.includes("/events");
    await watcher.refresh();
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: false, silent: ["ton"] });
    expect(watcher.picture().wallets[0]!.holdings.length).toBe(2);
    expect(watcher.picture().moves.length).toBe(6);
    const kept = JSON.parse((await local.get(`${store.state.me.id}.wallet.${id}`))!) as { moves: unknown[]; silent: string[] };
    expect([kept.moves.length, kept.silent]).toEqual([6, ["ton"]]);

    network.refuse = () => false;
    await later(MINUTE, () => watcher.refresh());
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: false, silent: [] });
    expect(watcher.picture().moves.length).toBe(6);
  });
});

describe("an address of Solana", () => {
  const added = async () => {
    const { network, open } = phone();
    const { watcher } = await open();
    await watcher.add(SOL.family, SOL.address, "");
    await watcher.settled();
    return { network, watcher };
  };

  it("shows what it holds of the coin and of the tokens, and what happened to both", async () => {
    const { network, watcher } = await added();
    const [seen] = watcher.picture().wallets;
    expect(seen).toMatchObject({ failed: false, silent: [], unread: [], holdings: [{ network: "sol", currency: "SOL", amount: 4500 }, { network: "sol", currency: "USDC", amount: 24800 }] });
    const told = watcher.picture().moves.map((shown) => [titleOf(shown), shown.net, shown.move.currency, shown.why ?? shown.kind]);
    // The two halves of the trade are of one moment.
    expect([...told.slice(0, 3), ...told.slice(3, 5).sort((a, b) => Number(a[1]) - Number(b[1])), ...told.slice(5)]).toEqual([
      ["To 477V7V…DHYm", -640, "USDC", "expense"], ["concert ticket", -2500, "SOL", "expense"], ["cinema", 1200, "USDC", "income"],
      ["Exchange", -5000, "SOL", "swap"], ["Exchange", 3040, "USDC", "swap"], ["From cCRwE5…gn1f", 21200, "USDC", "income"], ["From cCRwE5…gn1f", 12000, "SOL", "income"],
    ]);
    // What came along with the first dollars, the place to keep them in, was paid for by who sent them: it is no income, and no cost of the user's.
    expect(watcher.picture().moves.every(({ fee }) => fee === null)).toBe(true);
    // The node is asked twice, about ten accounts each time, and the server about the wallet and about the one place there it keeps a token in.
    expect(network.asked).toEqual(["solana-rpc.publicnode.com", "solana-rpc.publicnode.com"]);
    expect([network.server, network.places]).toEqual([[["sol"], ["sol"]], [undefined, expect.stringMatching(/^\w{43,44}$/)]]);
  });

  it("is asked about again only where something has changed: the wallet, or one of the places it keeps a token in", async () => {
    const { network, watcher } = await added();
    const purse = network.places[1];
    const again = async () => {
      network.places = [];
      await watcher.refresh();
      return network.places;
    };
    // An index can be a little behind the node: once more about each, and then nobody is asked while nothing changes.
    expect(await again()).toEqual([undefined, purse]);
    expect(await again()).toEqual([]);
    // Dollars came, to where they are kept: nothing of that is on the list of the wallet itself.
    network.dollars = "250000000";
    expect(await again()).toEqual([purse]);
    expect(watcher.picture().wallets[0]!.holdings[1]).toEqual({ network: "sol", currency: "USDC", amount: 25000 });
    expect(await again()).toEqual([purse]);
    expect(await again()).toEqual([]);
    expect(watcher.picture().moves).toHaveLength(7);
  });

  it("keeps what is known of it when the server says nothing this time, and says that it didn't", async () => {
    const { network, watcher } = await added();
    network.deaf = true;
    network.dollars = "250000000";
    await watcher.refresh();
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: false, silent: ["sol"], unread: [] });
    expect(watcher.picture().moves).toHaveLength(7);
    network.deaf = false;
    await watcher.refresh();
    expect(watcher.picture().wallets[0]!.silent).toEqual([]);
  });

  it("shows only what is held where the server has no key for it", async () => {
    world.index = async () => { throw new NotOpen("not enabled"); };
    const { watcher } = await added();
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: false, silent: [], unread: ["sol"] });
    expect([watcher.picture().wallets[0]!.holdings.length, watcher.picture().moves.length]).toEqual([2, 0]);
  });
});

describe("a network that is for our server to ask about", () => {
  const added = async () => {
    const { network, local, open } = phone();
    const { store, watcher } = await open();
    const id = await watcher.add(EVM.family, EVM.address, "");
    await watcher.settled();
    return { network, local, open, store, watcher, key: `${store.state.me.id}.wallet.${id}` };
  };

  it("is asked about while something new may have happened there, and once a day: what is known of it stays in between", async () => {
    const { network, open, watcher } = await added();
    expect([network.server.length, on(watcher, "base").length]).toEqual([1, 4]);
    // An index can be a little behind the node that told what is held: the next look asks once more.
    await watcher.refresh();
    expect(network.server.length).toBe(2);
    // Nothing has changed since: the nodes say so by themselves, now and when the app is opened anew.
    await watcher.refresh();
    const again = await open();
    await again.watcher.refresh();
    expect(network.server.length).toBe(2);
    expect([on(watcher, "base").length, on(again.watcher, "base").length, again.watcher.picture().wallets[0]!.unread]).toEqual([4, 4, []]);

    // The address sent something: it is asked about, twice.
    network.sent = 1;
    for (let i = 0; i < 3; i += 1) await again.watcher.refresh();
    expect(network.server.length).toBe(4);
    // What came and left again shows in nothing that is held: a day later it is asked in any case, once.
    await later(24 * 60 * MINUTE, async () => {
      await again.watcher.refresh();
      await again.watcher.refresh();
    });
    expect(network.server).toEqual(Array.from({ length: 5 }, () => ["base"]));
  });

  it("is said not to have told what happened when the server can't be reached, and keeps what it told before", async () => {
    const { network, watcher } = await added();
    network.deaf = true;
    network.sent = 1;
    await watcher.refresh();
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: false, silent: ["base"], unread: [] });
    expect(on(watcher, "base").length).toBe(4);
    // It isn't taken for an answer: the next look asks again.
    network.deaf = false;
    await watcher.refresh();
    expect(watcher.picture().wallets[0]).toMatchObject({ silent: [] });
    expect(network.server.length).toBe(3);
  });

  it("shows only what is held where the server has no key for it, and says so without asking each time", async () => {
    world.index = async () => { throw new NotOpen("not enabled"); };
    const { network, watcher } = await added();
    for (let i = 0; i < 3; i += 1) await watcher.refresh();
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: false, silent: [], unread: ["base"] });
    expect(watcher.picture().wallets[0]!.holdings.length).toBe(4);
    expect([on(watcher, "eth").length, on(watcher, "base").length, network.server.length]).toEqual([4, 0, 2]);
  });

  it("is asked about by a phone that remembers a wallet from before the server could be asked", async () => {
    const { network, local, open, key } = await added();
    const { told: _told, unread: _unread, ...kept } = JSON.parse((await local.get(key))!) as { at: number; moves: { network: Network }[]; told: unknown; unread: unknown };
    await local.set(key, JSON.stringify({ ...kept, moves: kept.moves.filter((move) => move.network !== "base"), at: Date.now() - OLD_MS - 1000 }));
    const { watcher } = await open();
    expect(network.server.length).toBe(2);
    expect([on(watcher, "eth").length, on(watcher, "base").length]).toEqual([4, 4]);
  });
});

describe("an account that is deleted", () => {
  it("leaves nothing of the wallets on the device either", async () => {
    const { local, open } = phone();
    const { store, watcher } = await open();
    const id = await watcher.add(TON.family, TON.address, "");
    await watcher.settled();
    const key = `${store.state.me.id}.wallet.${id}`;
    expect(await local.get(key)).toContain(TON.address);
    await store.deleteAccount();
    expect(await local.get(key)).toBe("");
    expect(store.state).toMatchObject({ gone: true, wallets: 0 });
  });
});

describe("a wallet that is no longer watched", () => {
  it("takes along what was said about its moves, and all of it comes back if that is undone", async () => {
    const { local, open } = phone();
    const { store, watcher } = await open();
    const ton = await watcher.add(TON.family, TON.address, "Everyday");
    const btc = await watcher.add(BTC.family, BTC.address, "");
    await watcher.settled();
    expect(store.state.wallets).toBe(2);
    expect(watcher.picture().wallets.map(({ wallet }) => wallet.id).sort()).toEqual([ton, btc].sort());
    const pizza = watcher.picture().moves.find((shown) => shown.title === "pizza night")!;
    await watcher.mark(pizza.move.id, { note: "with Dan", category: "food" });
    await watcher.rename(ton, "Pocket money");
    expect(watcher.picture().wallets.find(({ wallet }) => wallet.id === ton)!.wallet.name).toBe("Pocket money");

    const undo = await watcher.remove(ton);
    expect(store.state.wallets).toBe(1);
    expect(watcher.picture().wallets.map(({ wallet }) => wallet.id)).toEqual([btc]);
    expect(watcher.picture().moves.every(({ move }) => move.network === "btc")).toBe(true);
    expect(lines(store, MARK_KEY)).toEqual([]);
    expect(await local.get(`${store.state.me.id}.wallet.${ton}`)).toBe("");
    // What was said about the other address isn't about this wallet alone: it stays.
    expect(lines(store, KNOWN_KEY)).toEqual([KNOWN_KEY + pizza.who!]);

    await undo();
    await watcher.settled();
    expect(store.state.wallets).toBe(2);
    expect(watcher.picture().wallets.find(({ wallet }) => wallet.id === ton)).toMatchObject({ wallet: { name: "Pocket money" }, failed: false });
    expect(watcher.picture().byId.get(pizza.move.id)).toMatchObject({ note: "with Dan", category: "food", kind: "expense" });
  });

  it("is one of the user's own no longer, and what was said of an address that becomes theirs is dropped", async () => {
    const { store, watcher } = await phone().open();
    await watcher.add(BTC.family, BTC.address, "");
    await watcher.settled();
    await watcher.know(CHANGE, { name: "Some shop" });
    expect(lines(store, KNOWN_KEY)).toEqual([KNOWN_KEY + CHANGE]);
    // The address the change went to is watched now as well: it is a wallet of the user's, and what went there didn't leave them.
    await watcher.add("btc", CHANGE, "");
    await watcher.settled();
    expect(lines(store, KNOWN_KEY)).toEqual([]);
    expect(watcher.picture().own.has(CHANGE)).toBe(true);
    expect(watcher.picture().moves[0]).toMatchObject({ net: -41200, who: SHOP });
  });
});

describe("what happened long ago", () => {
  /** The wallet of TRON in the demo: paid in dollars for three years, 450 transfers of them and 36 of the coin. */
  const ALL = 486;
  const earlier = (watcher: Watcher) => watcher.picture().wallets.map((seen) => seen.earlier);
  /** What the phone asked TRON's index, by list and from where. */
  const pages = (asked: readonly string[]) => asked.filter((host) => host === "api.trongrid.io").length;

  it("is read to its beginning in the background, a page at a time, and kept: the next time it is all there at once", async () => {
    const { network, local, open } = phone();
    const { store, watcher } = await open();
    // The index tells the latest, and nothing of what came before just now.
    network.refuse = (url) => url.includes("max_timestamp");
    const id = await watcher.add(TRON.family, TRON.address, "");
    await watcher.settled();
    await watcher.dug();
    const first = watcher.picture();
    // The latest fifty of each list, of the dollars and of what the address did itself: some are in both.
    expect(first.wallets[0]).toMatchObject({ failed: false, silent: [], earlier: "late", cut: [] });
    expect(first.moves.length).toBeGreaterThanOrEqual(50);
    expect(first.moves.length).toBeLessThan(110);
    // Asked again after a while, each time twice as long, and then no more.
    expect(network.waits.filter((ms) => ms >= 20_000)).toEqual([20_000, 40_000, 80_000, 160_000, 320_000]);

    // The index answers again, and the user asks for the rest.
    network.refuse = () => false;
    const asked = pages(network.asked);
    await later(MINUTE, async () => {
      watcher.resume(id);
      expect(earlier(watcher)).toEqual(["reading"]);
      await watcher.dug();
    });
    expect(earlier(watcher)).toEqual(["whole"]);
    const all = watcher.picture().moves;
    expect([all.length, new Set(all.map(({ move }) => move.id)).size]).toEqual([ALL, ALL]);
    expect([all.filter(({ move }) => move.currency === "USDT").length, all.filter(({ move }) => move.currency === "TRX").length]).toEqual([450, 36]);
    // Three pages of two hundred, each of the two lists. And what the address sent has what it cost, wherever its two halves were told.
    expect(pages(network.asked) - asked).toBe(6);
    const me = TRON.address;
    expect(all.filter(({ move }) => move.currency === "USDT" && move.from[0]!.address === me).every(({ move }) => move.fee?.currency === "TRX")).toBe(true);
    // Three years of it: the oldest is from then.
    expect(Math.min(...all.map(({ move }) => move.time))).toBeLessThan(Date.now() / 1000 - 1000 * 86_400);
    // All of it counts among what the user spent and got, like the latest.
    expect(watcher.feed().entries.length).toBe(ALL);

    // Kept on the phone, with how far back it was read: opened again, it is all there and nobody is asked for it.
    const kept = JSON.parse((await local.get(`${store.state.me.id}.wallet.${id}`))!) as { moves: unknown[]; back: Record<string, { from?: string }> };
    expect([kept.moves.length, Object.keys(kept.back), kept.back.tron!.from]).toEqual([ALL, ["tron"], undefined]);
    const before = network.asked.length;
    const again = await open();
    await again.watcher.dug();
    expect([again.watcher.picture().moves.length, earlier(again.watcher), network.asked.length]).toEqual([ALL, ["whole"], before]);
    // Looked at again, only the latest are asked for: an account and its two lists.
    await again.watcher.refresh();
    await again.watcher.dug();
    expect([again.watcher.picture().moves.length, earlier(again.watcher), network.asked.length - before]).toEqual([ALL, ["whole"], 3]);
  });

  it("is read first where it is missing in between: more happened since the last look than an index tells at once", async () => {
    const { network, local, open } = phone();
    const first = await open();
    const id = await first.watcher.add(TRON.family, TRON.address, "");
    await first.watcher.settled();
    await first.watcher.dug();
    expect(first.watcher.picture().moves.length).toBe(ALL);

    // As if the phone had last looked two hundred days ago: it has all there was then, and nothing since.
    const key = `${first.store.state.me.id}.wallet.${id}`;
    const kept = JSON.parse((await local.get(key))!) as { at: number; moves: { time: number }[]; back: Record<string, unknown> };
    const then = Date.now() - 200 * 86_400_000;
    const old = kept.moves.filter(({ time }) => time < then / 1000);
    expect(old.length).toBeGreaterThan(300);
    await local.set(key, JSON.stringify({ ...kept, at: then, moves: old, back: { tron: { at: then } } }));
    const asked = pages(network.asked);
    const { watcher } = await open();
    await watcher.dug();
    // The latest, and one page from where they ended: it goes back past that day, and nothing further is asked for.
    expect([watcher.picture().moves.length, earlier(watcher), pages(network.asked) - asked]).toEqual([ALL, ["whole"], 3 + 2]);
  });

  it("is read as well for a wallet that an earlier version of the app kept: that one knew only the latest, and not how far back they went", async () => {
    const { network, local, open } = phone();
    const first = await open();
    const id = await first.watcher.add(TRON.family, TRON.address, "");
    await first.watcher.settled();
    await first.watcher.dug();
    // As that version wrote it down a minute ago: the latest three hundred at most, and nothing about what came before.
    const key = `${first.store.state.me.id}.wallet.${id}`;
    const { back: _, ...kept } = JSON.parse((await local.get(key))!) as { moves: unknown[]; back: unknown };
    await local.set(key, JSON.stringify({ ...kept, at: Date.now() - 60_000, moves: kept.moves.slice(0, 60) }));
    const asked = pages(network.asked);
    const { watcher } = await open();
    await watcher.dug();
    // Asked at once, however lately it had looked; and then for all the rest.
    expect([watcher.picture().moves.length, earlier(watcher), pages(network.asked) - asked]).toEqual([ALL, ["whole"], 3 + 6]);
  });

  it("stops at as many as the device has room for, and says so", async () => {
    const { local, open } = phone();
    const plain: Room = {
      most: FEW,
      get: async (key) => JSON.parse((await local.get(`small.${key}`)) ?? "null") as unknown,
      set: async (key, value) => local.set(`small.${key}`, JSON.stringify(value)),
    };
    const { watcher } = await open(plain);
    await watcher.add(TRON.family, TRON.address, "");
    await watcher.settled();
    await watcher.dug();
    const { wallets: [seen], moves } = watcher.picture();
    expect([moves.length, seen!.earlier, seen!.most]).toEqual([FEW, "most", FEW]);
    // The latest of them, without a hole: none of the others is newer than the oldest here.
    const oldest = Math.min(...moves.map(({ move }) => move.time));
    expect(oldest).toBeGreaterThan(Date.now() / 1000 - 800 * 86_400);
  });

  it("is asked of our server where that takes a key: from the place it named, until it says there is no more", async () => {
    const { network, open } = phone();
    const { watcher } = await open();
    const move = (n: number, days: number) => ({
      id: `base:0x${n}`, network: "base", hash: `0x${n}`, time: Math.floor(Date.now() / 1000) - days * 86_400, currency: "USDC",
      from: [{ address: SENDER, amount: 100 * n }], to: [{ address: EVM.address, amount: 100 * n }],
    });
    let busy = 1;
    network.says = ({ networks, before }) => {
      if (!(networks as Network[]).includes("base")) return undefined;
      const since = (days: number) => Math.floor(Date.now() / 1000) - days * 86_400;
      if (before === undefined) return { moves: [move(1, 1), move(2, 2)], silent: [], unread: [], read: { base: { from: "0x30", since: since(2) } } };
      // Asked only so often: the first time it has no answer.
      if (busy > 0) return (busy -= 1, { moves: [], silent: ["base"], unread: [], read: {} });
      if (before === "0x30") return { moves: [move(2, 2), move(3, 30)], silent: [], unread: [], read: { base: { from: "0x20", since: since(30) } } };
      return { moves: [move(4, 400)], silent: [], unread: [], read: { base: null } };
    };
    await watcher.add(EVM.family, EVM.address, "");
    await watcher.settled();
    await watcher.dug();
    expect(on(watcher, "base").map(({ move: { id } }) => id)).toEqual(["base:0x1", "base:0x2", "base:0x3", "base:0x4"]);
    expect([network.before, earlier(watcher)]).toEqual([[undefined, "0x30", "0x30", "0x20"], ["whole"]]);
    expect(network.waits.filter((ms) => ms >= 20_000)).toEqual([20_000]);
  });

  it("is said to be short where an index doesn't tell what came before", async () => {
    const { network, open } = phone();
    const { watcher } = await open();
    network.says = ({ networks, before }) => {
      if (!(networks as Network[]).includes("base")) return undefined;
      if (before === undefined) return { moves: [], silent: [], unread: [], read: { base: { from: "0x30", since: 1_700_000_000 } } };
      return { moves: [], silent: [], unread: ["base"], read: {} };
    };
    await watcher.add(EVM.family, EVM.address, "");
    await watcher.settled();
    await watcher.dug();
    expect(watcher.picture().wallets[0]).toMatchObject({ earlier: "short", cut: ["base"] });
    // It isn't asked again, however often the wallet is looked at.
    await watcher.refresh();
    await watcher.dug();
    expect(network.before.filter((from) => from !== undefined)).toEqual(["0x30"]);
  });
});

describe("where a device keeps what happened at its wallets", () => {
  const store = (roomy?: true) => {
    const kept = new Map<string, string>();
    return { kept, local: { get: async (key: string) => kept.get(key) ?? null, set: async (key: string, value: string) => void (value === "" ? kept.delete(key) : kept.set(key, value)), ...(roomy && { roomy }) } };
  };

  it("is the device's own store, for thousands where that has room and for a few where it hasn't and there is no database", async () => {
    // Under test there is no database, as in a web view that has none.
    expect(typeof indexedDB).toBe("undefined");
    const [wide, narrow] = [store(true), store()];
    expect([(await roomOf(wide.local, "7.")).most, (await roomOf(narrow.local, "7.")).most]).toEqual([MANY, FEW]);
    expect([MANY, FEW]).toEqual([10_000, 300]);
  });

  it("gives back what was put there as it was, nothing where nothing was, and forgets what is taken away", async () => {
    const { kept, local } = store();
    const room = await roomOf(local, "7.");
    expect(await room.get("wallet.a")).toBeNull();
    await room.set("wallet.a", { at: 5, moves: [{ id: "ton:x" }] });
    expect(await room.get("wallet.a")).toEqual({ at: 5, moves: [{ id: "ton:x" }] });
    expect([...kept.keys()]).toEqual(["wallet.a"]);
    await room.set("wallet.a", null);
    expect([await room.get("wallet.a"), kept.size]).toEqual([null, 0]);
  });
});
