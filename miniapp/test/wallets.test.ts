// The part about wallets: what the user's log says, what this device
// remembers and what the networks' indexes tell, as one picture. The indexes
// answer here as they do in the demo, in their own shapes.

import { CC_API, GENERAL } from "@nonbank/core";
import { KNOWN_KEY, MARK_KEY, type Recognised, WALLET_KEY, recognise } from "@nonbank/core/chains";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Store } from "../src/data/store.ts";
import { SAMPLE_WALLETS, demoFetch } from "../src/demo/chain.ts";
import { fill } from "../src/demo/story.ts";
import { CAST, World } from "../src/demo/world.ts";
import { OLD_MS, Watcher } from "../src/wallets/watch.ts";
import { titleOf, whoOf } from "../src/wallets/words.ts";

const [TON, BTC, EVM] = SAMPLE_WALLETS.map((text) => recognise(text)!) as [Recognised, Recognised, Recognised];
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
 * and `refuse` says which are told so whenever they are asked.
 * `open` is the app opened once more on the same phone: what the log and the
 * device hold is still there.
 */
function phone() {
  const network = { on: true, busy: 0, refuse: (_url: string): boolean => false, asked: [] as string[], waits: [] as number[], quiet: async () => {} };
  const { cloud, local } = world.storage("alex");
  const open = async () => {
    const store = new Store({
      api: world.api(CAST.alex), user: CAST.alex, cloud, local, scan: async () => { throw new Error(); }, quiet: () => network.quiet(),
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
        return demoFetch(url, body);
      },
    });
    await store.start();
    const watcher = new Watcher(store, { wait: async (ms) => void network.waits.push(ms) });
    await watcher.settled();
    return { store, watcher };
  };
  return { network, local, open };
}

const lines = (store: Store, prefix: string) => [...store.desk.log.list<unknown>(prefix)].map(([key]) => key);
const titles = (watcher: Watcher) => watcher.picture().moves.map((shown) => titleOf(shown));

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
    expect(watcher.picture().moves.map(({ move, net }) => [move.network, move.currency, net])).toEqual([
      ["eth", "USDC", -2000], ["eth", "ETH", -12189], ["eth", "USDC", 25000], ["eth", "ETH", 100000],
    ]);
    // Of Base only what is held is read: nobody is asked what happened there, and that is no silence of this time.
    expect(seen!.silent).toEqual([]);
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
    const [, , usdc, eth] = watcher.picture().moves;
    expect([usdc!.who, eth!.who]).toEqual([SENDER, SENDER]);

    await watcher.mark(usdc!.move.id, { category: "rent" });
    // The other transfer from the same sender is under it too.
    expect(watcher.picture().byId.get(eth!.move.id)!.category).toBe("rent");
    expect(lines(store, KNOWN_KEY)).toEqual([KNOWN_KEY + SENDER]);
    await watcher.mark(eth!.move.id, { category: GENERAL });
    expect([usdc, eth].map((one) => watcher.picture().byId.get(one!.move.id)!.category)).toEqual(["rent", GENERAL]);

    await watcher.mark(usdc!.move.id, { title: "Rent from the flatmate", note: "for March" });
    expect(watcher.picture().byId.get(usdc!.move.id)).toMatchObject({ title: "Rent from the flatmate", note: "for March", category: "rent" });
    expect(watcher.feed().items.find(({ id }) => id === usdc!.move.id)).toMatchObject({ title: "Rent from the flatmate", note: "for March", category: "rent" });
    // The user's title taken away: it is named by who it was with again.
    await watcher.mark(usdc!.move.id, { title: undefined });
    expect(titleOf(watcher.picture().byId.get(usdc!.move.id)!)).toBe(titleOf(usdc!));

    // Whether it counts is said of both that came from this sender: nobody says it again for each.
    const counted = watcher.feed().entries.length;
    const kinds = () => [usdc, eth].map((one) => watcher.picture().byId.get(one!.move.id)!.kind);
    await watcher.mark(usdc!.move.id, { counts: false });
    expect(watcher.picture().byId.get(usdc!.move.id)).toMatchObject({ kind: "skip", note: "for March" });
    expect(watcher.picture().byId.get(usdc!.move.id)!.why).toBeUndefined();
    expect(kinds()).toEqual(["skip", "skip"]);
    expect(watcher.feed().entries.length).toBe(counted - 2);
    // It is kept with the address, next to what it is usually paid for: the marks of the two say only what else was said of them.
    expect(watcher.picture().known.get(SENDER)).toEqual({ category: "rent", counts: { in: false } });
    expect(lines(store, MARK_KEY).sort()).toEqual([MARK_KEY + usdc!.move.id, MARK_KEY + eth!.move.id].sort());
    expect([usdc, eth].map((one) => watcher.picture().marks.get(one!.move.id)!.counts)).toEqual([undefined, undefined]);
    // Said the other way of the other one, both count again.
    await watcher.mark(eth!.move.id, { counts: true });
    expect(kinds()).toEqual(["income", "income"]);
    expect(watcher.feed().entries.length).toBe(counted);
    expect(watcher.picture().known.get(SENDER)).toEqual({ category: "rent", counts: { in: true } });
  });

  it("lets what was said of single transfers before give way to what is said of them all", async () => {
    const { store, watcher } = await phone().open();
    await watcher.add(EVM.family, EVM.address, "");
    await watcher.settled();
    const [, , usdc, eth] = watcher.picture().moves;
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
  /** The same watcher a minute later: by then an index that was left alone is asked again. */
  const later = async (act: () => Promise<void>) => {
    const real = Date.now;
    Date.now = () => real() + 60_000;
    try {
      await act();
    } finally {
      Date.now = real;
    }
  };

  it("is left alone once it has said so twice: what is held is shown, and what happened is said not to be known", async () => {
    const { network, open } = phone();
    const { watcher } = await open();
    network.refuse = (url) => new URL(url).host === "api.routescan.io";
    await watcher.add(EVM.family, EVM.address, "");
    await watcher.settled();
    const [seen] = watcher.picture().wallets;
    expect(seen).toMatchObject({ failed: false, busy: false, silent: ["eth"] });
    expect(seen!.holdings.length).toBe(4);
    expect(watcher.picture().moves).toEqual([]);
    // It was asked once, and once more after a while.
    const times = () => network.asked.filter((host) => host === "api.routescan.io").length;
    expect(times()).toBe(2);
    // Asked for again by hand at once, the nodes tell what is held anew, and the index isn't troubled.
    await watcher.refresh();
    expect([times(), watcher.picture().wallets[0]!.silent]).toEqual([2, ["eth"]]);

    // It answers again: asked for by hand a while later, what happened is there.
    network.refuse = () => false;
    await later(() => watcher.refresh());
    expect(watcher.picture().wallets[0]).toMatchObject({ silent: [] });
    expect(watcher.picture().moves.length).toBe(4);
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
    await later(() => watcher.refresh());
    expect(watcher.picture().wallets[0]).toMatchObject({ failed: false, silent: [] });
    expect(watcher.picture().moves.length).toBe(6);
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
