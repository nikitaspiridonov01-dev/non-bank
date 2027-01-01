// The debts of a group in fewer transfers, in the app: what it says to the
// server, what it shows with the plan that comes back, and what becomes of
// that as people pay. Against the real server code, as the other tests of
// the store.

import { balances } from "@nonbank/core";
import { type AccessAbout, ABOUT } from "@nonbank/core/access";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Api, ApiFailure } from "../src/data/api.ts";
import { copyOf } from "../src/access/copy.ts";
import { type SplitData, Store } from "../src/data/store.ts";
import { fill } from "../src/demo/story.ts";
import { type BotMessage, CAST, type Who, World } from "../src/demo/world.ts";
import { standings } from "../src/lib/groups.ts";
import { movesOf } from "../src/lib/simple.ts";

const [ALEX, MILA, BORIS] = ["u1001", "u1002", "u1003"];
const CREW = "WeekendCrew1";

let world: World;
let messages: BotMessage[];

beforeEach(async () => {
  world = await World.create(async (w) => void await fill(w));
  world.latency = 0;
  world.together = true;
  messages = [];
  world.messages.on((message) => void messages.push(message));
});
afterEach(() => world.close());

/** Somebody's app. Alex's can lose its connection, and says what it asked. */
function app(who: Who = "alex") {
  const network = { on: true, asked: [] as string[] };
  const api = world.api(CAST[who]);
  const over = (async (method, input) => {
    network.asked.push(method);
    if (!network.on) throw new ApiFailure("offline");
    return api(method, input);
  }) as Api;
  const { cloud, local } = world.storage(who);
  const store = new Store({ api: over, user: CAST[who], cloud, local, fetch: async () => { throw new Error("offline"); }, scan: async () => { throw new Error(); } });
  return { store, network };
}
const opened = async (who: Who = "alex") => {
  const one = app(who);
  await one.store.start();
  return one;
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const name = ({ state }: Store, id: string) => (id === state.me.id ? "me" : state.people.find((person) => person.id === id)?.name ?? id);
const friend = ({ state }: Store, called: string) => state.people.find((person) => person.name === called)!.id;
const group = ({ state }: Store, id: string) => state.groups.find((one) => one.id === id)!;
/** What stands in a group, by name. */
const stands = (store: Store, id: string) => Object.fromEntries([...standings(store.state).get(id) ?? []].map(([person, sums]) => [name(store, person), sums]));
/** Who pays whom there by the plan, by name: all of it, and what the user is no part of. */
const moves = (store: Store, id: string) => (group(store, id).plan?.moves ?? []).map(([from, to, currency, amount]) => `${name(store, from)} → ${name(store, to)}: ${currency} ${amount}`);
const between = (store: Store, id: string) => movesOf(group(store, id), store.state.splits, store.state.me.id).map(([from, to, currency, amount]) => `${name(store, from)} → ${name(store, to)}: ${currency} ${amount}`);
/** Everything between the user and one person, wherever it comes from. */
const inAll = (store: Store, person: string) => store.state.debts.get(person) ?? {};

/** Boris comes into the group of the three by Alex's link, and Mila with him. */
async function together(store: Store) {
  const boris = (await opened("boris")).store;
  const { token } = await store.inviteToGroup(CREW);
  await boris.joinGroup(token);
  await store.sync();
  await settle();
  await Promise.all([store.sync(), boris.sync()]);
  await settle();
  return boris;
}

const shared = (title: string, people: string[], total: number, more: Partial<SplitData> = {}): SplitData => ({
  kind: "expense", mode: "equal", title, emoji: "🥞", category: "food", note: "", currency: "EUR", total, date: Math.floor(Date.now() / 1000),
  members: people.map((id, i) => ({ id, paid: i === 0 ? total : 0, owed: total / people.length })), ...more,
});

describe("a group whose debts are simplified", () => {
  it("is as it was while only one sees it: nothing is put another way for people who don't see the group", async () => {
    const { store, network } = await opened();
    expect([group(store, CREW).simple, group(store, CREW).plan]).toEqual([true, undefined]);
    expect(stands(store, CREW)).toEqual({ Mila: { EUR: 3200 }, Boris: { EUR: -3800 } });
    expect(store.state.debts).toEqual(balances(store.state.splits, ALEX));
    expect(network.asked).not.toContain("group_books");
  });

  it("has one plan once three see it: everyone pays or gets as much as before, in fewer transfers, and all of them see the same", async () => {
    const { store } = await opened();
    const [whole, mila] = [inAll(store, BORIS), inAll(store, MILA)];
    const boris = await together(store);
    // Alex owed Boris 38 and was owed 32 by Mila, who owes Boris 120 herself: she pays Boris for Alex, and Alex the rest.
    expect(moves(store, CREW)).toEqual(["me → Boris: EUR 600", "Mila → Boris: EUR 15200"]);
    expect(moves(boris, CREW)).toEqual(["Alex → me: EUR 600", "Mila → me: EUR 15200"]);
    expect([stands(store, CREW), between(store, CREW)]).toEqual([{ Boris: { EUR: -600 } }, ["Mila → Boris: EUR 15200"]]);
    expect([stands(boris, CREW), between(boris, CREW)]).toEqual([{ Alex: { EUR: 600 }, Mila: { EUR: 15200 } }, []]);
    // In all, each of them owes less or more by what the plan has moved, and everyone together what they did.
    expect([inAll(store, BORIS), inAll(store, MILA)]).toEqual([{ ...whole, EUR: whole.EUR! + 3200 }, { ...mila, EUR: mila.EUR! - 3200 }]);
    expect(inAll(boris, ALEX).EUR).toBe(-(whole.EUR! + 3200));
    // An AI or a table that reads the user's debts by their link is told what the app shows, not what it was before the plan.
    const told = (JSON.parse(copyOf(store.state, "Europe/Belgrade", "en").get(ABOUT)!) as AccessAbout).debts;
    expect(told.filter(([person, currency]) => currency === "EUR" && [BORIS, MILA].includes(person)).sort()).toEqual(
      [[BORIS, "EUR", whole.EUR! + 3200], [MILA, "EUR", mila.EUR! - 3200]].filter(([, , amount]) => amount !== 0).sort());
    // The bot tells Alex who has come, and nobody that anything is simplified: it was from the start.
    expect(messages.map(({ to, html }) => [to, html])).toEqual([["alex", "👋 <b>Boris</b> joined “Weekend crew”."], ["alex", "👋 <b>Mila</b> joined “Weekend crew”."]]);
  });

  it("is paid as the plan says, in the group or from a friend's page, and the plan follows", async () => {
    const { store } = await opened();
    const boris = await together(store);
    await store.payBack(ALEX, BORIS, 600, "EUR", CREW);
    await settle();
    await Promise.all([store.sync(), boris.sync()]);
    await settle();
    expect([stands(store, CREW), moves(store, CREW)]).toEqual([{}, ["Mila → Boris: EUR 15200"]]);
    expect(stands(boris, CREW)).toEqual({ Mila: { EUR: 15200 } });
    // Mila hands Boris all of it from his page, where no group is said: it is the group's all the same, nothing else being open between the two.
    await boris.payBack(MILA, BORIS, 15_200, "EUR");
    await settle();
    await Promise.all([store.sync(), boris.sync()]);
    await settle();
    expect([stands(store, CREW), moves(store, CREW), stands(boris, CREW), moves(boris, CREW)]).toEqual([{}, [], {}, []]);
  });

  it("is turned off and on again by anyone in it, for everyone: without it each owes whom they shared with, and the bot tells the others", async () => {
    const { store } = await opened();
    const boris = await together(store);
    const before = [inAll(store, BORIS), inAll(store, MILA)];
    messages.length = 0;
    await store.changeGroup(CREW, { simple: false });
    // At once here, before anyone has answered.
    expect([group(store, CREW).simple, group(store, CREW).plan, stands(store, CREW)]).toEqual([false, undefined, { Mila: { EUR: 3200 }, Boris: { EUR: -3800 } }]);
    expect(store.state.debts).toEqual(balances(store.state.splits, ALEX));
    await settle();
    await boris.sync();
    expect([group(boris, CREW).simple, stands(boris, CREW)]).toEqual([false, { Alex: { EUR: 3800 }, Mila: { EUR: 12_000 } }]);
    expect(messages.map(({ to, html, buttons }) => [to, html, buttons.map(({ text }) => text)])).toEqual([
      ["boris", "⚙️ <b>Alex</b> turned off simplified debts in “Weekend crew”: everyone owes whoever they shared expenses with again.", ["Open"]],
    ]);
    // Boris turns it on again, and it is what it was for both.
    messages.length = 0;
    await boris.changeGroup(CREW, { simple: true });
    await settle();
    await store.sync();
    await settle();
    expect([group(store, CREW).simple, stands(store, CREW), stands(boris, CREW)]).toEqual([true, { Boris: { EUR: -600 } }, { Alex: { EUR: 600 }, Mila: { EUR: 15_200 } }]);
    expect([inAll(store, BORIS), inAll(store, MILA)]).toEqual(before);
    expect(messages.map(({ to, html }) => [to, html.split(":")[0]])).toEqual([["alex", "⚙️ <b>Boris</b> turned on simplified debts in “Weekend crew”"]]);
  });

  it("counts a new split the moment it is made, and puts it into the plan once the server has heard of it", async () => {
    const { store, network } = await opened();
    const boris = await together(store);
    network.asked.length = 0;
    // Alex pays a breakfast of the three in the group: Mila and Boris owe him 10 each.
    await store.saveSplit("Breakfast0000001", 0, { ...shared("Breakfast", [ALEX, MILA, BORIS], 3000), group: CREW });
    await settle();
    await Promise.all([store.sync(), boris.sync()]);
    await settle();
    // In all of it Alex was to pay 6, and gets 20 more now: he is owed 14. Mila, who owes 10 more, pays him that, and Boris 4 less than before.
    expect([stands(store, CREW), moves(store, CREW)]).toEqual([{ Mila: { EUR: 1400 } }, ["Mila → me: EUR 1400", "Mila → Boris: EUR 14800"]]);
    expect(stands(boris, CREW)).toEqual({ Mila: { EUR: 14_800 } });
    expect(network.asked.filter((method) => method === "group_books")).toHaveLength(1);
  });

  it("says what stands in it only when that has changed, and again when the server couldn't be reached", async () => {
    const { store, network } = await opened();
    await together(store);
    network.asked.length = 0;
    await store.sync();
    await store.sync(true);
    await settle();
    expect(network.asked.filter((method) => method === "group_books")).toEqual([]);
    // A payment made without a connection counts here at once, and is said when the server is there again.
    network.on = false;
    await store.payBack(ALEX, BORIS, 600, "EUR", CREW).catch(() => {});
    expect(stands(store, CREW)).toEqual({});
    network.on = true;
    await store.refresh();
    await settle();
    await store.sync();
    await settle();
    expect([stands(store, CREW), moves(store, CREW)]).toEqual([{}, ["Mila → Boris: EUR 15200"]]);
    expect(network.asked.filter((method) => method === "group_books")).toHaveLength(1);
  });

  it("takes in friends without Telegram, whose debts the user keeps: also what one of them is to pay another", async () => {
    const { store } = await opened();
    const [dan, vera] = [friend(store, "Dan"), friend(store, "Vera")];
    const before = [inAll(store, dan), inAll(store, vera)];
    const trip = await store.createGroup("Trip", [dan, vera]);
    await settle();
    expect([group(store, trip).simple, group(store, trip).plan?.moves]).toEqual([true, []]);
    // Dan owes Alex 30 for a boat, and Alex owes Vera 20 for the lunch she paid: Dan pays Vera, and Alex the rest.
    await store.saveSplit("Boat000000000001", 0, { ...shared("Boat", [ALEX, dan], 6000), group: trip });
    await store.saveSplit("Lunch00000000001", 0, { ...shared("Lunch", [vera, ALEX], 4000), group: trip });
    await settle();
    await store.sync();
    await settle();
    expect([stands(store, trip), between(store, trip)]).toEqual([{ Dan: { EUR: 1000 } }, ["Dan → Vera: EUR 2000"]]);
    expect([inAll(store, dan), inAll(store, vera)]).toEqual([{ ...before[0], EUR: before[0]!.EUR! + 1000 }, { ...before[1], EUR: (before[1]!.EUR ?? 0) + 0 }]);
    // Dan has paid Vera: neither can say so, and Alex does for them.
    const paying = store.payBack(dan, vera, 2000, "EUR", trip);
    // It is gone from what is left to pay the moment it is written down, before the server has a new plan.
    expect([between(store, trip), moves(store, trip)]).toEqual([[], ["Dan → Vera: EUR 2000", "Dan → me: EUR 1000"]]);
    await paying;
    await settle();
    await store.sync();
    await settle();
    expect([stands(store, trip), between(store, trip), moves(store, trip)]).toEqual([{ Dan: { EUR: 1000 } }, [], ["Dan → me: EUR 1000"]]);
    expect(store.state.splits.find((split) => split.kind === "payback" && split.group === trip)?.members.map(({ id }) => name(store, id))).toEqual(["Dan", "Vera"]);
  });

  it("is said when the group is made, and a group of two is never simplified", async () => {
    const { store, network } = await opened();
    const [dan, vera] = [friend(store, "Dan"), friend(store, "Vera")];
    network.asked.length = 0;
    const plain = await store.createGroup("As it is", [dan, vera], "marked", false);
    await settle();
    expect([group(store, plain).simple, group(store, plain).plan]).toEqual([false, undefined]);
    const two = await store.createGroup("The two of us", [dan]);
    await settle();
    expect([group(store, two).simple, group(store, two).plan]).toEqual([true, undefined]);
    expect(network.asked.filter((method) => method === "group_books")).toEqual([]);
    // Turned on later, it has a plan.
    await store.changeGroup(plain, { simple: true });
    await settle();
    expect([group(store, plain).simple, group(store, plain).plan?.moves]).toEqual([true, []]);
  });
});
