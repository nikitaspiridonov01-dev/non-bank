// Groups of friends in the app: what stands in one, and the store that
// makes and changes them, against the real server code.

import { balances } from "@nonbank/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Api, ApiFailure } from "../src/data/api.ts";
import { type Group, type Split, type SplitData, Store } from "../src/data/store.ts";
import { fill } from "../src/demo/story.ts";
import { type BotMessage, CAST, type Who, World } from "../src/demo/world.ts";
import { fromSplit, toSplit } from "../src/lib/draft.ts";
import { atOnce, byUse, crowdOf, holds, ruling, standings } from "../src/lib/groups.ts";
import { fitting, moving } from "../src/people/taking.ts";

const [ALEX, MILA, BORIS] = ["u1001", "u1002", "u1003"];
const CREW = "WeekendCrew1";

let world: World;
let messages: BotMessage[];

beforeEach(async () => {
  world = await World.create(async (w) => void await fill(w));
  world.latency = 0;
  messages = [];
  world.messages.on((message) => void messages.push(message));
});
afterEach(() => world.close());

/** Alex's app, opened anew each time. The connection can be cut, and the server can refuse what is asked. */
function app() {
  const network = { on: true, refuses: {} as Record<string, string>, asked: [] as string[], sent: [] as [string, unknown][], at: undefined as ((method: string) => void) | undefined };
  const api = world.api(CAST.alex);
  const over = (async (method, input) => {
    network.asked.push(method);
    network.sent.push([method, input]);
    network.at?.(method);
    if (!network.on) throw new ApiFailure("offline");
    if (network.refuses[method]) throw new ApiFailure(network.refuses[method] as never, "groups");
    return api(method, input);
  }) as Api;
  const { cloud, local } = world.storage("alex");
  const store = new Store({ api: over, user: CAST.alex, cloud, local, fetch: async () => { throw new Error("offline"); }, scan: async () => { throw new Error(); } });
  return { store, network };
}
const opened = async () => {
  const one = app();
  await one.store.start();
  return one;
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

const name = ({ state }: Store, id: string) => (id === state.me.id ? "me" : state.people.find((person) => person.id === id)?.name ?? id);
/** What stands in a group, by name. */
const stands = (store: Store, group: string) => Object.fromEntries([...standings(store.state).get(group) ?? []].map(([id, sums]) => [name(store, id), sums]));
const listed = (store: Store) => store.state.groups.map((group) => [group.name, group.people.map((id) => name(store, id)).sort()]);
const inside = (store: Store, group: string) => store.state.splits.filter((split) => split.group === group).map((split) => split.title || split.kind);
/** Everything between the user and everyone, wherever it comes from. */
const all = (store: Store) => Object.fromEntries([...store.state.debts].filter(([, sums]) => Object.keys(sums).length > 0));

const dinner = (people: string[], more: Partial<SplitData> = {}): SplitData => ({
  kind: "expense", mode: "equal", title: "Pancakes", emoji: "🥞", category: "food", note: "", currency: "EUR", total: people.length * 1000, date: Math.floor(Date.now() / 1000),
  members: people.map((id, i) => ({ id, paid: i === 0 ? people.length * 1000 : 0, owed: 1000 })), ...more,
});

describe("what stands in a group", () => {
  it("is of the splits in it, and what is owed in all stays what it was", async () => {
    const { store } = await opened();
    expect(listed(store)).toEqual([["Weekend crew", ["Boris", "Mila"]]]);
    expect(inside(store, CREW)).toEqual(["payback", "Concert tickets", "Weekend house"]);
    // A third of a house for 360 that Boris paid, less 32 for the tickets and the 50 of Alex's: 38. And Mila has yet to pay for hers.
    expect(stands(store, CREW)).toEqual({ Mila: { EUR: 3200 }, Boris: { EUR: -3800 } });
    expect(all(store)).toEqual({ [MILA]: { EUR: 7577 }, [BORIS]: { EUR: -1615, RSD: -120_000 }, ...Object.fromEntries(store.state.people.filter((person) => !person.telegram).map(({ id, name }) => [id, { EUR: name === "Dan" ? 3331 : -1500 }])) });
    expect(store.state.debts).toEqual(balances(store.state.splits, ALEX));
  });

  it("is said as one sum where there is room for one", async () => {
    const { store: { state } } = await opened();
    const of = (sums: Record<string, Record<string, number>>, rates = state.rates) => atOnce(new Map(Object.entries(sums)), { settings: { ...state.settings, currency: "EUR" }, rates });
    const rates = { base: "USD", at: 0, rates: { USD: 1, EUR: 0.5, CHF: 0.8 } } as unknown as NonNullable<typeof state.rates>;
    expect(of({ a: { EUR: 3200 }, b: { EUR: -3800 } })).toEqual({ currency: "EUR", net: -600, owed: 3200 });
    // All of it in francs: it is said in francs, whatever the user's own currency is, and with no rate at hand.
    expect(of({ a: { CHF: 500 }, b: { CHF: 700 } }, null)).toEqual({ currency: "CHF", net: 1200, owed: 1200 });
    expect(of({ a: { CHF: 800 }, b: { EUR: -100 } }, rates)).toEqual({ currency: "EUR", net: 400, owed: 500 });
    // As much one way as the other: nothing in all, and yet something to settle.
    expect(of({ a: { EUR: 1000 }, b: { EUR: -1000 } })).toEqual({ currency: "EUR", net: 0, owed: 1000 });
  });

  it("stands first where it is used most", () => {
    const day = 86400;
    const now = 1000 * day;
    const group = (id: string, made: number): Group => ({ id, name: id, at: now - made * day, rule: "marked", simple: true, people: [], joined: [] });
    const split = (of: string | null, ago: number) => ({ group: of, date: now - ago * day }) as Split;
    // The flat is used every week. The trip was busier, but long ago. Two new ones have nothing in them, and one has a split that is still ahead.
    const groups = [group("trip", 400), group("empty", 3), group("flat", 300), group("fresh", 1), group("once", 50), group("ahead", 2)];
    const splits = [
      ...[200, 201, 202, 203, 204].map((ago) => split("trip", ago)),
      ...[2, 9, 16].map((ago) => split("flat", ago)),
      split("once", 1), split("ahead", -5), split(null, 1), split("~trip", 1),
    ];
    expect(byUse(groups, splits, now).map(({ id }) => id)).toEqual(["flat", "once", "trip", "fresh", "ahead", "empty"]);
    // What was used equally often of late: the one with more in it of all time, and then the one something happened in last.
    expect(byUse([group("a", 9), group("b", 9)], [split("a", 100), split("a", 5), split("b", 2)], now).map(({ id }) => id)).toEqual(["a", "b"]);
    expect(byUse([group("a", 9), group("b", 9)], [split("a", 5), split("b", 2)], now).map(({ id }) => id)).toEqual(["b", "a"]);
  });

  it("holds what is shared with someone of it", () => {
    expect(holds({ people: ["a", "b"] }, ["me", "b", "x"])).toBe(true);
    expect(holds({ people: ["a", "b"] }, ["me", "x"])).toBe(false);
    // Nobody else is in it yet: it has nobody to lose.
    expect(holds({ people: [] }, ["me", "x"])).toBe(true);
  });

  it("can take in what only its people shared, and what is in no other group", () => {
    const split = (id: string, people: string[], group?: string | null) => ({ id, group, members: people.map((one) => ({ id: one })) }) as unknown as Split;
    const splits = [
      split("free", ["me", "a"]), split("null", ["me", "a", "b"], null), split("left", ["me", "b"], "~other"),
      split("elsewhere", ["me", "a"], "other"), split("here", ["me", "a"], "this"), split("outsider", ["me", "a", "c"]), split("alone", ["me"]),
    ];
    expect(fitting(splits, { people: ["a", "b"] }, "me").map(({ id }) => id)).toEqual(["free", "null", "left"]);
  });
});

describe("a split of a group", () => {
  it("stays in it when it is changed, and leaves it when that is said", async () => {
    const { store } = await opened();
    const house = store.state.splits.find(({ title }) => title === "Weekend house")!;
    const details = await store.details(house.id);
    const draft = fromSplit(details, details.lines);
    expect(draft.group).toBe(CREW);
    await store.saveSplit(house.id, house.version, toSplit({ ...draft, title: "House by the lake" }, house.date).data);
    expect(inside(store, CREW)).toContain("House by the lake");
    await store.sync();
    expect(inside(store, CREW)).toContain("House by the lake");
    // Where nothing is said of a group, it is still in it; null takes it out.
    const { group: _, ...silent } = toSplit(draft, house.date).data;
    await store.saveSplit(house.id, house.version + 1, silent);
    expect(inside(store, CREW)).toContain("Weekend house");
    await store.saveSplit(house.id, house.version + 2, { ...silent, group: null });
    await store.sync();
    expect(inside(store, CREW)).not.toContain("Weekend house");
    expect(all(store)[BORIS]).toEqual({ EUR: -1615, RSD: -120_000 });
  });

  it("says nothing of a group where there was none", async () => {
    const { store } = await opened();
    const free = store.state.splits.find(({ title }) => title === "Coffee")!;
    const details = await store.details(free.id);
    const draft = fromSplit(details, details.lines);
    expect("group" in toSplit(draft, free.date).data).toBe(false);
    expect(toSplit({ ...draft, group: null }, free.date).data.group).toBeNull();
    expect(toSplit({ ...draft, group: CREW }, free.date).data.group).toBe(CREW);
  });
});

describe("settling in a group", () => {
  it("closes what is owed there, and leaves the rest", async () => {
    const { store } = await opened();
    await store.payBack(ALEX, BORIS, 3800, "EUR", CREW);
    expect(stands(store, CREW)).toEqual({ Mila: { EUR: 3200 } });
    // In all, Boris owes now: outside the group it was he who had less to pay.
    expect(all(store)[BORIS]).toEqual({ EUR: 2185, RSD: -120_000 });
    await settle();
    expect(messages.map(({ to }) => to)).toEqual(["boris"]);
    const { store: again } = await opened();
    expect(stands(again, CREW)).toEqual({ Mila: { EUR: 3200 } });
  });

  it("closes all of it at once, in every currency", async () => {
    const { store } = await opened();
    const taxi = store.state.splits.find(({ title }) => title === "Taxi to the airport")!;
    await store.bringIntoGroup(CREW, [taxi.id]);
    expect(stands(store, CREW).Boris).toEqual({ EUR: -3800, RSD: -120_000 });
    await store.settleAll(BORIS, [["EUR", -3800], ["RSD", -120_000]], { from: ALEX, currency: "EUR", amount: 4825 }, CREW);
    expect(stands(store, CREW)).toEqual({ Mila: { EUR: 3200 } });
    await store.sync();
    expect(stands(store, CREW)).toEqual({ Mila: { EUR: 3200 } });
    expect(all(store)[BORIS]).toEqual({ EUR: 2185 });
  });

  it("is still of the group when the payment is put right", async () => {
    const { store } = await opened();
    const id = await store.payBack(ALEX, BORIS, 3800, "EUR", CREW);
    await store.changePayback(store.state.splits.find((split) => split.id === id)!, ALEX, BORIS, 3000, "EUR", Math.floor(Date.now() / 1000));
    expect(stands(store, CREW).Boris).toEqual({ EUR: -800 });
    await store.sync();
    expect(stands(store, CREW).Boris).toEqual({ EUR: -800 });
  });
});

describe("a group without a connection", () => {
  it("is there at once, with what is shared in it, and goes to the server before that", async () => {
    const { store, network } = await opened();
    network.on = false;
    const id = await store.createGroup("Flat", [MILA]);
    expect(listed(store)).toEqual([["Flat", ["Mila"]], ["Weekend crew", ["Boris", "Mila"]]]);
    await store.saveSplit(world.newId(), 0, dinner([ALEX, MILA], { group: id }));
    await store.changeGroup(id, { name: "The flat", add: [BORIS] });
    expect(stands(store, id)).toEqual({ Mila: { EUR: 1000 } });

    // Closed and opened again, still without one.
    const next = app();
    next.network.on = false;
    await next.store.start();
    expect(listed(next.store)).toEqual([["The flat", ["Boris", "Mila"]], ["Weekend crew", ["Boris", "Mila"]]]);
    expect(stands(next.store, id)).toEqual({ Mila: { EUR: 1000 } });

    next.network.on = true;
    next.network.asked = [];
    await next.store.poll();
    expect(next.network.asked.filter((method) => method !== "sync")).toEqual(["group_create", "split_save"]);
    expect(next.store.state.unsent.size).toBe(0);
    // Another device has all of it from the server.
    const { groups, splits } = await world.api(CAST.alex)("sync");
    expect(groups!.find((group) => group.id === id)).toMatchObject({ name: "The flat", people: expect.arrayContaining([MILA, BORIS]) });
    expect(splits.filter((split) => split.group === id)).toHaveLength(1);
  });

  it("is gone without a trace when it is deleted before it was sent, and what was in it isn't", async () => {
    const { store, network } = await opened();
    network.on = false;
    const id = await store.createGroup("Flat", [MILA]);
    await store.saveSplit(world.newId(), 0, dinner([ALEX, MILA], { group: id }));
    await store.leaveGroup(id);
    expect(listed(store)).toEqual([["Weekend crew", ["Boris", "Mila"]]]);
    network.on = true;
    network.asked = [];
    await store.poll();
    expect(network.asked.filter((method) => method !== "sync")).toEqual(["split_save"]);
    const { groups, splits } = await world.api(CAST.alex)("sync");
    expect(groups).toHaveLength(1);
    expect(splits.find(({ title }) => title === "Pancakes")!.group ?? null).toBeNull();
  });

  it("isn't waited for when the server refuses it", async () => {
    const { store, network } = await opened();
    network.on = false;
    const id = await store.createGroup("One too many", [MILA]);
    await store.saveSplit(world.newId(), 0, dinner([ALEX, MILA], { group: id }));
    Object.assign(network, { on: true, refuses: { group_create: "too_often" } });
    await store.poll();
    expect([listed(store).length, store.state.unsent.size]).toEqual([1, 0]);
    const pancakes = store.state.splits.find(({ title }) => title === "Pancakes")!;
    expect([pancakes.group, pancakes.marked]).toEqual([undefined, undefined]);
    // With a connection the one who makes it hears why.
    await expect(store.createGroup("One too many", [MILA])).rejects.toMatchObject({ code: "too_often", detail: "groups" });
    expect(listed(store).length).toBe(1);
  });
});

describe("changing a group", () => {
  it("shows at once, and is as it was when it didn't work", async () => {
    const { store, network } = await opened();
    const dan = store.state.people.find((person) => person.name === "Dan")!.id;
    await store.changeGroup(CREW, { name: "Lake", add: [dan], remove: [BORIS] });
    expect(listed(store)).toEqual([["Lake", ["Dan", "Mila"]]]);
    await store.sync();
    expect(listed(store)).toEqual([["Lake", ["Dan", "Mila"]]]);
    // Whoever is no longer in it still owes what they owed there.
    expect(stands(store, CREW).Boris).toEqual({ EUR: -3800 });

    network.refuses = { group_change: "internal" };
    const change = store.changeGroup(CREW, { name: "Sea", remove: [dan] });
    await Promise.resolve();
    expect(listed(store)).toEqual([["Sea", ["Mila"]]]);
    await expect(change).rejects.toMatchObject({ code: "internal" });
    expect(listed(store)).toEqual([["Lake", ["Dan", "Mila"]]]);
  });

  it("can be left: its splits stay, and what was owed in it is owed still", async () => {
    const { store, network } = await opened();
    const before = all(store);
    network.refuses = { group_leave: "internal" };
    await expect(store.leaveGroup(CREW)).rejects.toMatchObject({ code: "internal" });
    expect([listed(store).length, stands(store, CREW).Boris]).toEqual([1, { EUR: -3800 }]);

    network.refuses = {};
    await store.leaveGroup(CREW);
    for (const look of [async () => {}, () => store.sync(), async () => void await opened()]) {
      await look();
      expect([listed(store), stands(store, CREW), all(store)]).toEqual([[], {}, before]);
    }
    // They can go into another one.
    const id = await store.createGroup("Again", [MILA, BORIS]);
    const splits = fitting(store.state.splits, { people: [MILA, BORIS] }, ALEX);
    expect(splits.map((split) => split.title || split.kind)).toEqual(expect.arrayContaining(["Concert tickets", "Weekend house", "payback", "Coffee"]));
    await store.bringIntoGroup(id, splits.map((split) => split.id));
    await store.sync();
    expect(inside(store, id)).toHaveLength(splits.length);
    expect(all(store)).toEqual(before);
  });

  it("takes in splits of before, and lets go of them when it didn't work", async () => {
    const { store, network } = await opened();
    const free = fitting(store.state.splits, store.state.groups[0]!, ALEX).map(({ id }) => id);
    expect(free).toHaveLength(2);
    network.refuses = { group_bring: "internal" };
    await expect(store.bringIntoGroup(CREW, free)).rejects.toMatchObject({ code: "internal" });
    expect(fitting(store.state.splits, store.state.groups[0]!, ALEX)).toHaveLength(2);
    network.refuses = {};
    await store.bringIntoGroup(CREW, free);
    expect(fitting(store.state.splits, store.state.groups[0]!, ALEX)).toHaveLength(0);
    expect(inside((await opened()).store, CREW)).toHaveLength(5);
  });
});

describe("the link to a group", () => {
  /** Someone else's app. */
  const theirs = async (who: Who, api?: Api) => {
    const { cloud, local } = world.storage(who);
    const store = api ? new Store({ api, user: CAST[who], cloud, local, fetch: async () => { throw new Error("offline"); }, scan: async () => { throw new Error(); } }) : world.store(who);
    await store.start();
    return store;
  };
  const tokenOf = (url: string) => /startapp=j_(\w+)$/.exec(url)![1]!;

  it("lets in whoever has it: the group is there, with what they shared in it", async () => {
    const { store } = await opened();
    const { url, token, message } = await store.inviteToGroup(CREW);
    expect([tokenOf(url), await world.ready(message!)]).toEqual([token, { text: "“Weekend crew” in Non Bank: what we share, and who owes whom.", button: "Join the group", url, picture: expect.stringMatching(/^data:image\/png;base64,/) }]);
    const boris = await theirs("boris");
    const debts = all(boris);
    expect(listed(boris)).toEqual([]);
    expect(await boris.joinGroup(token)).toEqual({ group: { id: CREW, name: "Weekend crew" }, from: { id: ALEX, name: "Alex" }, which: [], fresh: true });
    expect(listed(boris)).toEqual([["Weekend crew", ["Alex", "Mila"]]]);
    expect([stands(boris, CREW), all(boris)]).toEqual([{ Alex: { EUR: 3800 }, Mila: { EUR: 12_000 } }, debts]);
    // Opened once more, it is only the way to the group.
    expect(await boris.joinGroup(token)).toMatchObject({ which: [], fresh: false });
    await store.sync();
    expect(store.state.groups.map(({ joined }) => joined)).toEqual([[BORIS]]);
  });

  it("asks whoever may be one of the names, and does nothing before they have said", async () => {
    const { store } = await opened();
    const { token } = await store.inviteToGroup(CREW);
    const dan = await theirs("dan");
    const { which } = await dan.joinGroup(token);
    expect(which.map(({ name, likely }) => [name, likely])).toEqual([["Dan", true]]);
    expect([listed(dan), dan.state.splits, dan.state.people]).toEqual([[], [], []]);
    expect(await dan.joinGroup(token, which[0]!.id)).toMatchObject({ which: [], fresh: true });
    // Everybody of the group is a friend from now on, and what was shared under that name is theirs.
    expect(listed(dan)).toEqual([["Weekend crew", ["Alex", "Boris", "Mila"]]]);
    expect(dan.state.splits.map(({ title }) => title)).toContain("Trattoria Gatto");
    await store.sync();
    expect(store.state.people.filter(({ name }) => name === "Dan")).toMatchObject([{ telegram: true }]);
  });

  it("lets in as they are whoever is none of the names", async () => {
    const { store } = await opened();
    const { token } = await store.inviteToGroup(CREW);
    const dan = await theirs("dan");
    expect(await dan.joinGroup(token, null)).toMatchObject({ which: [], fresh: true });
    expect([listed(dan), dan.state.splits]).toEqual([[["Weekend crew", ["Alex", "Boris", "Mila"]]], []]);
    await store.sync();
    expect(store.state.people.filter(({ name }) => name === "Dan").map(({ telegram }) => telegram).sort()).toEqual([false, true]);
  });

  it("is only given once the server has the group", async () => {
    const { store, network } = await opened();
    network.on = false;
    const id = await store.createGroup("Flat", [MILA]);
    await expect(store.inviteToGroup(id)).rejects.toMatchObject({ code: "offline" });
    Object.assign(network, { on: true, asked: [] });
    await store.inviteToGroup(id);
    expect(network.asked.filter((method) => method !== "sync")).toEqual(["group_create", "group_invite"]);
  });

  it("isn't fooled by a look for news that was asked before", async () => {
    const { store } = await opened();
    const { token } = await store.inviteToGroup(CREW);
    const api = world.api(CAST.boris);
    let held: Promise<void> | null = null;
    // What the server says is what it knew when it was asked, however long the answer is on its way.
    const boris = await theirs("boris", (async (method, input) => {
      const answer = await api(method, input);
      if (method === "sync") await held;
      return answer;
    }) as Api);
    let arrive = () => {};
    held = new Promise((resolve) => { arrive = resolve; });
    const look = boris.sync();
    await settle();
    const joining = boris.joinGroup(token);
    await settle();
    held = null;
    arrive();
    await look;
    expect(await joining).toMatchObject({ fresh: true });
    expect(listed(boris)).toEqual([["Weekend crew", ["Alex", "Mila"]]]);
  });

  it("can be opened again when the connection went before the group was here", async () => {
    const { store } = await opened();
    const { token } = await store.inviteToGroup(CREW);
    const api = world.api(CAST.boris);
    let on = true;
    const boris = await theirs("boris", (async (method, input) => {
      if (!on && method === "sync") throw new ApiFailure("offline");
      return api(method, input);
    }) as Api);
    on = false;
    await expect(boris.joinGroup(token)).rejects.toMatchObject({ code: "offline" });
    on = true;
    expect(await boris.joinGroup(token)).toMatchObject({ which: [], fresh: false });
    expect(listed(boris)).toEqual([["Weekend crew", ["Alex", "Mila"]]]);
    await expect(boris.joinGroup("nobodyHasEverSentThis")).rejects.toMatchObject({ code: "invite_expired" });
  });

  it("is offered by the bot in any chat, with the app itself after the groups", async () => {
    await (await opened()).store.createGroup("Flat", [MILA]);
    const offers = async (who: Who, typed: string) => (await world.offers(who, typed)).map(({ title, about, small }) => [title, about, small.slice(0, 22)]);
    const png = "data:image/png;base64,";
    expect(await offers("alex", "")).toEqual([["Flat", "2 people", png], ["Weekend crew", "3 people", png], ["Invite to Non Bank", "To the app itself, not to a group", png]]);
    expect(await offers("alex", "week")).toEqual([["Weekend crew", "3 people", png]]);
    const [offer, ...more] = await world.offers("dan", "");
    expect([offer, more]).toMatchObject([{ title: "Invite to Non Bank", about: "You have no groups yet. This invites to the app itself." }, []]);
    expect(await world.ready(offer!.id)).toMatchObject({ button: "Join Non Bank", url: "https://t.me/nonbank_bot?startapp=home" });
  });
});

describe("the groups of before, kept in the user's own log", () => {
  /** As the app wrote them until now. */
  const kept = async (...groups: [id: string, name: string, people: string[]][]) => {
    const { store } = await opened();
    await store.note(groups.map(([id, name, people]) => [`g:${id}`, { name, people }]));
  };

  it("are handed over to the server once, and are the same everywhere then", async () => {
    await kept(["oldFlat00001", "Flat", [MILA, "p-gone"]], ["oldTrip00001", "Trip", [MILA, BORIS]]);
    const { store, network } = await opened();
    expect(listed(store)).toEqual([["Flat", ["Mila"]], ["Trip", ["Boris", "Mila"]], ["Weekend crew", ["Boris", "Mila"]]]);
    expect(network.asked.filter((method) => method === "group_create")).toHaveLength(2);
    const { groups } = await world.api(CAST.alex)("sync");
    expect(groups!.map(({ id }) => id).sort()).toEqual([CREW, "oldFlat00001", "oldTrip00001"].sort());
    // Opened again there is nothing more to hand over, and one that was deleted since doesn't come back.
    await store.leaveGroup("oldTrip00001");
    const next = await opened();
    expect(next.network.asked).not.toContain("group_create");
    expect(listed(next.store).map(([name]) => name)).toEqual(["Flat", "Weekend crew"]);
  });

  it("are shown while the server can't be reached, and one of them can be deleted then", async () => {
    await kept(["oldFlat00001", "Flat", [MILA]], ["oldTrip00001", "Trip", [BORIS]]);
    const { store, network } = app();
    network.on = false;
    await store.start();
    expect(listed(store).map(([name]) => name)).toEqual(["Flat", "Trip", "Weekend crew"]);
    await store.leaveGroup("oldFlat00001");
    expect(listed(store).map(([name]) => name)).toEqual(["Trip", "Weekend crew"]);
    network.on = true;
    await store.refresh();
    await settle();
    expect((await world.api(CAST.alex)("sync")).groups!.map(({ name }) => name).sort()).toEqual(["Trip", "Weekend crew"]);
  });

  it("go to the server before anything is done to them", async () => {
    const { store, network } = await opened();
    // An old copy was brought back while the app is open, and the server didn't answer just then.
    network.refuses = { group_create: "internal" };
    await store.note([["g:oldFlat00001", { name: "Flat", people: [MILA] }]]);
    await store.refresh();
    await settle();
    expect((await world.api(CAST.alex)("sync")).groups).toHaveLength(1);
    network.refuses = {};
    await store.changeGroup("oldFlat00001", { add: [BORIS] });
    expect((await world.api(CAST.alex)("sync")).groups!.find(({ id }) => id === "oldFlat00001")).toMatchObject({ people: expect.arrayContaining([MILA, BORIS]) });
  });

  it("get an id of their own where theirs is somebody else's", async () => {
    await world.api(CAST.boris)("group_create", { id: "sameId000001", name: "Of Boris", people: [] });
    await kept(["sameId000001", "Flat", [MILA]], ["short", "Trip", [BORIS]]);
    const { store } = await opened();
    expect(listed(store).map(([name]) => name)).toEqual(["Flat", "Trip", "Weekend crew"]);
    const { groups } = await world.api(CAST.alex)("sync");
    expect(groups!.map(({ name }) => name).sort()).toEqual(["Flat", "Trip", "Weekend crew"]);
    expect(groups!.every(({ id }) => id !== "sameId000001" && id !== "short")).toBe(true);
  });
});

describe("the rule of a group", () => {
  const crew = ({ state }: Store) => state.groups.find((group) => group.id === CREW)!;
  const one = ({ state }: Store, id: string) => state.splits.find((split) => split.id === id);
  const titled = ({ state }: Store, title: string) => state.splits.find((split) => split.title === title)!;
  /** Where a split is, as the lists have it: the group it stands in, and what a hand has said of that. */
  const place = (store: Store, id: string) => { const split = one(store, id); return [split?.title, split?.group ?? null, split?.marked ?? null]; };
  const friend = ({ state }: Store, name: string) => state.people.find((person) => person.name === name)!.id;
  /** What the server keeps of the group of a split: only what a hand has said. */
  const kept = async (who: Who, id: string) => (await world.api(CAST[who])("sync")).splits.find((split) => split.id === id)?.group ?? null;
  const marked = ["payback", "Concert tickets", "Weekend house"];
  // All three had a coffee once, and the taxi was only Boris and Alex. The present and the dinner had others in them.
  const both = ["Taxi to the airport", ...marked, "Coffee"];
  const others = async (who: Who) => {
    const store = world.store(who);
    await store.start();
    return store;
  };

  it("is to take only what a hand puts in, until the user picks another: the page of the group counts what would come and what would go", async () => {
    const { store } = await opened();
    const count = (rule: Group["rule"]) => moving(store.state.splits, store.state.groups, crew(store), rule, ALEX);
    expect(store.state.groups.map(({ rule }) => rule)).toEqual(["marked"]);
    expect([count("marked"), count("exact"), count("inside")]).toEqual([{ coming: 0, going: 0 }, { coming: 1, going: 0 }, { coming: 2, going: 0 }]);
    await store.changeGroup(CREW, { rule: "inside" });
    expect([count("marked"), count("exact"), count("inside")]).toEqual([{ coming: 0, going: 2 }, { coming: 0, going: 1 }, { coming: 0, going: 0 }]);
    // A group that is only being made has nothing in it yet: all that its rule takes comes.
    const made = { id: "NotThereYet1", people: [BORIS], at: 1 };
    expect(moving(store.state.splits, store.state.groups, made, "exact", ALEX)).toEqual({ coming: 1, going: 0 });
    // Whoever made a split is one of its people, whether they owe anything in it or not.
    expect(crowdOf({ createdBy: ALEX, members: [{ id: MILA, paid: 10, owed: 0 }, { id: BORIS, paid: 0, owed: 10 }] }).sort()).toEqual([ALEX, MILA, BORIS].sort());
    expect(crowdOf({ createdBy: MILA, members: [{ id: MILA, paid: 10, owed: 0 }, { id: BORIS, paid: 0, owed: 10 }] }).sort()).toEqual([MILA, BORIS].sort());
  });

  it("names the group of a split while it is made, by who is in it", async () => {
    const { store } = await opened();
    const dan = friend(store, "Dan");
    const loose: Group[] = store.state.groups.map((group) => ({ ...group, rule: "inside" }));
    const whole: Group[] = store.state.groups.map((group) => ({ ...group, rule: "exact" }));
    const of = (groups: readonly Group[], ...people: string[]) => ruling(groups, people, ALEX)?.name;
    expect(of(store.state.groups, ALEX, MILA, BORIS)).toBeUndefined();
    expect([of(loose, ALEX, BORIS), of(loose, ALEX, MILA, BORIS), of(loose, MILA, BORIS)]).toEqual(["Weekend crew", "Weekend crew", "Weekend crew"]);
    // Alone it is nobody's split, and with somebody from outside it is not of the group.
    expect([of(loose, ALEX), of(loose, ALEX, BORIS, dan), of(loose, ALEX, dan)]).toEqual([undefined, undefined, undefined]);
    expect([of(whole, ALEX, BORIS), of(whole, ALEX, MILA, BORIS), of(whole, ALEX, MILA, BORIS, dan)]).toEqual([undefined, "Weekend crew", undefined]);
    // Of two that take it, the one that names just these people is the closer; the wider one has the rest.
    const two: Group = { id: "TwoOfThem001", name: "Two", at: 5, rule: "inside", simple: true, people: [BORIS], joined: [] };
    expect([of([...loose, two], ALEX, BORIS), of([two, ...loose], ALEX, BORIS), of([...loose, two], ALEX, MILA), of([...loose, two], ALEX, MILA, BORIS)]).toEqual(["Two", "Two", "Weekend crew", "Weekend crew"]);
  });

  it("has what its people shared before the moment it is switched on, and lets it go the moment it is switched off", async () => {
    const { store, network } = await opened();
    let shown: string[] = [];
    network.at = (method) => { if (method === "group_change") shown = inside(store, CREW); };
    await store.changeGroup(CREW, { rule: "inside" });
    // Before the server had heard of it, the page of the group had them already.
    expect(shown).toEqual(both);
    expect(network.sent.filter(([method]) => method === "group_change")).toEqual([["group_change", { id: CREW, rule: "inside", add: [], remove: [] }]]);
    expect([crew(store).rule, inside(store, CREW)]).toEqual(["inside", both]);
    // The taxi is owed in the group now. A coffee each had paid for themselves changes nothing.
    expect(stands(store, CREW)).toEqual({ Mila: { EUR: 3200 }, Boris: { EUR: -3800, RSD: -120_000 } });
    // Nothing of it is written into the splits: the server keeps the rule, and only what a hand has said of a split.
    const taxi = titled(store, "Taxi to the airport");
    expect([taxi.group, taxi.marked, await kept("alex", taxi.id)]).toEqual([CREW, undefined, null]);
    expect([titled(store, "Weekend house").marked, await kept("alex", titled(store, "Weekend house").id)]).toEqual([CREW, CREW]);
    // Another device of the user's has the same, from the rule alone.
    const again = await opened();
    expect([crew(again.store).rule, inside(again.store, CREW)]).toEqual(["inside", both]);

    // Only its whole company: the taxi of two leaves. Off: so does the coffee, and what a hand has put in stays.
    await store.changeGroup(CREW, { rule: "exact" });
    expect(inside(store, CREW)).toEqual([...marked, "Coffee"]);
    await store.changeGroup(CREW, { rule: "marked" });
    expect([crew(store).rule, inside(store, CREW)]).toEqual(["marked", marked]);
    await store.saveSplit(world.newId(), 0, dinner([ALEX, BORIS], { title: "Later" }));
    await store.sync();
    expect(inside(store, CREW)).toEqual(marked);
    expect((await opened()).store.state.splits.filter((split) => split.group === CREW)).toHaveLength(marked.length);
  });

  it("is the group's, one for everyone in it: a friend's group changes with it, the bot tells them, and the two have the same between them there", async () => {
    const { store } = await opened();
    const boris = await others("boris");
    const { token } = await store.inviteToGroup(CREW);
    await boris.joinGroup(token);
    await settle();
    messages.length = 0;
    const theirs = () => boris.state.groups.find((group) => group.id === CREW)!;
    const taxi = (mine: Store) => titled(mine, "Taxi to the airport").group;
    /** What stands between the two in the group, as each of them has it. */
    const there = () => [standings(store.state).get(CREW)?.get(BORIS) ?? {}, standings(boris.state).get(CREW)?.get(ALEX) ?? {}];
    const between = (mine: Store, other: string) => mine.state.debts.get(other);
    const [whole, his] = [between(store, BORIS), between(boris, ALEX)];
    expect([theirs().rule, taxi(store), taxi(boris)]).toEqual(["marked", undefined, undefined]);
    expect(there()).toEqual([{ EUR: -3800 }, { EUR: 3800 }]);

    await store.changeGroup(CREW, { rule: "inside" });
    await boris.sync();
    // Boris has set nothing, and has the rule: the taxi of the two is in the group for both, and owed in it from both sides.
    expect([theirs().rule, taxi(store), taxi(boris)]).toEqual(["inside", CREW, CREW]);
    expect(there()).toEqual([{ EUR: -3800, RSD: -120_000 }, { EUR: 3800, RSD: 120_000 }]);
    expect(boris.state.splits.filter((split) => split.group === CREW).map((split) => split.title || split.kind).sort()).toEqual(inside(store, CREW).sort());
    // What is owed in all is what it was.
    expect([between(store, BORIS), between(boris, ALEX)]).toEqual([whole, his]);
    // The bot tells Boris who it was and what the group takes now. Alex, who set it, is told nothing, and neither is Mila, who has not come into the group.
    await settle();
    expect(messages.map(({ to, html, buttons }) => [to, html, buttons.map(({ text }) => text)])).toEqual([
      ["boris", "⚙️ <b>Alex</b> changed auto-add in “Weekend crew”: a split is now added to the group when only its members are in the split, even if not all of them.", ["Open"]],
    ]);

    // And the other way: Boris switches it off, and the group lets the taxi go for Alex too.
    messages.length = 0;
    await boris.changeGroup(CREW, { rule: "marked" });
    await store.sync();
    expect([crew(store).rule, theirs().rule, taxi(store), taxi(boris)]).toEqual(["marked", "marked", undefined, undefined]);
    expect([inside(store, CREW), there()]).toEqual([marked, [{ EUR: -3800 }, { EUR: 3800 }]]);
    await settle();
    expect(messages.map(({ to, html }) => [to, html])).toEqual([["alex", "⚙️ <b>Boris</b> turned off auto-add in “Weekend crew”: a split is in the group only when someone sets it."]]);
  });

  it("is as it was when the server won't have it", async () => {
    const { store, network } = await opened();
    network.refuses = { group_change: "too_often" };
    await expect(store.changeGroup(CREW, { rule: "inside" })).rejects.toMatchObject({ code: "too_often" });
    expect([crew(store).rule, inside(store, CREW)]).toEqual(["marked", marked]);
    network.on = false;
    await expect(store.changeGroup(CREW, { rule: "exact" })).rejects.toMatchObject({ code: "offline" });
    expect([crew(store).rule, inside(store, CREW)]).toEqual(["marked", marked]);
  });

  it("takes a new split of its people by itself, whoever made it, also before the server has it", async () => {
    const { store, network } = await opened();
    await store.changeGroup(CREW, { rule: "inside" });
    const [mine, his, wide, later] = [world.newId(), world.newId(), world.newId(), world.newId()];
    // Nothing is said of a group, and nothing is kept of one: it is in the group by the rule.
    await store.saveSplit(mine, 0, dinner([ALEX, MILA], { title: "By itself" }));
    expect(place(store, mine)).toEqual(["By itself", CREW, null]);
    expect(await kept("alex", mine)).toBeNull();
    // One that Boris made is of the group as well, for Alex who has the rule. With Dan in it, it is of none.
    const boris = await others("boris");
    await boris.saveSplit(his, 0, dinner([BORIS, ALEX], { title: "From Boris" }));
    await store.saveSplit(wide, 0, dinner([ALEX, BORIS, friend(store, "Dan")], { title: "With Dan" }));
    await store.sync();
    expect([place(store, his), place(store, wide)]).toEqual([["From Boris", CREW, null], ["With Dan", null, null]]);
    expect(inside(store, CREW).sort()).toEqual(["From Boris", "By itself", ...both].sort());
    // Made without a connection, it waits on this device, and is in the group there already.
    network.on = false;
    await store.saveSplit(later, 0, dinner([ALEX, MILA], { title: "On a train" }));
    expect(place(store, later)).toEqual(["On a train", CREW, null]);
    expect((await store.details(later)).group).toBe(CREW);
  });

  it("remembers nothing of a split that a hand took out of groups: it holds at every moment", async () => {
    const { store } = await opened();
    await store.changeGroup(CREW, { rule: "inside" });
    const out = world.newId();
    await store.saveSplit(out, 0, dinner([ALEX, BORIS], { title: "No group said", group: null }));
    expect(place(store, out)).toEqual(["No group said", CREW, null]);
    await store.sync();
    expect(place(store, out)).toEqual(["No group said", CREW, null]);
    // And one that a hand had put into it is in it by the rule once the hand's word is taken back.
    const house = titled(store, "Weekend house");
    const data = (await store.details(house.id));
    expect([data.group, data.marked]).toEqual([CREW, CREW]);
    await store.saveSplit(house.id, house.version, { ...dinner([ALEX, MILA, BORIS], { title: "Weekend house" }), currency: house.currency, total: house.total, members: house.members, date: house.date, group: null });
    await store.sync();
    expect(place(store, house.id)).toEqual(["Weekend house", CREW, null]);
    await store.changeGroup(CREW, { rule: "marked" });
    expect(place(store, house.id)).toEqual(["Weekend house", null, null]);
  });

  it("gives way to a hand that says which of two groups a split counts in, whatever the rules come to be", async () => {
    const { store, network } = await opened();
    await store.changeGroup(CREW, { rule: "inside" });
    // A group of just the two is nearer to what the two share than the crew of three: the taxi goes there.
    const two = await store.createGroup("Two", [BORIS], "exact");
    const taxi = titled(store, "Taxi to the airport").id;
    expect(place(store, taxi)).toEqual(["Taxi to the airport", two, null]);
    expect(inside(store, CREW)).toEqual([...marked, "Coffee"]);
    // Said of the crew by hand: it stays there, and the server keeps it.
    await store.placeSplit(taxi, CREW);
    expect(place(store, taxi)).toEqual(["Taxi to the airport", CREW, CREW]);
    expect(network.sent.filter(([method]) => method === "split_group")).toEqual([["split_group", { id: taxi, group: CREW }]]);
    expect(await kept("alex", taxi)).toBe(CREW);
    await store.changeGroup(CREW, { rule: "marked" });
    await store.changeGroup(two, { rule: "inside" });
    expect(place(store, taxi)).toEqual(["Taxi to the airport", CREW, CREW]);
    expect((await opened()).store.state.splits.find((split) => split.id === taxi)?.group).toBe(CREW);
    // Said again where it is, nothing is asked. Said of the group the rules give it, the hand's word is taken back.
    await store.placeSplit(taxi, CREW);
    await store.placeSplit(taxi, two);
    expect(network.sent.filter(([method]) => method === "split_group").map(([, input]) => input)).toEqual([{ id: taxi, group: CREW }, { id: taxi, group: null }]);
    expect([place(store, taxi), await kept("alex", taxi)]).toEqual([["Taxi to the airport", two, null], null]);
    // Where the server won't have it, it is where it was.
    network.refuses = { split_group: "too_often" };
    await expect(store.placeSplit(taxi, CREW)).rejects.toMatchObject({ code: "too_often" });
    expect(place(store, taxi)).toEqual(["Taxi to the airport", two, null]);
    // One that waits to be sent is placed on this device, and goes to the server as placed.
    network.refuses = {};
    network.on = false;
    const later = world.newId();
    await store.saveSplit(later, 0, dinner([ALEX, BORIS], { title: "On a train" }));
    expect(place(store, later)).toEqual(["On a train", two, null]);
    await store.changeGroup(CREW, { rule: "inside" }).catch(() => {});
    network.on = true;
    await store.changeGroup(CREW, { rule: "inside" });
    network.on = false;
    await store.placeSplit(later, CREW);
    expect(place(store, later)).toEqual(["On a train", CREW, CREW]);
    network.on = true;
    await store.refresh();
    await settle();
    await store.sync();
    expect([place(store, later), await kept("alex", later)]).toEqual([["On a train", CREW, CREW], CREW]);
  });
});
