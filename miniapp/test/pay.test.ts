// Payments with the phone become expenses of the user's: the app's side of
// it (src/pay), against the real server code.

import { type CloudStore, type Expense, GENERAL } from "@nonbank/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Api, ApiFailure } from "../src/data/api.ts";
import { type Split, Store } from "../src/data/store.ts";
import { fill } from "../src/demo/story.ts";
import { CAST, World } from "../src/demo/world.ts";
import { paidByPhone } from "../src/lib/feed.ts";
import { READY, readyAt } from "../src/pay/ready.ts";
import { same } from "../src/pay/same.ts";
import { take } from "../src/pay/take.ts";

let world: World;
beforeEach(async () => {
  world = await World.create(async (w) => { await fill(w); });
  world.latency = 0;
});
afterEach(() => world.close());

/** Alex's app on one more device, with a connection and a Telegram cloud that can each be cut. `asked`: what the server was asked for. */
async function device(): Promise<{ store: Store; can: { ask: boolean; write: boolean }; asked: string[] }> {
  const can = { ask: true, write: true };
  const asked: string[] = [];
  const [api, { cloud }, kept] = [world.api(CAST.alex), world.storage("alex"), new Map<string, string>()];
  const store = new Store({
    user: CAST.alex, fetch: async () => { throw new Error("offline"); }, scan: async () => { throw new Error(); },
    api: (async (method, input) => {
      if (!can.ask) throw new ApiFailure("offline");
      asked.push(method);
      return api(method, input);
    }) as Api,
    cloud: { ...cloud, set: (key, value) => (can.write ? cloud.set(key, value) : Promise.reject(new Error("no cloud"))) } satisfies CloudStore,
    local: { get: async (key) => kept.get(key) ?? null, set: async (key, value) => void kept.set(key, value) },
  });
  await store.start();
  return { store, can, asked };
}
/** What came by itself, as it is in the list. */
const came = ({ state }: Store) => state.expenses.filter(({ id }) => paidByPhone(id));
const brief = (expenses: readonly Expense[]) => expenses.map(({ title, amount, currency, category, income }) => `${title}: ${amount} ${currency}, ${category}${income ? ", income" : ""}`);
/** The app looks for news and takes what has come. */
async function look(store: Store, onFresh?: (expenses: readonly Expense[]) => void): Promise<void> {
  await store.sync();
  await take(store, store.state.bought, onFresh);
}
/** What waits on the server for the next app that asks. */
const waiting = async () => (await world.api(CAST.alex)("sync", {})).purchases ?? [];

describe("what is paid for with the phone", () => {
  it("is in the list once, filed by what the shop is called, and the server forgets it", async () => {
    const { store, asked } = await device();
    await world.payByPhone("alex", ["MAXI 321 BEOGRAD", "RSD 1,240.00"]);
    const said: string[][] = [];
    await look(store, (fresh) => said.push(brief(fresh)));
    expect(brief(came(store))).toEqual(["Maxi 321 Beograd: 124000 RSD, groceries"]);
    expect(said).toEqual([["Maxi 321 Beograd: 124000 RSD, groceries"]]);
    expect(asked).toContain("pay_taken");
    expect(await waiting()).toEqual([]);
    // The state still has what the last look brought: asked for once more, it adds nothing and says nothing.
    await take(store, store.state.bought, (fresh) => said.push(brief(fresh)));
    expect(came(store)).toHaveLength(1);
    expect(said).toHaveLength(1);
  });

  it("is taken once when the next look for news comes in between", async () => {
    const { store } = await device();
    await world.payByPhone("alex", ["Maxi", "€12.00"]);
    await store.sync();
    const said: number[] = [];
    await Promise.all([1, 2, 3].map(() => take(store, store.state.bought, (fresh) => said.push(fresh.length))));
    expect(came(store)).toHaveLength(1);
    expect(said).toEqual([1]);
  });

  it("says nought where the phone didn't say how much, in the main currency", async () => {
    const { store } = await device();
    await world.payByPhone("alex", ["City Metro", ""]);
    await look(store);
    expect(brief(came(store))).toEqual(["City Metro: 0 EUR, transport"]);
  });

  it("is one expense for two devices that find it at the same time", async () => {
    const [phone, desktop] = [await device(), await device()];
    await world.payByPhone("alex", ["Maxi", "€12.00"]);
    await Promise.all([phone.store.sync(), desktop.store.sync()]);
    const said: string[] = [];
    await Promise.all([take(phone.store, phone.store.state.bought, () => said.push("phone")), take(desktop.store, desktop.store.state.bought, () => said.push("desktop"))]);
    await Promise.all([phone.store.refresh(), desktop.store.refresh()]);
    expect(came(phone.store)).toHaveLength(1);
    expect(came(desktop.store)).toEqual(came(phone.store));
  });

  it("isn't brought back by another device once it was deleted or has become a split", async () => {
    const [phone, desktop] = [await device(), await device()];
    await world.payByPhone("alex", ["Maxi", "€12.00"]);
    await desktop.store.sync();
    await look(phone.store);
    await phone.store.deleteExpense(came(phone.store)[0]!.id);
    // It still has what it was told before the phone took it.
    const said = vi.fn();
    await take(desktop.store, desktop.store.state.bought, said);
    expect(said).not.toHaveBeenCalled();
    expect(came(desktop.store)).toEqual([]);
  });

  it("stays on the server until it is in the user's cloud", async () => {
    const { store, can, asked } = await device();
    await world.payByPhone("alex", ["Maxi", "€12.00"]);
    can.write = false;
    await store.sync();
    const said = vi.fn();
    await expect(take(store, store.state.bought, said)).rejects.toThrow();
    // It can be seen and split all the same.
    expect(came(store)).toHaveLength(1);
    expect(said).toHaveBeenCalledTimes(1);
    expect(asked).not.toContain("pay_taken");
    expect(await waiting()).toHaveLength(1);
    can.write = true;
    await store.refresh();
    await take(store, store.state.bought, said);
    expect(said).toHaveBeenCalledTimes(1);
    expect(came(store)).toHaveLength(1);
    expect(await waiting()).toEqual([]);
  });

  it("is told of to the server later when it can't be reached now", async () => {
    const { store, can } = await device();
    await world.payByPhone("alex", ["Maxi", "€12.00"]);
    await store.sync();
    can.ask = false;
    await expect(take(store, store.state.bought)).rejects.toThrow();
    expect(came(store)).toHaveLength(1);
    can.ask = true;
    await look(store);
    expect(came(store)).toHaveLength(1);
    expect(await waiting()).toEqual([]);
  });

  it("goes when the user tells the bot not to keep it, as its messages of before still let them, or never comes", async () => {
    const { store } = await device();
    const drop = (id: string) => world.press("alex", `drop ${id}`);
    await world.payByPhone("alex", ["Maxi", "€12.00"]);
    await look(store);
    expect(came(store)).toHaveLength(1);
    await drop(came(store)[0]!.id);
    await look(store);
    expect(came(store)).toEqual([]);
    await world.payByPhone("alex", ["Flower Corner", "€18.90"]);
    await drop((await waiting())[0]!.id);
    const said = vi.fn();
    await look(store, said);
    expect(came(store)).toEqual([]);
    expect(said).not.toHaveBeenCalled();
    expect(await waiting()).toEqual([]);
  });

  it("gets its category from the model on the server where nobody else knows the shop, unless the user is quicker", async () => {
    const { store } = await device();
    await world.payByPhone("alex", ["Pekara kod Branke", "RSD 385.00"]);
    await world.payByPhone("alex", ["Pekara Centar", "RSD 90.00"]);
    await look(store);
    expect(brief(came(store)).sort()).toEqual([`Pekara Centar: 9000 RSD, ${GENERAL}`, `Pekara kod Branke: 38500 RSD, ${GENERAL}`]);
    await store.saveExpense({ ...came(store).find(({ title }) => title === "Pekara Centar")!, category: "gift" });
    await vi.waitFor(() => expect(brief(came(store))).toContain("Pekara kod Branke: 38500 RSD, food"), 6000);
    // The second is asked about after the first: its answer has had the time to come, and isn't wanted.
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(brief(came(store))).toContain("Pekara Centar: 9000 RSD, gift");
  }, 12_000);
});

describe("the same purchase twice in the list", () => {
  const HOUR = 3600;
  const NOW = 1_798_400_000;
  const expense = (id: string, amount: number, hours = 0, more: Partial<Expense> = {}): Expense =>
    ({ id, income: false, amount, currency: "EUR", date: NOW + hours * HOUR, title: id, note: "", category: GENERAL, ...more });
  const split = (id: string, paid: number, hours = 0, more: Partial<Split> = {}): Split => ({
    id, kind: "expense", currency: "EUR", date: NOW + hours * HOUR, title: id, total: 9000, version: 1,
    members: [{ id: "u1001", paid, owed: 3000 }, { id: "u1002", paid: 9000 - paid, owed: 6000 }], ...more,
  }) as Split;
  const found = (expenses: Expense[], splits: Split[] = [], known: string[] = []) => {
    const pair = same(expenses, splits, "u1001", new Set(known));
    return pair && `${pair.paid.id} = ${pair.own.id}`;
  };

  it("is found by the sum and the time, whichever of the two came first", () => {
    expect(found([expense("pay-1", 8415), expense("mine", 8415, 2)])).toBe("pay-1 = mine");
    expect(found([expense("mine", 8415, -30), expense("pay-1", 8415)])).toBe("pay-1 = mine");
    expect(found([expense("pay-1", 8415), expense("mine", 8415, 37)])).toBeNull();
    expect(found([expense("pay-1", 8415), expense("mine", 8416)])).toBeNull();
    expect(found([expense("pay-1", 8415), expense("mine", 8415, 0, { currency: "USD" })])).toBeNull();
    expect(found([expense("pay-1", 8415), expense("mine", 8415, 0, { income: true })])).toBeNull();
  });

  it("may be a split: by what the user has paid in it, not by their share", () => {
    expect(found([expense("pay-1", 9000)], [split("dinner", 9000, 1)])).toBe("pay-1 = dinner");
    expect(found([expense("pay-1", 3000)], [split("dinner", 9000, 1)])).toBeNull();
    expect(found([expense("pay-1", 4000)], [split("dinner", 4000, 1)])).toBe("pay-1 = dinner");
    // Money given back is no purchase, and what a friend has paid isn't the user's.
    expect(found([expense("pay-1", 9000)], [split("back", 9000, 1, { kind: "payback" })])).toBeNull();
    expect(found([expense("pay-1", 9000)], [split("dinner", 0, 1)])).toBeNull();
  });

  it("is never two payments with the phone, nor one that has no sum", () => {
    expect(found([expense("pay-1", 340), expense("pay-2", 340, 1)])).toBeNull();
    expect(found([expense("pay-1", 0), expense("mine", 0)])).toBeNull();
  });

  it("is asked about once: something in it has to be new", () => {
    const both = [expense("pay-1", 8415), expense("mine", 8415, 2)];
    expect(found(both, [], ["pay-1", "mine"])).toBeNull();
    expect(found(both, [], ["pay-1"])).toBe("pay-1 = mine");
    expect(found(both, [], ["mine"])).toBe("pay-1 = mine");
  });

  it("is the pair that is nearest in time, where there are several", () => {
    expect(found([expense("pay-1", 340), expense("pay-2", 340, 20), expense("mine", 340, 19)])).toBe("pay-2 = mine");
    expect(found([expense("pay-1", 340), expense("morning", 340, -5), expense("noon", 340, 1)])).toBe("pay-1 = noon");
  });
});

describe("the shortcut that is given along ready-made", () => {
  it("is the test server's own everywhere but at the people's app, which never hands that one out", () => {
    const tests = readyAt("staging.non-bank.app");
    expect(tests).toMatch(/^https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32}$/);
    // A build on a developer's machine, the demo, and a test without a browser: all of them show what the test bot does.
    expect([readyAt("localhost"), readyAt("127.0.0.1"), readyAt(""), READY]).toEqual([tests, tests, tests, tests]);
    // The people's app has one that tells its own server, or none, and the steps are done by hand.
    const people = readyAt("non-bank.app");
    expect(people).not.toBe(tests);
    if (people !== null) expect(people).toMatch(/^https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32}$/);
  });
});
