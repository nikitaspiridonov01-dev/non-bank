// The app's store against the real server code, with several people at once.

import { BACKUP_APP, GENERAL, importIos, ownCategoryId, readBackup } from "@nonbank/core";
import { classifyKind } from "@nonbank/core/receipt";
import { autoSplit, corrected } from "@nonbank/core/receipt/habits";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Api, ApiFailure } from "../src/data/api.ts";
import { Store } from "../src/data/store.ts";
import { savedCc } from "../src/demo/cc.ts";
import { RECEIPT, receiptLines } from "../src/demo/receipt.ts";
import { fill } from "../src/demo/story.ts";
import { type Draft, fromSplit, toSplit } from "../src/lib/draft.ts";
import { feed, table } from "../src/lib/feed.ts";
import { type BotMessage, CAST, World } from "../src/demo/world.ts";

let world: World;
let invite: string;
let messages: BotMessage[];

beforeEach(async () => {
  world = await World.create(async (w) => { invite = (await fill(w)).invite; });
  world.latency = 0;
  messages = [];
  world.messages.on((message) => void messages.push(message));
});

afterEach(() => world.close());

const open = async (who: "alex" | "boris" | "dan") => {
  const store = world.store(who);
  await store.start();
  return store;
};
const debts = ({ state }: Store) =>
  Object.fromEntries([...state.debts].filter(([, sums]) => Object.keys(sums).length > 0).map(([id, sums]) => [state.people.find((p) => p.id === id)?.name, sums]));
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/**
 * Alex's store with a connection that can be cut. `lose`: what is asked
 * arrives, the answer doesn't. `down`: the server answers that it is broken.
 */
function withSwitch(): { store: Store; network: { on: boolean; lose: boolean; down: boolean; asked: string[] } } {
  const network = { on: true, lose: false, down: false, asked: [] as string[] };
  const api = world.api(CAST.alex);
  const flaky = (async (method, input) => {
    network.asked.push(method);
    if (!network.on) throw new ApiFailure("offline");
    if (network.down) throw new ApiFailure("internal");
    const answer = await api(method, input);
    if (network.lose) throw new ApiFailure("offline");
    return answer;
  }) as Api;
  const { cloud, local } = world.storage("alex");
  const store = new Store({ api: flaky, user: CAST.alex, cloud, local, fetch: async () => { throw new Error("offline"); }, scan: async () => { throw new Error(); } });
  return { store, network };
}

describe("the story", () => {
  it("adds up, and looks the same from the other side", async () => {
    const [alex, boris] = [await open("alex"), await open("boris")];
    expect(debts(alex)).toEqual({ Mila: { EUR: 7577 }, Dan: { EUR: 3331 }, Boris: { EUR: -1615, RSD: -120_000 }, Vera: { EUR: -1500 } });
    expect(debts(boris).Alex).toEqual({ EUR: 1615, RSD: 120_000 });
    expect(boris.state.settings.currency).toBe("EUR"); // what most of the splits are in
    expect(alex.state.expenses.length).toBe(25);
  });
});

describe("paying back", () => {
  it("counts at once, tells the other side, and can be undone by them", async () => {
    const [alex, boris] = [await open("alex"), await open("boris")];
    await alex.payBack("u1001", "u1003", 1615, "EUR");
    expect(debts(alex).Boris).toEqual({ RSD: -120_000 });
    await settle();
    expect(messages).toMatchObject([{ to: "boris", html: "💸 <b>Alex</b> paid you back €16.15." }]);
    await boris.sync();
    expect(debts(boris).Alex).toEqual({ RSD: 120_000 });

    await world.press("boris", messages[0]!.buttons.find((button) => button.callback_data)!.callback_data!);
    await Promise.all([alex.sync(), boris.sync()]);
    expect(debts(alex).Boris).toEqual({ EUR: -1615, RSD: -120_000 });
    expect(debts(boris).Alex).toEqual({ EUR: 1615, RSD: 120_000 });
  });

  it("closes every debt with a friend at once: one message to them, with one button that takes all of it back", async () => {
    const [alex, boris] = [await open("alex"), await open("boris")];
    await alex.settleAll("u1003", [["EUR", -1615], ["RSD", -120_000]], { from: "u1001", currency: "CHF", amount: 2435 });
    expect(debts(alex).Boris).toBeUndefined();
    // Each currency is closed by a payback of its own, to the cent, whatever was handed over for them.
    expect(alex.state.splits.filter(({ kind }) => kind === "payback").slice(0, 2).map(({ total, currency, members }) => [total, currency, members.map(({ id }) => id)]).sort())
      .toEqual([[120_000, "RSD", ["u1001", "u1003"]], [1615, "EUR", ["u1001", "u1003"]]]);
    await settle();
    expect(messages.map(({ to, html }) => [to, html])).toEqual([["boris", "🤝 <b>Alex</b> settled everything between you: €16.15 and RSD\u00a01,200.\nPaid to you for all of it: CHF\u00a024.35."]]);
    await boris.sync();
    expect(debts(boris).Alex).toBeUndefined();

    await world.press("boris", messages[0]!.buttons.find((button) => button.callback_data)!.callback_data!);
    await Promise.all([alex.sync(), boris.sync()]);
    expect(debts(alex).Boris).toEqual({ EUR: -1615, RSD: -120_000 });
    expect(debts(boris).Alex).toEqual({ EUR: 1615, RSD: 120_000 });
    await settle();
    expect(messages.slice(1).map(({ to, html }) => [to, html])).toEqual([["alex", "↩️ <b>Boris</b> cancelled the payback of €16.15 and RSD\u00a01,200. The debts are as they were before."]]);
  });

  it("goes each way that a debt goes", async () => {
    const [alex, boris] = [await open("alex"), await open("boris")];
    await boris.settleAll("u1001", [["EUR", 1615], ["RSD", 120_000]], { from: "u1001", currency: "EUR", amount: 2634 });
    await alex.sync();
    expect([debts(boris).Alex, debts(alex).Boris]).toEqual([undefined, undefined]);
    expect(boris.state.splits.filter(({ kind, createdBy }) => kind === "payback" && createdBy === "u1003").every(({ members }) => members[0]!.id === "u1001")).toBe(true);
  });
});

describe("a friend who opens a link", () => {
  it("takes their name and finds every split they are in", async () => {
    const [alex, dan] = [await open("alex"), await open("dan")];
    const { people, split } = await dan.openInvite(invite);
    expect(split.title).toBe("Trattoria Gatto");
    expect(people.map(({ name }) => name)).toEqual(["Dan"]);
    await dan.acceptInvite(invite, people[0]!.id);
    expect(debts(dan)).toEqual({ Alex: { EUR: -3331 } });
    expect(dan.state.splits.map(({ title }) => title)).toEqual(["Groceries for the party", "Trattoria Gatto"]);
    // On Alex's side it is still one Dan, with the same debt, now in colors.
    await alex.sync();
    expect(debts(alex).Dan).toEqual({ EUR: 3331 });
    expect(alex.state.people.find(({ name }) => name === "Dan")).toMatchObject({ id: "u1004", telegram: true });
  });

  it("keeps the part that was typed for them under the name they had", async () => {
    const [alex, dan] = [await open("alex"), await open("dan")];
    const name = alex.state.people.find((person) => person.name === "Dan")!.id;
    // A cabin in three parts, two of them Alex's, saved while Dan is still only a name.
    const draft: Draft = {
      title: "Cabin", emoji: "🏡", category: "travel", note: "", currency: "EUR", date: null, mode: "amounts", total: "90",
      people: [alex.state.me.id, name], owed: {}, weights: { unit: "parts", of: { [alex.state.me.id]: "2", [name]: "1" } }, paid: alex.state.me.id, lines: [],
    };
    const { data } = toSplit(draft, Math.floor(Date.now() / 1000));
    await alex.saveSplit("cabinparts000001", 0, data);
    expect((await alex.details("cabinparts000001")).weights).toEqual({ unit: "parts", of: { u1001: 2, [name]: 1 } });

    await dan.acceptInvite(invite, (await dan.openInvite(invite)).people[0]!.id);
    await alex.sync();
    // The split itself was not saved again: it still names the name. The app reads it as the person Dan is now.
    for (const store of [alex, dan]) {
      const details = await store.details("cabinparts000001");
      expect(details.weights).toEqual({ unit: "parts", of: { u1001: 2, u1004: 1 } });
      expect(fromSplit(details, details.lines)).toMatchObject({ people: ["u1001", "u1004"], weights: { unit: "parts", of: { u1001: "2", u1004: "1" } } });
    }
  });
});

describe("a friend without Telegram", () => {
  it("gets one link to everything shared, which is also their way into the app", async () => {
    const [alex, dan] = [await open("alex"), await open("dan")];
    const name = alex.state.people.find((person) => person.name === "Dan")!.id;
    const link = await alex.debtsLink(name);
    expect(link.web).toBe(`https://non-bank.app/d/${link.token}`);
    expect(link.url).toBe(`https://t.me/nonbank_bot?startapp=i_${link.token}`);
    // The same one while it lasts, and not the link of any split.
    expect(await alex.debtsLink(name)).toEqual(link);
    expect((await alex.invite(alex.state.splits.find(({ title }) => title === "Trattoria Gatto")!.id)).token).not.toBe(link.token);

    // Dan is on Telegram after all: the link opens on the latest of what they share, with his name alone to take.
    const preview = await dan.openInvite(link.token);
    expect(preview).toMatchObject({ joined: false, from: "Alex", people: [{ id: name, name: "Dan" }] });
    await dan.acceptInvite(link.token, name);
    expect(dan.state.splits.length).toBeGreaterThan(0);
    expect(dan.state.splits.every((split) => split.members.some(({ id }) => id === "u1004"))).toBe(true);
    // From then on there is nothing to make a link for.
    await alex.sync();
    await expect(alex.debtsLink(name)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("without a connection", () => {
  /** A dinner with one friend, paid by Alex. */
  const dinner = (friend: string, title = "Late dinner"): Parameters<Store["saveSplit"]>[2] => ({
    kind: "expense", mode: "equal", title, emoji: "🍜", category: "food", note: "", currency: "EUR", total: 3000,
    date: Math.floor(Date.now() / 1000) - 60, members: [{ id: "u1001", paid: 3000, owed: 1500 }, { id: friend, paid: 0, owed: 1500 }],
  });
  const unsent = (store: Store) => [...store.state.unsent];
  const taxi = (store: Store) => store.state.splits.find(({ title }) => title === "Taxi to the airport" || title === "Cab")!;

  it("shows what the device remembers, keeps what is made, and sends it when the connection is back", async () => {
    const { store, network } = withSwitch();
    await store.start();
    network.on = false;
    // Paid back without a connection: it counts at once, and waits.
    const id = await store.payBack("u1001", "u1003", 1615, "EUR");
    expect(debts(store).Boris).toEqual({ RSD: -120_000 });
    expect(unsent(store)).toEqual([[id, null]]);
    expect(store.state.splits.find((split) => split.id === id)).toMatchObject({ kind: "payback", total: 1615, version: 1, createdBy: "u1001" });
    const boris = await open("boris");
    expect(boris.state.splits.some((split) => split.id === id)).toBe(false);

    // Closed and opened again, still without a connection: it is there, and it still counts.
    const next = withSwitch();
    next.network.on = false;
    await next.store.start();
    expect(next.store.state).toMatchObject({ ready: true, synced: true, trouble: "offline" });
    expect(debts(next.store).Boris).toEqual({ RSD: -120_000 });
    expect(unsent(next.store)).toEqual([[id, null]]);

    // The connection is back: the next look sends it, and the other side hears of it.
    messages = [];
    next.network.on = true;
    await next.store.poll();
    expect(next.store.state.trouble).toBeNull();
    expect(unsent(next.store)).toEqual([]);
    expect(debts(next.store).Boris).toEqual({ RSD: -120_000 });
    await boris.sync();
    expect(boris.state.splits.find((split) => split.id === id)).toMatchObject({ kind: "payback", total: 1615 });
    await settle();
    expect(messages.filter(({ to }) => to === "boris").map(({ html }) => html)).toEqual(["💸 <b>Alex</b> paid you back €16.15."]);
    // Nothing is left to send on another start.
    const third = withSwitch();
    await third.store.start();
    expect(unsent(third.store)).toEqual([]);
    expect(third.store.state.splits.filter((split) => split.id === id)).toHaveLength(1);
  });

  it("closes every debt with a friend at once, and sends that as one thing when the connection is back", async () => {
    const { store, network } = withSwitch();
    await store.start();
    network.on = false;
    await store.settleAll("u1003", [["EUR", -1615], ["RSD", -120_000]], { from: "u1001", currency: "EUR", amount: 2634 });
    expect(debts(store).Boris).toBeUndefined();
    expect(unsent(store)).toHaveLength(2);

    // Also after the app was closed. The first try arrives, but its answer is lost on the way back.
    const next = withSwitch();
    next.network.lose = true;
    messages = [];
    await next.store.start();
    expect([debts(next.store).Boris, unsent(next.store).length]).toEqual([undefined, 2]);
    next.network.lose = false;
    await next.store.poll();
    expect(unsent(next.store)).toEqual([]);
    expect(next.network.asked.filter((method) => method === "settle_all" || method === "split_save")).toEqual(["settle_all", "settle_all"]);
    await settle();
    expect(messages.filter(({ to }) => to === "boris").map(({ html }) => html)).toEqual(["🤝 <b>Alex</b> settled everything between you: €16.15 and RSD\u00a01,200.\nPaid to you for all of it: €26.34."]);
    const boris = await open("boris");
    expect(debts(boris).Alex).toBeUndefined();
    expect(boris.state.splits.filter(({ id }) => /-[12]$/.test(id)).map(({ kind, version, currency }) => [kind, version, currency]).sort()).toEqual([["payback", 1, "EUR"], ["payback", 1, "RSD"]]);
  });

  it("sends those paybacks one by one once one of them was changed or removed while they waited", async () => {
    const { store, network } = withSwitch();
    await store.start();
    network.on = false;
    await store.settleAll("u1003", [["EUR", -1615], ["RSD", -120_000]], { from: "u1001", currency: "EUR", amount: 2634 });
    const [[first]] = unsent(store) as [[string, null]];
    await store.deleteSplit(first);
    expect(debts(store).Boris).toEqual({ EUR: -1615 });
    messages = [];
    network.asked.length = 0;
    network.on = true;
    await store.poll();
    expect([unsent(store), network.asked.includes("settle_all")]).toEqual([[], false]);
    await settle();
    expect(messages.filter(({ to }) => to === "boris").map(({ html }) => html)).toEqual(["💸 <b>Alex</b> paid you back RSD\u00a01,200."]);
  });

  it("keeps all of those paybacks when the server won't take one of them, and sends them all again when asked to", async () => {
    const { store, network } = withSwitch();
    await store.start();
    network.on = false;
    // A currency nobody knows.
    await store.settleAll("u1003", [["EUR", -1615], ["RSD!", -120_000]], { from: "u1001", currency: "EUR", amount: 2634 });
    network.on = true;
    await store.poll();
    expect(unsent(store).map(([, why]) => why)).toEqual(["bad_request", "bad_request"]);
    network.asked.length = 0;
    await store.retry(unsent(store)[0]![0]);
    expect([unsent(store).map(([, why]) => why), network.asked.filter((method) => method === "settle_all")]).toEqual([["bad_request", "bad_request"], ["settle_all"]]);
    // With a connection nothing of it stays: the sheet says why.
    for (const [id] of unsent(store)) await store.deleteSplit(id);
    const before = debts(store);
    await expect(store.settleAll("u1003", [["EUR", -1615], ["RSD!", -120_000]], { from: "u1001", currency: "EUR", amount: 2634 })).rejects.toMatchObject({ code: "bad_request" });
    expect([unsent(store), debts(store)]).toEqual([[], before]);
  });

  it("still needs one to change or delete what the server has, and for what must not wait", async () => {
    const { store, network } = withSwitch();
    await store.start();
    const before = debts(store);
    network.on = false;
    const { id, version, createdBy: _, createdAt: __, changedAt: ___, hasLines: ____, ...data } = taxi(store);
    await expect(store.saveSplit(id, version, { ...data, title: "Cab" })).rejects.toMatchObject({ code: "offline" });
    expect(taxi(store).title).toBe("Taxi to the airport");
    await expect(store.deleteSplit(id)).rejects.toMatchObject({ code: "offline" });
    expect(taxi(store)).toBeDefined();
    // The first of a plan's splits: the plan itself can't be set up, so it isn't kept either.
    await expect(store.saveSplit("plannedsplit0001", 0, dinner("u1003"), [], { wait: false })).rejects.toMatchObject({ code: "offline" });
    expect(unsent(store)).toEqual([]);
    expect(debts(store)).toEqual(before);
  });

  it("sends a friend before the split they are in, and both once", async () => {
    const { store, network } = withSwitch();
    await store.start();
    network.on = false;
    const zoe = await store.addPerson("Zoe");
    expect(zoe).toMatch(/^p[0-9A-Za-z]{12}$/);
    expect(store.state.people.find(({ id }) => id === zoe)).toMatchObject({ name: "Zoe", telegram: false });
    await store.saveSplit("offlinedinner001", 0, dinner(zoe));
    expect(debts(store).Zoe).toEqual({ EUR: 1500 });
    expect(unsent(store)).toEqual([["offlinedinner001", null]]);
    // The card of it has everything, though the server knows nothing.
    expect(await store.details("offlinedinner001")).toMatchObject({ title: "Late dinner", lines: [], history: [], version: 1 });

    // The first try reaches the server, but its answers are lost on the way back.
    network.on = true;
    network.lose = true;
    await store.poll();
    expect(unsent(store)).toEqual([["offlinedinner001", null]]);
    network.lose = false;
    await store.poll();
    expect(unsent(store)).toEqual([]);

    // As the server has it: one Zoe under the id she was given here, one dinner.
    const fresh = await open("alex");
    expect(fresh.state.people.filter(({ name }) => name === "Zoe").map(({ id }) => id)).toEqual([zoe]);
    expect(fresh.state.splits.filter(({ title }) => title === "Late dinner").map(({ id, version }) => [id, version])).toEqual([["offlinedinner001", 1]]);
    expect(debts(fresh).Zoe).toEqual({ EUR: 1500 });
    expect((await fresh.details("offlinedinner001")).history.map(({ kind }) => kind)).toEqual(["created"]);
  });

  it("lets what waits be changed or thrown away before it goes", async () => {
    const { store, network } = withSwitch();
    await store.start();
    const before = debts(store);
    network.on = false;
    await store.saveSplit("offlinedinner001", 0, dinner("u1003"));
    await store.saveSplit("offlinedinner002", 0, dinner("u1003", "Never mind"));
    // Changed as the screen does it: from the version it shows.
    await store.saveSplit("offlinedinner001", 1, { ...dinner("u1003", "Supper"), total: 2000, members: [{ id: "u1001", paid: 2000, owed: 1000 }, { id: "u1003", paid: 0, owed: 1000 }] });
    await store.deleteSplit("offlinedinner002");
    expect(unsent(store)).toEqual([["offlinedinner001", null]]);
    expect(store.state.splits.find(({ id }) => id === "offlinedinner001")).toMatchObject({ title: "Supper", total: 2000 });

    network.on = true;
    await store.refresh();
    expect(unsent(store)).toEqual([]);
    const boris = await open("boris");
    expect(boris.state.splits.filter(({ title }) => ["Late dinner", "Supper", "Never mind"].includes(title)).map(({ title, total, version }) => [title, total, version]))
      .toEqual([["Supper", 2000, 1]]);
    // From now on it is on the server, and is changed and deleted there.
    await store.deleteSplit("offlinedinner001");
    expect(debts(store)).toEqual(before);
    await boris.sync();
    expect(boris.state.splits.some(({ id }) => id === "offlinedinner001")).toBe(false);
  });

  it("keeps what the server won't take on the screen, with the reason, until it is put right or removed", async () => {
    const { store, network } = withSwitch();
    await store.start();
    const before = debts(store);
    // With a connection a refusal is an error on the screen it was typed on, and nothing is kept.
    await expect(store.saveSplit("refusedsplit0001", 0, dinner("pNobody000001"))).rejects.toMatchObject({ code: "bad_request", detail: "members: pNobody000001" });
    expect([unsent(store), debts(store)]).toEqual([[], before]);

    // Made without one, it is found out later: it stays, marked, and what was made after it still goes.
    network.on = false;
    await store.saveSplit("refusedsplit0001", 0, dinner("pNobody000001"));
    await store.saveSplit("offlinedinner001", 0, dinner("u1003"));
    network.on = true;
    await store.poll();
    expect(unsent(store)).toEqual([["refusedsplit0001", "bad_request"]]);
    expect(store.state.splits.some(({ id }) => id === "refusedsplit0001")).toBe(true);
    // Not tried again by itself, also after a restart: the answer would be the same.
    const next = withSwitch();
    await next.store.start();
    await next.store.poll();
    await next.store.refresh();
    expect(unsent(next.store)).toEqual([["refusedsplit0001", "bad_request"]]);
    expect(next.network.asked.filter((method) => method === "split_save")).toEqual([]);

    // Put right, it goes.
    await next.store.saveSplit("refusedsplit0001", 1, dinner("u1003", "Put right"));
    expect(unsent(next.store)).toEqual([]);
    expect((await open("boris")).state.splits.find(({ id }) => id === "refusedsplit0001")).toMatchObject({ title: "Put right", version: 1 });

    // Or it is removed: there was nobody to tell.
    next.network.on = false;
    await next.store.saveSplit("refusedsplit0002", 0, dinner("pNobody000001"));
    next.network.on = true;
    await next.store.poll();
    expect(unsent(next.store)).toEqual([["refusedsplit0002", "bad_request"]]);
    // A change that is refused as well leaves it as it was.
    await expect(next.store.saveSplit("refusedsplit0002", 1, dinner("pNobody000002", "Still wrong"))).rejects.toMatchObject({ code: "bad_request" });
    expect(next.store.state.splits.find(({ id }) => id === "refusedsplit0002")).toMatchObject({ title: "Late dinner" });
    expect(unsent(next.store)).toEqual([["refusedsplit0002", "bad_request"]]);
    await next.store.deleteSplit("refusedsplit0002");
    expect(unsent(next.store)).toEqual([]);
    expect(next.store.state.splits.some(({ id }) => id === "refusedsplit0002")).toBe(false);
  });

  it("starts whatever this device kept of what waits, and keeps the whole of it that is whole", async () => {
    const { local } = world.storage("alex");
    for (const kept of ["not json", "{}", JSON.stringify([null, 5, { kind: "split", id: "x" }, { kind: "person", id: "pOffline00001" }, { kind: "other", id: "y", name: "z" }])]) {
      await local.set("u1001.unsent", kept);
      const { store } = withSwitch();
      await store.start();
      expect(store.state, kept).toMatchObject({ ready: true, synced: true, trouble: null });
      expect(unsent(store), kept).toEqual([]);
    }
    // One whole entry among the damaged ones is still sent.
    await local.set("u1001.unsent", JSON.stringify([{ kind: "split" }, { kind: "split", id: "keptdinner000001", data: dinner("u1003", "Kept"), lines: [], at: Math.floor(Date.now() / 1000) }]));
    const { store } = withSwitch();
    await store.start();
    expect(unsent(store)).toEqual([]);
    expect((await open("boris")).state.splits.find(({ id }) => id === "keptdinner000001")).toMatchObject({ title: "Kept", version: 1 });
  });

  it("waits for a server that is down as well, and says so when it goes on for too long", async () => {
    const { store, network } = withSwitch();
    await store.start();
    network.down = true;
    const id = await store.payBack("u1001", "u1003", 500, "EUR");
    expect(unsent(store)).toEqual([[id, null]]);
    for (let i = 0; i < 3; i++) await store.poll();
    expect(unsent(store)).toEqual([[id, null]]);
    await store.poll();
    expect(unsent(store)).toEqual([[id, "internal"]]);
    // It is not tried by itself any more; the user can ask for another try.
    network.down = false;
    await store.poll();
    expect(unsent(store)).toEqual([[id, "internal"]]);
    await store.retry(id);
    expect(unsent(store)).toEqual([]);
    expect((await open("boris")).state.splits.find((split) => split.id === id)).toMatchObject({ kind: "payback", total: 500 });
  });
});

describe("the first start without a connection", () => {
  it("doesn't pretend there is nothing", async () => {
    const { store, network } = withSwitch();
    network.on = false;
    await store.start();
    expect(store.state).toMatchObject({ ready: true, synced: false, trouble: "offline" });
    network.on = true;
    await store.sync();
    expect(store.state).toMatchObject({ synced: true, trouble: null });
    expect(store.state.splits).not.toHaveLength(0);
  });
});

describe("rates that don't come", () => {
  it("don't keep the app from opening, and are used when they do", async () => {
    let answer = (_: Awaited<ReturnType<typeof savedCc>>) => {};
    const store = new Store({
      api: world.api(CAST.alex), user: CAST.alex, ...world.storage("alex"), scan: async () => { throw new Error(); },
      fetch: () => new Promise((resolve) => { answer = resolve; }),
    });
    const started = store.start();
    await vi.waitFor(() => expect(store.state.ready).toBe(true), 3000);
    expect(store.state).toMatchObject({ synced: true, rates: null });
    expect(debts(store).Boris).toEqual({ EUR: -1615, RSD: -120_000 });
    answer(await savedCc(""));
    await started;
    expect(store.state.rates?.base).toBe("USD");
  });
});

describe("two people editing one split", () => {
  it("keeps the first change and shows it to the second", async () => {
    const [alex, boris] = [await open("alex"), await open("boris")];
    const taxi = (store: Store) => store.state.splits.find(({ title }) => title === "Taxi to the airport")!;
    const { id, version, createdBy: _, createdAt: __, changedAt: ___, hasLines: ____, ...data } = taxi(alex);
    await alex.saveSplit(id, version, { ...data, title: "Taxi home" });
    await expect(boris.saveSplit(id, version, { ...data, title: "Cab" })).rejects.toMatchObject({ code: "conflict" });
    expect(boris.state.splits.find((split) => split.id === id)!.title).toBe("Taxi home");
    const { history } = await boris.details(id);
    expect(history[0]).toMatchObject({ by: "u1001", kind: "edited", changes: [["title", "Taxi to the airport", "Taxi home"]] });
  });

  it("gives a deleted one back", async () => {
    const alex = await open("alex");
    const before = debts(alex);
    const dinner = alex.state.splits.find(({ title }) => title === "Trattoria Gatto")!;
    await alex.deleteSplit(dinner.id);
    expect(debts(alex)).not.toEqual(before);
    await alex.restoreSplit(dinner.id, dinner.version + 1);
    expect(debts(alex)).toEqual(before);
  });
});

describe("the look for news while the app is open", () => {
  const MINUTE = 60_000;
  beforeEach(() => void vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());
  const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * MINUTE);

  /** Every sync Alex's app has asked for, by kind. */
  let asked: string[];
  beforeEach(() => { asked = []; });
  const services = (who: "alex" | "boris" = "alex") => {
    const { cloud, local } = world.storage(who);
    return { user: CAST[who], cloud, local, fetch: savedCc, scan: async () => { throw new Error(); } };
  };
  /** The way to the server that writes down each sync. */
  const counted = (who: "alex" | "boris" = "alex"): Api => {
    const api = world.api(CAST[who]);
    return (async (method, input = {}) => {
      if (method === "sync") asked.push((input as { light?: boolean }).light === true ? "light" : "full");
      return api(method, input);
    }) as Api;
  };
  /** Someone's app, started and up to date; what it asks from here on is written down. */
  const watched = async (who: "alex" | "boris" = "alex") => {
    const store = new Store({ ...services(who), api: counted(who) });
    await store.start();
    await settle();
    asked.length = 0;
    return { store, syncs: () => [...asked] };
  };

  it("asks lightly, and leaves the screen alone when nothing is new", async () => {
    const { store, syncs } = await watched();
    const before = store.state;
    let drawn = 0;
    store.subscribe(() => { drawn += 1; });
    for (let i = 0; i < 4; i++) await store.poll();
    expect(syncs()).toEqual(["light", "light", "light", "light"]);
    expect([store.state === before, drawn]).toEqual([true, 0]);
  });

  it("brings a friend's split within one look, with the people in it", async () => {
    const { store } = await watched();
    const boris = await open("boris");
    const count = store.state.splits.length;
    await boris.saveSplit("lightsync0000001", 0, {
      kind: "expense", mode: "equal", title: "Cinema", emoji: "🎬", category: "entertainment", note: "", currency: "EUR", total: 2400,
      date: Math.floor(Date.now() / 1000), members: [{ id: boris.state.me.id, paid: 2400, owed: 1200 }, { id: store.state.me.id, paid: 0, owed: 1200 }],
    });
    await store.poll();
    expect([store.state.splits.length, store.state.splits.some((split) => split.title === "Cinema")]).toEqual([count + 1, true]);
  });

  it("asks less often after a few quiet minutes, and in full once in half an hour", async () => {
    const { store, syncs } = await watched();
    for (let i = 0; i < 36; i++) await store.poll();
    // Eight looks in a row, then every third one (the 9th … the 36th): all of them light.
    expect(syncs()).toEqual(Array.from({ length: 8 + 10 }, () => "light"));
    // Half an hour after the app last asked for everything, the next look that asks does so again.
    later(31);
    for (let i = 0; i < 3; i++) await store.poll();
    expect(syncs().slice(18)).toEqual(["full"]);
    for (let i = 0; i < 3; i++) await store.poll();
    expect(syncs().slice(19)).toEqual(["light"]);
    // Coming back to the app starts over: it looks every time again.
    await store.refresh();
    const after = syncs().length;
    for (let i = 0; i < 3; i++) await store.poll();
    expect(syncs().slice(after)).toEqual(["light", "light", "light"]);
  });

  it("leaves a friend's new name for the next full sync, half an hour away at most", async () => {
    const { store, syncs } = await watched("boris");
    const alex = await open("alex");
    const alexHere = () => store.state.people.find(({ id }) => id === alex.state.me.id)?.name;
    await alex.rename("Sasha");
    await store.poll();
    // Coming back to the app soon after is a light look as well.
    await store.refresh();
    expect([syncs(), alexHere()]).toEqual([["light", "light"], "Alex"]);
    later(31);
    await store.refresh();
    expect([syncs(), alexHere()]).toEqual([["light", "light", "full"], "Sasha"]);
  });

  it("shows within one look that a friend has joined", async () => {
    const { store, syncs } = await watched();
    const before = store.state.people.filter((person) => person.telegram).length;
    const dan = await open("dan");
    await dan.acceptInvite(invite, (await dan.openInvite(invite)).people[0]!.id);
    await store.poll();
    expect([syncs(), store.state.people.filter((person) => person.telegram).length]).toEqual([["light"], before + 1]);
  });

  it("starts with a light look when it asked for everything not long ago, and with a full one otherwise", async () => {
    await watched();
    // The same device a few minutes later: what it keeps is enough.
    later(5);
    const again = new Store({ ...services(), api: counted() });
    await again.start();
    expect(asked).toEqual(["light"]);
    expect(again.state.people.length).toBeGreaterThan(0);
    // An hour later it asks for all of it; and so does a device that kept things before this was counted.
    later(60);
    asked.length = 0;
    await new Store({ ...services(), api: counted() }).start();
    expect(asked).toEqual(["full"]);
  });

  it("shows news once nothing is scrolled any more, and what the user does at once", async () => {
    let still: (() => void) | null = null;
    /** Whether a finger moves the page: whoever waits is told once it is gone. */
    let scrolling = false;
    const alex = world.store("alex", { quiet: () => (scrolling ? new Promise((go) => { still = go; }) : Promise.resolve()) });
    await alex.start();
    const boris = await open("boris");
    scrolling = true;
    await boris.payBack("u1001", "u1003", 1615, "EUR");
    const look = alex.poll();
    await settle();
    expect([debts(alex).Boris, still === null]).toEqual([{ EUR: -1615, RSD: -120_000 }, false]);
    still!();
    await look;
    expect(debts(alex).Boris).toEqual({ RSD: -120_000 });
    // What the user does themselves doesn't wait, and takes along what was held back.
    await boris.payBack("u1001", "u1003", 20_000, "RSD");
    const next = alex.poll();
    await settle();
    expect(debts(alex).Boris).toEqual({ RSD: -120_000 });
    await alex.renamePerson(alex.state.people.find(({ telegram }) => !telegram)!.id, "Somebody else");
    expect(debts(alex).Boris).toEqual({ RSD: -100_000 });
    await next;
  });

  it("is made in full right after a light one that was under way when a full one was asked for", async () => {
    const { store, syncs } = await watched();
    await Promise.all([store.sync(true), store.sync()]);
    expect(syncs()).toEqual(["light", "full"]);
    // Two of the same kind at the same time are one request.
    await Promise.all([store.sync(), store.sync()]);
    expect(syncs()).toEqual(["light", "full", "full"]);
  });
});

describe("someone new", () => {
  /** A phone in Belgrade whose owner reads Russian; `asked` counts what it is asked about countries. */
  const phone = (timeZone = "Europe/Belgrade") => {
    const asked: string[] = [];
    const zones: Record<string, string[]> = { RS: ["Europe/Belgrade"], RU: ["Europe/Moscow"], JP: ["Asia/Tokyo"] };
    return { device: { timeZone, languages: ["ru-RU"], zonesOf: (region: string) => { asked.push(region); return zones[region] ?? []; } }, asked };
  };
  /** A server nobody has used yet. */
  const nobody = async () => { const fresh = await World.create(); fresh.latency = 0; return fresh; };

  it("has their amounts in the money of the country they are in, until what they add says otherwise", async () => {
    const fresh = await nobody();
    const { device, asked } = phone();
    const store = fresh.store("alex", { device });
    await store.start();
    // In Serbia, whatever the language of the phone.
    expect(store.state.settings.currency).toBe("RSD");
    expect(asked.length).toBeGreaterThan(100);

    // Their own expenses weigh more than the place, and their splits more than those.
    const expense = { income: false, amount: 900, date: Math.floor(Date.now() / 1000), category: "food", title: "Lunch", note: "" };
    await store.saveExpense({ ...expense, id: "lunch001", currency: "EUR" });
    expect(store.state.settings.currency).toBe("EUR");
    const friend = await store.addPerson("Mila");
    await store.saveSplit("usdsplit00000001", 0, {
      kind: "expense", mode: "equal", title: "Taxi", emoji: "🚕", category: "transport", note: "", currency: "USD", total: 2000, date: expense.date,
      members: [{ id: store.state.me.id, paid: 2000, owed: 1000 }, { id: friend, paid: 0, owed: 1000 }],
    });
    expect(store.state.settings.currency).toBe("USD");
    // And what they choose themselves stays.
    await store.saveSettings({ currency: "GBP" });
    expect(store.state.settings.currency).toBe("GBP");
  });

  it("works the place out once, and again only when the phone is somewhere else", async () => {
    const fresh = await nobody();
    const first = phone();
    await fresh.store("alex", { device: first.device }).start();
    const second = phone();
    const again = fresh.store("alex", { device: second.device });
    await again.start();
    expect([again.state.settings.currency, second.asked]).toEqual(["RSD", []]);
    // On a trip the phone says another place: nothing is theirs yet, so the amounts follow.
    const abroad = phone("Asia/Tokyo");
    const there = fresh.store("alex", { device: abroad.device });
    await there.start();
    expect(there.state.settings.currency).toBe("JPY");
    expect(abroad.asked.length).toBeGreaterThan(0);
    // A phone that tells nothing leaves the app's own default.
    const silent = fresh.store("boris", { device: { timeZone: null, languages: [], zonesOf: () => [] } });
    await silent.start();
    expect(silent.state.settings.currency).toBe("USD");
  });

  it("is shown the example until it is played or put away, once for a device", async () => {
    const fresh = await nobody();
    const store = fresh.store("alex");
    await store.start();
    expect(store.state.welcomed).toBe(false);
    let drawn = 0;
    store.subscribe(() => { drawn += 1; });
    await store.welcome();
    await store.welcome();
    expect([store.state.welcomed, drawn]).toEqual([true, 1]);
    // The next start knows at once, before anything comes from the server.
    const again = fresh.store("alex");
    const starting = again.start();
    await settle();
    expect(again.state.welcomed).toBe(true);
    await starting;
    // Someone else on the same server has not seen it; and an account deleted for good starts over.
    const boris = fresh.store("boris");
    await boris.start();
    expect(boris.state.welcomed).toBe(false);
    await again.deleteAccount();
    const back = fresh.store("alex");
    await back.start();
    expect(back.state.welcomed).toBe(false);
  });
});

describe("personal expenses", () => {
  it("survive a restart, and the server gets only texts and moments", async () => {
    const calls: [string, unknown][] = [];
    const api = world.api(CAST.alex);
    const spied = (async (method, input) => { calls.push([method, input]); return api(method, input); }) as Api;
    const { cloud, local } = world.storage("alex");
    const services = { api: spied, user: CAST.alex, cloud, local, fetch: async () => { throw new Error(); }, scan: async () => { throw new Error(); } };
    const store = new Store(services);
    await store.start();
    const soon = Math.floor(Date.now() / 1000) + 86_400;
    await store.saveExpense({ id: "dentist1", income: false, amount: 4500, currency: "EUR", date: soon, category: "healthcare", title: "Dentist", note: "secret" });
    await settle();
    const sent = calls.filter(([method]) => method === "reminders_save").at(-1)![1] as { reminders: { text: string; at: number[] }[] };
    expect(sent.reminders.map(({ text }) => text).sort()).toEqual(["Dentist", "Music", "Rent"]);
    expect(JSON.stringify(calls)).not.toMatch(/4500|secret|45000/);

    const again = new Store(services);
    await again.start();
    expect(again.state.expenses.find(({ id }) => id === "dentist1")).toMatchObject({ amount: 4500, note: "secret" });
  });
});

describe("the user's Telegram cloud", () => {
  it("is cleared of what was changed since when the app is opened, once there is enough of it", async () => {
    const { cloud, local } = world.storage("alex");
    const services = { api: world.api(CAST.alex), user: CAST.alex, cloud, local, fetch: async () => { throw new Error(); }, scan: async () => { throw new Error(); } };
    const store = new Store(services);
    await store.start();
    const expense = { id: "lamp1", income: false, amount: 1400, currency: "EUR", date: Math.floor(Date.now() / 1000), category: "electronics", title: "Lamp" };
    for (let i = 0; i < 24; i++) await store.saveExpense({ ...expense, note: `${i} `.repeat(250) });
    const pieces = async () => (await cloud.keys()).filter((key) => key.startsWith("t_")).length;
    const before = await pieces();
    expect(before).toBeGreaterThan(4);
    const had = store.state.expenses;

    const again = new Store(services);
    await again.start();
    await settle();
    expect(await pieces()).toBeLessThan(before);
    expect(again.state.expenses).toEqual(had);
    expect(again.state.cloudUsed).toBeCloseTo((await cloud.keys()).length / 1024);
    // Another device finds it all as well, and there is nothing left to clear.
    const now = await pieces();
    const third = new Store({ ...services, local: { get: async () => null, set: async () => {} } });
    await third.start();
    await settle();
    expect(third.state.expenses).toEqual(had);
    expect(await pieces()).toBe(now);
  });
});

describe("a receipt", () => {
  const lines = [
    { name: "Milk 1L", amount: 258, kind: "item" as const, quantity: 2 },
    { name: "Bread", amount: 640, kind: "item" as const },
    { name: "Bag", amount: 51, kind: "fee" as const },
  ];

  it("stays with an expense of one's own: on another device, in the copy, and never on the server", async () => {
    const calls: [string, unknown][] = [];
    const api = world.api(CAST.alex);
    const spied = (async (method, input) => { calls.push([method, input]); return api(method, input); }) as Api;
    const { cloud, local } = world.storage("alex");
    const services = { api: spied, user: CAST.alex, cloud, local, fetch: async () => { throw new Error(); }, scan: async () => { throw new Error(); } };
    const store = new Store(services);
    await store.start();
    const shop = { id: "shop0001", income: false, amount: 949, currency: "EUR", date: Math.floor(Date.now() / 60_000) * 60 - 60, category: "groceries", title: "Maxi", note: "", lines, bought: "2026-12-24T19:42" };
    await store.saveExpense(shop);
    await settle();
    expect(store.state.expenses.find(({ id }) => id === "shop0001")).toEqual(shop);
    expect(JSON.stringify(calls)).not.toMatch(/Milk|Bread|2026-12-24/);

    const again = new Store(services);
    await again.start();
    expect(again.state.expenses.find(({ id }) => id === "shop0001")).toEqual(shop);

    // The copy that goes to the chat has what was bought, and gives it back.
    await again.sendCopy();
    const copy = readBackup(JSON.parse(messages.find(({ file }) => file)!.file!.text));
    expect(copy.expenses.find(({ id }) => id === "shop0001")).toEqual(shop);
    const dan = await open("dan");
    await dan.restore(copy);
    expect((await open("dan")).state.expenses.find(({ id }) => id === "shop0001")).toEqual(shop);

    // Deleted and brought back, as the list does on a swipe and "Undo".
    await again.deleteExpense("shop0001");
    expect(again.state.expenses.some(({ id }) => id === "shop0001")).toBe(false);
    await again.saveExpense(shop);
    const third = new Store(services);
    await third.start();
    expect(third.state.expenses.find(({ id }) => id === "shop0001")).toEqual(shop);
  });

  it("stays with a split that isn't shared by items, for everyone in it", async () => {
    const [alex, boris] = [await open("alex"), await open("boris")];
    const friend = alex.state.people.find((person) => person.name === "Boris")!.id;
    const draft: Draft = {
      title: "Maxi", emoji: "🛒", category: "groceries", note: "", currency: "EUR", date: null, mode: "equal", total: "",
      people: [alex.state.me.id, friend], owed: {}, paid: alex.state.me.id,
      lines: lines.map((line, i) => ({ ...line, id: `l${i}`, assignees: i === 0 ? [friend] : [] })), bought: "2026-12-24T19:42",
    };
    const saved = toSplit(draft, Math.floor(Date.now() / 1000));
    await alex.saveSplit("receiptequal0001", 0, saved.data, saved.lines);
    await boris.sync();
    for (const store of [alex, boris]) {
      const details = await store.details("receiptequal0001");
      expect(details).toMatchObject({ mode: "equal", total: 949, bought: "2026-12-24T19:42" });
      expect(details.lines).toEqual(lines.map((line, i) => ({ ...line, id: `l${i}`, assignees: [] })));
      expect(details.members.map(({ owed }) => owed).sort()).toEqual([474, 475]);
    }
    // Boris renames it: the receipt is still there afterwards.
    const details = await boris.details("receiptequal0001");
    const edited = toSplit({ ...fromSplit(details, details.lines), title: "Groceries" }, 0);
    await boris.saveSplit("receiptequal0001", details.version, edited.data, edited.lines);
    await alex.sync();
    const after = await alex.details("receiptequal0001");
    expect(after).toMatchObject({ title: "Groceries", total: 949, bought: "2026-12-24T19:42" });
    expect(after.lines).toHaveLength(3);
    // Nothing about the receipt changed: the history says only what did.
    expect(after.history[0]!.changes).toEqual([["title", "Maxi", "Groceries"]]);
  });
});

describe("a receipt handed out by what the ones before it were", () => {
  const now = () => Math.floor(Date.now() / 1000);
  /** The people of the dinner in the story, as this store knows them: the user, and the three friends. */
  const table = (store: Store) => [store.state.me.id, ...["Mila", "Boris", "Dan", "Alex"].flatMap((name) => store.state.people.filter((person) => person.name === name).map(({ id }) => id))];
  const whose = (lines: readonly { name: string; assignees: readonly string[]; by?: string }[]) => lines.map(({ name, assignees, by }) => [name, [...assignees].sort(), by]);
  /** The sample receipt as a split of those people, with its lines as they were handed out. */
  const dinner = (people: string[], lines: Draft["lines"], title: string): Draft => ({
    title, emoji: "🍕", category: "food", note: "", currency: RECEIPT.currency, date: null, mode: "items", total: "", people, owed: {}, paid: people[0]!, lines,
  });

  it("knows the dinner of the story: among the same people the sample receipt is handed out whole, among others not at all", async () => {
    const alex = await open("alex");
    const past = await alex.pastReceipts();
    expect(past).toHaveLength(1);
    const [me, mila, boris, dan] = table(alex) as [string, string, string, string];
    expect([...past[0]!.people].sort()).toEqual([me, mila, boris, dan].sort());
    // The fee is not there: only what somebody had is learned from.
    expect(past[0]!.lines.map(({ name }) => name)).toEqual(RECEIPT.lines.slice(0, 8).map(({ name }) => name));

    const offer = autoSplit(past, receiptLines(), [me, mila, boris, dan], now());
    expect(offer).toMatchObject({ known: 8, open: 8 });
    expect(whose(offer!.lines)).toEqual([
      ["Margherita", [me], "auto"], ["Diavola", [boris], "auto"], ["Quattro formaggi", [mila], "auto"], ["Caesar salad", [me], "auto"],
      ["Aperol spritz", [mila, boris].sort(), "auto"], ["Lemonade", [dan], "auto"], ["Tiramisu", [me, dan].sort(), "auto"], ["Sparkling water", [me, mila, boris, dan].sort(), "auto"],
      ["Service 10%", [], undefined],
    ]);
    // One evening says too little about what the three of them would have without the fourth, or with someone new.
    expect(autoSplit(past, receiptLines(), [me, mila, boris], now())).toBeNull();
    expect(autoSplit(past, receiptLines(), [me, mila, boris, dan, "pnew"], now())).toBeNull();
  });

  it("is saved with whose doing each line was, and the next receipt is handed out as it was put right: for everyone at the table", async () => {
    const [alex, boris] = [await open("alex"), await open("boris")];
    const people = table(alex);
    const [me, mila] = people as [string, string];
    const offer = autoSplit(await alex.pastReceipts(), receiptLines(), people, now())!;
    // The salad was Mila's this time: a hand says so, and the line remembers that the app had it wrong.
    const lines = corrected(offer.lines, offer.lines.map((line) => (line.name === "Caesar salad" ? { ...line, assignees: [mila] } : line)));
    expect(whose(lines).filter(([, , by]) => by !== "auto")).toEqual([["Caesar salad", [mila], "fixed"], ["Service 10%", [], undefined]]);
    const saved = toSplit(dinner(people, lines, "Trattoria again"), now());
    await alex.saveSplit("seconddinner0001", 0, saved.data, saved.lines);
    expect(whose((await alex.details("seconddinner0001")).lines).filter(([, , by]) => by === "fixed")).toEqual([["Caesar salad", [mila], "fixed"]]);

    // The correction outweighs the evening before it: the salad is Mila's from now on, the rest stays as it was.
    const past = await alex.pastReceipts();
    expect(past.map(({ lines }) => lines.find(({ name }) => name === "Caesar salad"))).toEqual([
      { name: "Caesar salad", assignees: [mila], by: "fixed" }, { name: "Caesar salad", assignees: [me] },
    ]);
    const next = autoSplit(past, receiptLines(), people, now())!;
    expect(next).toMatchObject({ known: 8, open: 8 });
    expect(whose(next.lines).find(([name]) => name === "Caesar salad")).toEqual(["Caesar salad", [mila], "auto"]);
    expect(whose(next.lines).filter(([name]) => name !== "Caesar salad")).toEqual(whose(offer.lines).filter(([name]) => name !== "Caesar salad"));

    // Boris learns the same from it, with the people named as his own app knows them: he is "me" there, and Alex a friend.
    await boris.sync();
    const his = table(boris);
    const forBoris = autoSplit(await boris.pastReceipts(), receiptLines(), his, now())!;
    expect(forBoris).toMatchObject({ known: 8, open: 8 });
    const called = (store: Store, id: string) => (id === store.state.me.id ? store.state.me.name : store.state.people.find((person) => person.id === id)!.name);
    const named = (store: Store, split: { lines: readonly { name: string; assignees: readonly string[] }[] }) => split.lines.map(({ name, assignees }) => [name, assignees.map((id) => called(store, id)).sort()]);
    expect(named(boris, forBoris)).toEqual(named(alex, next));
  });

  it("is nothing to wait for: without a connection there is no past, and the receipt is ticked by hand", async () => {
    const { store, network } = withSwitch();
    await store.start();
    network.on = false;
    expect(await store.pastReceipts()).toEqual([]);
    network.on = true;
    expect(await store.pastReceipts()).toHaveLength(1);
  });
});

describe("the account", () => {
  /** Alex's store, and what it asked the server for. */
  const watched = () => {
    const calls: string[] = [];
    const api = world.api(CAST.alex);
    const spied = (async (method, input) => { calls.push(method); return api(method, input); }) as Api;
    const { cloud, local } = world.storage("alex");
    const store = new Store({ api: spied, user: CAST.alex, cloud, local, fetch: async () => { throw new Error(); }, scan: async () => { throw new Error(); } });
    return { store, calls, cloud, local };
  };

  it("goes by a name of the user's choice, which friends see as well", async () => {
    const [alex, boris] = [await open("alex"), await open("boris")];
    expect(alex.state.me).toMatchObject({ name: "Alex", named: false });
    const alexFor = (store: Store) => store.state.people.find(({ id }) => id === "u1001")?.name;
    expect(alexFor(boris)).toBe("Alex");

    await alex.rename("Sasha");
    expect(alex.state.me).toMatchObject({ name: "Sasha", named: true });
    await boris.sync();
    expect(alexFor(boris)).toBe("Sasha");
    await alex.payBack("u1001", "u1003", 1615, "EUR");
    await settle();
    expect(messages).toMatchObject([{ to: "boris", html: "💸 <b>Sasha</b> paid you back €16.15." }]);
    // It is kept: the next start has it, whatever Telegram says.
    expect((await open("alex")).state.me).toMatchObject({ name: "Sasha", named: true });

    await alex.rename("");
    expect(alex.state.me).toMatchObject({ name: "Alex", named: false });
    await boris.sync();
    expect(alexFor(boris)).toBe("Alex");
    await expect(alex.rename("x".repeat(36))).rejects.toMatchObject({ code: "bad_request" });
    expect(alex.state.me.name).toBe("Alex");
  });

  it("is deleted on the server, in the Telegram cloud and on the device, and friends keep their numbers", async () => {
    const boris = await open("boris");
    const owed = debts(boris).Alex;
    const { store: alex, calls, cloud, local } = watched();
    await alex.start();
    await settle();
    expect((await cloud.keys()).length).toBeGreaterThan(2);
    expect(await local.get("u1001.splits")).toContain("Trattoria Gatto");

    await alex.deleteAccount();
    expect(alex.state).toMatchObject({ gone: true, splits: [], people: [], expenses: [], repeats: [] });
    expect([...alex.state.debts]).toEqual([]);
    expect(await cloud.keys()).toEqual([]);
    expect(await local.get("u1001.splits")).toBe("");
    // From here on nothing is asked of the server: any request would start a new account.
    calls.length = 0;
    await alex.sync();
    await alex.refresh();
    await settle();
    expect(calls).toEqual([]);

    // Boris still sees what was between them, under Alex's name, which is nobody's Telegram now.
    await boris.sync();
    expect(debts(boris).Alex).toEqual(owed);
    expect(boris.state.people.find(({ name }) => name === "Alex")).toMatchObject({ telegram: false });
    // Coming back is a first visit.
    const again = await open("alex");
    expect(again.state).toMatchObject({ gone: false, splits: [], expenses: [], repeats: [] });
  });

  it("can be finished later when the Telegram cloud didn't answer", async () => {
    const { store: alex, cloud } = watched();
    await alex.start();
    const remove = cloud.remove;
    cloud.remove = async () => { throw new Error("NETWORK"); };
    const failure = await alex.deleteAccount().catch((error: unknown) => error);
    // Not an answer of the server: that part is done.
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(ApiFailure);
    expect(alex.state.gone).toBe(false);
    expect((await cloud.keys()).length).toBeGreaterThan(0);

    cloud.remove = remove;
    await alex.deleteAccount();
    expect(alex.state.gone).toBe(true);
    expect(await cloud.keys()).toEqual([]);
  });

  it("stays as it is when the server can't be reached", async () => {
    const { store, network } = withSwitch();
    await store.start();
    // The first start notes in the cloud when the wait for a copy began.
    await settle();
    const { cloud } = world.storage("alex");
    const keys = (await cloud.keys()).length;
    network.on = false;
    await expect(store.deleteAccount()).rejects.toMatchObject({ code: "offline" });
    expect(store.state.gone).toBe(false);
    expect((await cloud.keys()).length).toBe(keys);
    expect(store.state.expenses.length).toBeGreaterThan(0);
  });
});

describe("categories of one's own", () => {
  it("live in the cloud, and what was spent in a removed one counts as General", async () => {
    const alex = await open("alex");
    const now = Math.floor(Date.now() / 1000);
    const fishing = { id: ownCategoryId("Fishing trips"), emoji: "🎣", title: "Fishing trips" };
    await alex.saveCategory(fishing);
    expect(alex.state.categories.at(-1)).toEqual(fishing);
    await alex.saveExpense({ id: "trip0001", income: false, amount: 4200, currency: "EUR", date: now - 60, category: fishing.id, title: "", note: "" });
    const entry = (store = alex) => feed(store.state.expenses, store.state.splits, store.state.me.id, store.state.categories, now).find(({ id }) => id === "trip0001")!;
    const named = (store = alex) => table([entry(store)], store.state.categories, ({ title }) => title)[0]!.category;
    expect([entry().emoji, named()]).toEqual(["🎣", "Fishing trips"]);
    // Another device of his has the category as well.
    const phone = await open("alex");
    expect([entry(phone).emoji, named(phone)]).toEqual(["🎣", "Fishing trips"]);

    await alex.saveCategory({ ...fishing, title: "Fishing" });
    expect(named()).toBe("Fishing");
    await alex.deleteCategory(fishing.id);
    expect(alex.state.categories.some(({ id }) => id === fishing.id)).toBe(false);
    // The expense is where it was, with its amount, and remembers what it belonged to.
    expect(entry()).toMatchObject({ amount: 4200, category: fishing.id, emoji: "🙂" });
    expect(named()).toBe("General");
    await alex.saveCategory({ ...fishing, emoji: "🐟" });
    expect([entry().emoji, named()]).toEqual(["🐟", "Fishing trips"]);

    // A built-in one can go too, except the one everything else falls into.
    await alex.deleteCategory("pet");
    await alex.deleteCategory(GENERAL);
    const ids = (await open("alex")).state.categories.map(({ id }) => id);
    expect([ids.includes("pet"), ids.includes(GENERAL), ids.includes(fishing.id)]).toEqual([false, true, true]);
  });
});

describe("the bot's messages", () => {
  it("stay off once the user turned them off, and reminders go with them", async () => {
    const calls: [string, unknown][] = [];
    const api = world.api(CAST.alex);
    const spied = (async (method, input) => { calls.push([method, input]); return api(method, input); }) as Api;
    const { cloud, local } = world.storage("alex");
    const services = { api: spied, user: CAST.alex, cloud, local, fetch: async () => { throw new Error(); }, scan: async () => { throw new Error(); } };
    const reminded = () => (calls.filter(([method]) => method === "reminders_save").at(-1)![1] as { reminders: unknown[] }).reminders;
    const store = new Store(services);
    await store.start();
    await settle();
    expect(store.state.me).toMatchObject({ canWrite: true, muted: false });
    expect(reminded().length).toBeGreaterThan(0);

    await store.setMuted(true);
    expect(reminded()).toEqual([]);
    // Telegram goes on saying the bot may write; the user's "no" is kept all the same.
    const again = new Store(services);
    await again.start();
    await settle();
    expect(again.state.me).toMatchObject({ canWrite: true, muted: true });
    const boris = await open("boris");
    await boris.payBack("u1003", "u1001", 100, "EUR");
    await settle();
    expect(messages).toEqual([]);

    await again.setMuted(false);
    expect(reminded().length).toBeGreaterThan(0);
    await boris.payBack("u1003", "u1001", 100, "EUR");
    await settle();
    expect(messages).toMatchObject([{ to: "alex" }]);
  });
});

describe("one's own data as a file", () => {
  const files = () => messages.filter(({ file }) => file).map(({ to, html, file }) => ({ to, html, ...file! }));

  it("goes to the chat in full, and comes back from the file into an empty account", async () => {
    const alex = await open("alex");
    await alex.saveSettings({ currency: "RSD" });
    await alex.sendCopy();
    const [sent, ...rest] = files();
    expect(rest).toEqual([]);
    expect(sent).toMatchObject({ to: "alex", type: "application/json", html: "📦 Your Non Bank data, as you asked." });
    expect(sent!.name).toMatch(/^non-bank-\d{4}-\d\d-\d\d\.json$/);

    const written = JSON.parse(sent!.text);
    expect(written).toMatchObject({ app: BACKUP_APP, version: 1, me: { id: "u1001", name: "Alex" }, settings: { currency: "RSD" } });
    expect(written.expenses).toHaveLength(alex.state.expenses.length);
    expect(written.repeats).toHaveLength(alex.state.repeats.length);
    // Splits are in it to read, with names next to the ids.
    expect(written.splits).toHaveLength(alex.state.splits.length);
    const dinner = written.splits.find(({ title }: { title: string }) => title === "Trattoria Gatto");
    expect(dinner.members.map(({ name }: { name: string }) => name).sort()).toEqual(alex.state.splits.find(({ title }) => title === "Trattoria Gatto")!.members
      .map(({ id }) => (id === "u1001" ? "Alex" : alex.state.people.find((person) => person.id === id)!.name)).sort());

    // Dan has nothing of his own yet.
    const dan = await open("dan");
    expect(dan.state.expenses).toEqual([]);
    await dan.restore(readBackup(written));
    expect(dan.state.expenses).toEqual(alex.state.expenses);
    expect(dan.state.repeats).toEqual(alex.state.repeats);
    expect(dan.state.settings.currency).toBe("RSD");
    // It is in his cloud, not only on the screen: another device of his has it too.
    const again = await open("dan");
    expect(again.state.expenses).toEqual(alex.state.expenses);
    // His splits are what they were: a copy doesn't bring any.
    expect(dan.state.splits).toEqual(again.state.splits);
    expect(dan.state.splits.length).toBeLessThan(alex.state.splits.length);
  });

  it("is a table of what was spent, one line for an expense or a share of a split", async () => {
    const alex = await open("alex");
    await settle();
    const { backupAt } = alex.state.settings;
    await alex.sendTable([
      { date: 1_797_000_000, type: "expense", title: "Coffee, two", category: "Food", emoji: "🍽️", amount: 450, currency: "EUR", note: "" },
      { date: 1_797_000_060, type: "split", title: "=1+1", category: "Fun", emoji: "🍿", amount: 1200, currency: "RSD", note: "" },
    ], ".");
    const [sent] = files();
    expect(sent).toMatchObject({ to: "alex", type: "text/csv" });
    expect(sent!.name).toMatch(/^non-bank-\d{4}-\d\d-\d\d\.csv$/);
    const lines = sent!.text.replace("\uFEFF", "").trimEnd().split("\r\n");
    expect(lines[0]).toBe("date,type,title,category,emoji,amount,currency,note");
    expect(lines[1]).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d,expense,"Coffee, two",Food,🍽️,4\.5,EUR,$/);
    expect(lines[2]).toMatch(/,split,'=1\+1,Fun,🍿,12,RSD,$/);
    // A table is not a copy to bring things back from: the monthly one comes when it was due.
    expect(alex.state.settings.backupAt).toBe(backupAt);
  });

  it("can't be asked for twice in a row", async () => {
    const alex = await open("alex");
    await alex.sendCopy();
    await expect(alex.sendCopy()).rejects.toMatchObject({ code: "too_often" });
    expect(files()).toHaveLength(1);
  });
});

describe("the monthly copy", () => {
  const DAY = 86_400_000;
  const START = Date.UTC(2026, 11, 22, 12);
  const copies = () => messages.filter(({ file }) => file).map(({ to, html, file }) => ({ to, caption: html, name: file!.name }));
  const later = async (days: number, who: "alex" | "boris" | "dan" = "alex") => {
    vi.setSystemTime(Date.now() + days * DAY);
    const store = await open(who);
    await settle();
    return store;
  };
  beforeEach(() => void vi.useFakeTimers({ now: START, toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  it("comes thirty days after there is something to copy, and every thirty days from then on", async () => {
    await later(0);
    expect(copies()).toEqual([]);
    await later(29);
    expect(copies()).toEqual([]);
    const alex = await later(1);
    expect(copies()).toEqual([{ to: "alex", name: "non-bank-copy-2027-01-21.json", caption: expect.stringContaining("every month") }]);
    expect(alex.state.settings.backupAt).toBe(Math.floor(Date.now() / 1000));

    // Opening the app again, the same day or two weeks later, brings nothing new.
    await later(0);
    await later(14);
    expect(copies()).toHaveLength(1);
    await later(16);
    expect(copies().map(({ name }) => name)).toEqual(["non-bank-copy-2027-01-21.json", "non-bank-copy-2027-02-20.json"]);
  });

  it("counts from a copy the user asked for themselves", async () => {
    const alex = await later(0);
    await later(20);
    await alex.sendCopy();
    expect(copies()).toHaveLength(1);
    await later(29);
    expect(copies()).toHaveLength(1);
    await later(1);
    expect(copies()).toHaveLength(2);
  });

  it("isn't sent to someone with nothing of their own, or who turned it off", async () => {
    // Dan has splits, and no expenses of his own.
    await later(0, "dan");
    await later(60, "dan");
    expect(copies()).toEqual([]);

    const alex = await later(0);
    await alex.saveSettings({ copies: false });
    await later(45);
    expect(copies()).toEqual([]);
    // Turned on again: the wait is over long ago.
    await (await open("alex")).saveSettings({ copies: true });
    await later(0);
    expect(copies()).toHaveLength(1);
  });

  it("waits for a connection, and for Telegram to let the bot write", async () => {
    await later(0);
    vi.setSystemTime(Date.now() + 31 * DAY);
    const { store, network } = withSwitch();
    network.on = false;
    await store.start();
    await settle();
    expect(copies()).toEqual([]);
    expect(store.state.settings.backupAt).toBe(Math.floor(START / 1000));
    // Back in the foreground with a connection.
    network.on = true;
    await store.refresh();
    await settle();
    expect(copies()).toHaveLength(1);

    // Messages turned off are another switch: a copy still comes.
    await store.setMuted(true);
    await later(30);
    expect(copies()).toHaveLength(2);
  });
});

describe("moving from the iPhone app", () => {
  const day = (n: number) => new Date(Date.UTC(2026, 10, 1 + n, 12)).toISOString().replace(".000", "");
  /** The same history as each phone kept it: from its owner's side. */
  const backup = (me: "a" | "b") => {
    const other = me === "a" ? { id: "brave-fox-1AAA", name: "Boris" } : { id: "amber-lynx-7K2D", name: "Alex" };
    const splits = Array.from({ length: 95 }, (_, i) => {
      const mine = (i % 3 === 0) === (me === "a");
      const total = 10 + i;
      return {
        amount: mine ? total : 0, category: "Food", currency: i % 5 === 0 ? "RSD" : "EUR", date: day(i % 40), emoji: "🍕", id: i, syncID: `SPLIT-${i}`, title: `Dinner ${i}`, type: "Expenses",
        splitInfo: { splitMode: "50/50", totalAmount: total, myShare: total / 2, paidByMe: mine ? total : 0, friends: [{ friendID: other.id, paidAmount: mine ? 0 : total, share: total / 2 }] },
      };
    });
    const own = { amount: 12.5, category: "Transport", currency: "EUR", date: day(3), emoji: "🚗", id: 900, syncID: `OWN-${me}`, title: "Bus", type: "Expenses" };
    return importIos({ schemaVersion: 1, transactions: [...splits, own], friends: [other], receiptItems: [] }, { kindOf: classifyKind });
  };
  const never = async () => { throw new Error("nothing to ask"); };

  it("keeps the balances, doubles nothing, and connects two people who both import", async () => {
    const empty = await World.create();
    empty.latency = 0;
    const [alex, boris] = [empty.store("alex"), empty.store("boris")];
    await Promise.all([alex.start(), boris.start()]);
    const steps: number[] = [];
    await alex.importIos(backup("a"), never, (part) => steps.push(part));
    expect(steps).toHaveLength(3);
    expect(steps.at(-1)).toBe(1);
    expect(alex.state.splits).toHaveLength(95);
    expect(alex.state.expenses.map(({ title }) => title)).toEqual(["Bus"]);
    const mine = debts(alex);

    await alex.importIos(backup("a"), never, () => {});
    expect(alex.state.splits).toHaveLength(95);
    expect([alex.state.expenses.length, debts(alex)]).toEqual([1, mine]);

    await boris.importIos(backup("b"), never, () => {});
    await alex.sync();
    expect(boris.state.splits).toHaveLength(95);
    expect(debts(alex)).toEqual(mine);
    const opposite = Object.fromEntries(Object.entries<number>(mine.Boris!).map(([currency, amount]) => [currency, -amount]));
    expect(debts(boris)).toEqual({ Alex: opposite });
    expect(alex.state.people.map(({ id, telegram }) => [id, telegram])).toEqual([["u1003", true]]);
  });
});

describe("a thank-you in Telegram Stars", () => {
  const thanks = () => messages.filter(({ html }) => html.includes("Stars")).map(({ to, html }) => [to, html]);

  it("goes through Telegram's payment form to the bot, which says its thanks", async () => {
    const alex = await open("alex");
    expect(await alex.tip(150)).toBe("paid");
    expect(thanks()).toEqual([["alex", "⭐ Thank you! 150 Stars received: it helps keep Non Bank free for everyone."]]);
  });

  it("is nothing when the form is closed without a yes, and nothing where there is no Telegram to show a form", async () => {
    const links: string[] = [];
    const closing = world.store("alex", { pay: async (link) => { links.push(link); return "cancelled"; } });
    await closing.start();
    expect(await closing.tip(50)).toBe("cancelled");
    // The form was the bot's own, for the Stars that were asked for.
    expect(links.map((link) => [link.startsWith("https://t.me/"), world.invoice(link)])).toEqual([[true, 50]]);
    const outside = new Store({ api: world.api(CAST.alex), user: CAST.alex, ...world.storage("alex"), fetch: savedCc, scan: async () => { throw new Error("no scanner"); } });
    await outside.start();
    expect(await outside.tip(50)).toBe("failed");
    expect(thanks()).toEqual([]);
  });

  it("is refused by the server when it is no number of Stars to send", async () => {
    const alex = await open("alex");
    await expect(alex.tip(0)).rejects.toMatchObject({ code: "bad_request" });
    await expect(alex.tip(2501)).rejects.toMatchObject({ code: "bad_request" });
    await expect(alex.tip(1.5)).rejects.toMatchObject({ code: "bad_request" });
    expect(thanks()).toEqual([]);
  });
});
