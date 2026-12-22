// The app's store against the real server code, with several people at once.

import { importIos } from "@nonbank/core";
import { classifyKind } from "@nonbank/core/receipt";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Api, ApiFailure } from "../src/data/api.ts";
import { Store } from "../src/data/store.ts";
import { savedCc } from "../src/demo/cc.ts";
import { fill } from "../src/demo/story.ts";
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

const open = async (who: "alex" | "boris" | "dan") => {
  const store = world.store(who);
  await store.start();
  return store;
};
const debts = ({ state }: Store) =>
  Object.fromEntries([...state.debts].filter(([, sums]) => Object.keys(sums).length > 0).map(([id, sums]) => [state.people.find((p) => p.id === id)?.name, sums]));
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** Alex's store with a connection that can be cut. */
function withSwitch(): { store: Store; network: { on: boolean } } {
  const network = { on: true };
  const api = world.api(CAST.alex);
  const flaky = (async (method, input) => {
    if (!network.on) throw new ApiFailure("offline");
    return api(method, input);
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
});

describe("without a connection", () => {
  it("shows what the device remembers, and takes back what couldn't be saved", async () => {
    const { store, network } = withSwitch();
    await store.start();
    const before = debts(store);
    network.on = false;
    const saving = store.payBack("u1001", "u1003", 1615, "EUR");
    expect(debts(store).Boris).toEqual({ RSD: -120_000 });
    await expect(saving).rejects.toMatchObject({ code: "offline" });
    expect(debts(store)).toEqual(before);

    const next = withSwitch();
    next.network.on = false;
    await next.store.start();
    expect(debts(next.store)).toEqual(before);
    expect(next.store.state).toMatchObject({ ready: true, synced: true, trouble: "offline" });
    next.network.on = true;
    await next.store.sync();
    expect(next.store.state.trouble).toBeNull();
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
