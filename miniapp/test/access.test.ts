// The copy of the user's expenses that is read by a link of theirs: what it
// is made of, and how it is kept as the app has them (src/access).

import { type AccessAbout, type AccessRow, ABOUT, accessId, lockOf } from "@nonbank/core/access";
import { convert } from "@nonbank/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../src/data/api.ts";
import { Store, newId } from "../src/data/store.ts";
import { fill } from "../src/demo/story.ts";
import { CAST, World } from "../src/demo/world.ts";
import { AGAIN_MS, Copier, SOON_MS, type Source, copierOf } from "../src/access/copier.ts";
import { copyOf } from "../src/access/copy.ts";
import { ENDS, claudeWindow, formula, periods, request } from "../src/access/request.ts";
import { setLanguage } from "../src/i18n/index.ts";
import { feed } from "../src/lib/feed.ts";

let world: World;
beforeEach(async () => {
  world = await World.create(async (made) => void (await fill(made)));
  world.latency = 0;
});
afterEach(() => {
  vi.useRealTimers();
  world.close();
});

/** Alex's app, with a link given away as the page does it. */
async function app(secret = newId(22)): Promise<{ store: Store; secret: string; read: (path?: string) => Promise<string>; json: (path: string) => Promise<any> }> {
  const store = world.store("alex");
  await store.start();
  const link = await store.desk.api("access_link", { set: "on", id: await accessId(secret) });
  await store.saveSettings({ access: secret });
  const read = (path = "") => world.read(`${link!.base}${secret}${path}`);
  return { store, secret, read, json: async (path) => JSON.parse(await read(path)) };
}
/** The same person's app on another device: what one has saved is in the cloud, and the other has to look there. */
async function elsewhere(): Promise<Store> {
  const [{ cloud }, kept] = [world.storage("alex"), new Map<string, string>()];
  const store = new Store({
    api: world.api(CAST.alex), user: CAST.alex, cloud, local: { get: async (key) => kept.get(key) ?? null, set: async (key, value) => void kept.set(key, value) },
    fetch: async () => { throw new Error("offline"); }, scan: async () => { throw new Error(); },
  });
  await store.start();
  return store;
}
/** The store as a copier has it, with what it asked the server. */
function watched(store: Store) {
  const asked: { marks: number; parts: string[] }[] = [];
  let down = false;
  const source: Source = {
    get state() { return store.state; }, subscribe: store.subscribe, fresh: (ms) => (down ? Promise.resolve(false) : store.fresh(ms)), saveSettings: (changes) => store.saveSettings(changes),
    desk: {
      quiet: async () => {},
      api: (method, input = {}) => {
        asked.push({ marks: (input.marks as unknown[]).length, parts: ((input.parts ?? []) as [string][]).map(([part]) => part) });
        return store.desk.api(method, input);
      },
    },
  };
  return { source, asked, off: (is: boolean) => { down = is; } };
}
const coffee = (id: string, more: object = {}) => ({ id, amount: 350, currency: "EUR", title: "Coffee", note: "", category: "food", date: Math.floor(Date.now() / 1000) - 60, income: false, ...more });

describe("what the copy is made of", () => {
  it("is what the user spent and earned as the app shows it, and nothing else", async () => {
    const { store } = await app();
    const { state } = store;
    const parts = copyOf(state, "Europe/Belgrade", "en");
    const rows = [...parts].filter(([part]) => part !== ABOUT).flatMap(([part, text]) => {
      const month = JSON.parse(text) as AccessRow[];
      for (const { at } of month) expect(at.startsWith(part)).toBe(true);
      return month;
    });
    const shown = feed(state.expenses, state.splits, state.me.id, state.categories, Infinity);
    expect(rows.map(({ id }) => id)).toEqual(shown.map(({ id }) => id));
    expect(rows.map(({ type }) => type)).toEqual(shown.map(({ expense, income }) => (expense === null ? "share" : income ? "income" : "expense")));
    const dinner = state.splits.find(({ title }) => title === "Trattoria Gatto")!;
    const [mila, boris, dan] = ["Mila", "Boris", "Dan"].map((name) => state.people.find((person) => person.name === name)!.id);
    const row = rows.find(({ id }) => id === dinner.id)!;
    expect(row).toMatchObject({ type: "share", total: dinner.total, amount: dinner.members.find(({ id }) => id === state.me.id)!.owed, paid: dinner.members.filter(({ paid }) => paid > 0).map(({ id }) => id) });
    expect(row.people!.sort()).toEqual([mila, boris, dan].sort());
    // Of no split that is money paid back, and with no field that says nothing.
    expect(rows.some(({ category }) => category === "payback")).toBe(false);
    expect(rows.every((each) => !("note" in each) || each.note !== "")).toBe(true);
    const about = JSON.parse(parts.get(ABOUT)!) as AccessAbout;
    expect(about).toMatchObject({ zone: "Europe/Belgrade", language: "en", currency: state.settings.currency, me: "u1001", people: { [mila!]: "Mila", [boris!]: "Boris", [dan!]: "Dan" }, groups: { WeekendCrew1: "Weekend crew" } });
    expect(about.categories.food).toBe("Food");
    expect(about.debts.sort()).toEqual([...state.debts].flatMap(([person, sums]) => Object.entries(sums).map(([currency, amount]) => [person, currency, amount])).sort());
    // Only the rates somebody needs.
    expect(Object.keys(about.rates!.rates).length).toBeLessThan(8);
    // The same things make the same texts: nothing is sent again for nothing.
    expect(copyOf({ ...state }, "Europe/Belgrade", "en")).toEqual(parts);
  });

  it("comes to the same as in the app, whatever month is asked for", async () => {
    const { store, json } = await app();
    await store.saveExpense(coffee("one", { currency: "RSD", amount: 45_000 }), coffee("two", { currency: "JPY", amount: 980 }), coffee("three", { income: true, amount: 100_000 }));
    expect(await copierOf(store).bring()).toBe(true);
    const { state } = store;
    const { currency } = state.settings;
    const entries = feed(state.expenses, state.splits, state.me.id, state.categories, Math.floor(Date.now() / 1000));
    const months = new Set(entries.map(({ date }) => new Date(date * 1000).toISOString().slice(0, 7)));
    expect(months.size).toBeGreaterThan(0);
    for (const month of months) {
      const here = entries.filter(({ date }) => new Date(date * 1000).toISOString().startsWith(month));
      const sum = (income: boolean) => here.filter((entry) => entry.income === income).reduce((all, entry) => all + convert(entry.amount, entry.currency, currency, state.rates)!, 0) / 100;
      const there = await json(`/expenses/${month}.json`);
      expect([there.count, there.spent.amount, there.received.amount], month).toEqual([here.length, sum(false), sum(true)]);
    }
  });
});

describe("the copy is kept as the app has it", () => {
  it("goes there whole once, and then only what has changed", async () => {
    const { store, secret, read } = await app();
    const { source, asked } = watched(store);
    const copier = new Copier(source);
    expect(await read()).toContain("nothing to read here yet");
    expect(await copier.bring(true)).toBe(true);
    const all = asked.splice(0);
    expect(all).toHaveLength(2);
    expect(all[1]!.parts).toHaveLength(all[0]!.marks);
    expect(await read()).toContain("Trattoria Gatto");
    // Nothing is different: nobody is asked.
    expect(await copier.bring()).toBe(true);
    expect(asked).toEqual([]);
    // Said all the same when it is to be from now: with the marks alone.
    expect(await copier.bring(true)).toBe(true);
    expect(asked.splice(0)).toEqual([{ marks: all[0]!.marks, parts: [] }]);
    await store.saveExpense(coffee("new"));
    expect(await copier.bring()).toBe(true);
    const month = asked[1]!.parts;
    expect(month).toHaveLength(1);
    expect(month[0]).toMatch(/^\d{4}-\d{2}$/);
    expect(await read("/expenses/today")).toContain("Coffee");
    // In the first hours of a month the coffee is the first thing in it, and the copy has a part more for that month.
    const parts = asked[0]!.marks;
    expect([all[0]!.marks, all[0]!.marks + 1]).toContain(parts);
    // Another device begins anew, and finds it all there.
    asked.length = 0;
    expect(await new Copier(source).bring(true)).toBe(true);
    expect(asked).toEqual([{ marks: parts, parts: [] }]);
    // What is sent is locked: only the link opens it.
    const lock = await lockOf(secret);
    await expect(lock.open("2026-01", await lock.seal("2026-02", "[]"))).rejects.toThrow();
  });

  it("follows the app by itself, several things at a time", async () => {
    const { store, read } = await app();
    const { source, asked } = watched(store);
    const copier = new Copier(source);
    await copier.bring(true);
    asked.length = 0;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const stop = copier.attend();
    await store.saveExpense(coffee("one"));
    await vi.advanceTimersByTimeAsync(SOON_MS - 200);
    await store.saveExpense(coffee("two", { title: "Cake" }));
    await vi.advanceTimersByTimeAsync(SOON_MS - 200);
    expect(asked).toEqual([]);
    await vi.advanceTimersByTimeAsync(400);
    await copier.bring();
    expect(asked).toHaveLength(2);
    expect(await read("/expenses/today")).toMatch(/Cake[^]*Coffee|Coffee[^]*Cake/);
    // Something that isn't in the copy is none of its business.
    asked.length = 0;
    await store.welcome();
    await vi.advanceTimersByTimeAsync(SOON_MS * 2);
    expect(asked).toEqual([]);
    stop();
    await store.saveExpense(coffee("three"));
    await vi.advanceTimersByTimeAsync(SOON_MS * 2);
    expect(asked).toEqual([]);
  });

  it("isn't written over by a device that hasn't heard of the latest", async () => {
    const { store: phone, secret, read } = await app();
    const mac = await elsewhere();
    expect(mac.state.settings.access).toBe(secret);
    await phone.saveExpense(coffee("on-the-phone", { title: "Burek" }));
    await copierOf(phone).bring();
    expect(await read("/expenses/today")).toContain("Burek");
    // The other one has been open all day; something of a friend's comes in there, and it copies.
    expect(mac.state.expenses.some(({ id }) => id === "on-the-phone")).toBe(false);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 10 * 60_000 });
    await mac.saveExpense(coffee("on-the-mac", { title: "Strudel" }));
    expect(await copierOf(mac).bring()).toBe(true);
    const today = await read("/expenses/all");
    expect(today).toContain("Burek");
    expect(today).toContain("Strudel");
  });

  it("tries again when it didn't work out, and says why it didn't", async () => {
    const { store, read } = await app();
    const { source, asked, off } = watched(store);
    const copier = new Copier(source);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    off(true);
    expect(await copier.bring(true)).toBe(false);
    expect(copier.trouble).toMatchObject({ code: "offline" });
    // The longer it doesn't, the longer it waits: a minute, two, four.
    const tries = vi.spyOn(source, "fresh");
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    expect(tries).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    expect(tries).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    expect(tries).toHaveBeenCalledTimes(2);
    expect(asked).toEqual([]);
    off(false);
    await vi.advanceTimersByTimeAsync(4 * AGAIN_MS);
    expect(await copier.bring()).toBe(true);
    expect(copier.trouble).toBeNull();
    expect(await read()).toContain("Trattoria Gatto");
  });

  it("goes to the new link when another device has made one", async () => {
    const { store, secret, read } = await app();
    const { source, asked } = watched(store);
    const copier = new Copier(source);
    expect(await copier.bring(true)).toBe(true);
    // It is made at the server first, and is in the settings a moment later: this one asks in between.
    const other = newId(22);
    await world.api(CAST.alex)("access_link", { set: "on", id: await accessId(other) });
    asked.length = 0;
    expect(await copier.bring(true)).toBe(false);
    expect(copier.trouble).toMatchObject({ code: "not_found" });
    expect(store.state.settings.access).toBe(secret);
    expect(await read()).toContain("nothing behind this link");
    // The new one comes with the settings: all of it goes there.
    await store.saveSettings({ access: other });
    expect(await copier.bring()).toBe(true);
    expect(asked[2]!.parts).toHaveLength(asked[1]!.marks);
    expect(store.state.settings.access).toBe(other);
  });

  it("ends where the link does, and says so in the settings when it was another device that has taken it away", async () => {
    const { store } = await app();
    const { source, asked } = watched(store);
    const copier = new Copier(source);
    expect(await copier.bring(true)).toBe(true);
    await world.api(CAST.alex)("access_link", { set: "off" });
    asked.length = 0;
    expect(await copier.bring(true)).toBe(false);
    expect(await copier.bring(true)).toBe(false);
    expect(store.state.settings.access).toBe("");
    // Then nobody is asked any more, whatever happens.
    expect(asked).toHaveLength(2);
    await store.saveExpense(coffee("later"));
    expect(await copier.bring(true)).toBe(false);
    expect(asked).toHaveLength(2);
    // The user's other devices hear of it as of any setting.
    expect((await elsewhere()).state.settings.access).toBe("");
  });

  it("goes in several requests when there is a great deal of it", async () => {
    const { store, json } = await app();
    const day = 86_400;
    const now = Math.floor(Date.now() / 1000);
    // Five years, and nothing that packs well.
    await store.saveExpense(...Array.from({ length: 1500 }, (_, at) => coffee(`many${at}`, { date: now - at * 1.2 * day | 0, title: newId(40), note: newId(300) })));
    const { source, asked } = watched(store);
    expect(await new Copier(source).bring(true)).toBe(true);
    expect(asked.length).toBeGreaterThan(2);
    for (const { parts } of asked) expect(parts.length).toBeLessThanOrEqual(40);
    expect((await json("/expenses/all.json")).count).toBeGreaterThan(1500);
  });

  it("gives up when the server never says that it has it all", async () => {
    const { store } = await app();
    const { source } = watched(store);
    const never: Source = { ...source, state: store.state, desk: { ...source.desk, api: (async (_: string, input: { marks: [string][] }) => ({ wanted: [input.marks[0]![0]], at: 1 })) as unknown as Source["desk"]["api"] } };
    const copier = new Copier(never);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    expect(await copier.bring(true)).toBe(false);
    expect(copier.trouble).toBeInstanceOf(ApiFailure);
  });
});

describe("what is given away", () => {
  const link = "https://non-bank.app/api/abcdefghijklmnopqrstuv";

  it("asks an AI with whole links, which are others a minute later, and with the one to connect by as it is", () => {
    const links = (now: number) => [...request(link, now).matchAll(/https:\S+/g)].map(([one]) => one);
    // 36 × 36 minutes: "100" where a minute is written with letters as well.
    const at = 60_000 * 36 * 36;
    expect(links(at)).toEqual([`${link}?v=100`, `${link}/expenses/month?v=100`, `${link}/expenses/last-month?v=100`, `${link}/expenses/year?v=100`, `${link}/debts?v=100`, `${link}/mcp`]);
    expect(links(at + 60_000)[0]).toBe(`${link}?v=101`);
  });

  it("names every period a link can be about, with days of last month for an example, and what is asked for by each of them comes", async () => {
    expect(periods(Date.UTC(2027, 0, 20))).toEqual(["today", "yesterday", "week", "last-week", "month", "last-month", "year", "last-year", "all", "2026", "2026-12", "2026-12-28", "2026-12-01..2026-12-15"]);
    const { store, json } = await app();
    await copierOf(store).bring();
    for (const one of periods()) expect(Object.keys(await json(`/expenses/${one}.json`)), one).toContain("expenses");
    // And those that are told apart by what is added at the end.
    const all = (await json("/expenses/all.json")).expenses as { title: string; category: string }[];
    const food = (await json("/expenses/all.json?category=food")).expenses as { category: string }[];
    expect([food.length > 0, food.length < all.length, food.every(({ category }) => category === "Food")]).toEqual([true, true, true]);
    const found = (await json("/expenses/all.json?search=coffee")).expenses as { title: string }[];
    expect([found.length > 0, found.length < all.length]).toEqual([true, true]);
    expect((await json("/expenses/all.json?category=food&search=coffee")).expenses.length).toBeLessThanOrEqual(Math.min(food.length, found.length));
    expect(Object.values(ENDS)).toContain("/spent/today");
  });

  it("fetches the table into a spreadsheet, with a formula written the way sheets of that language write theirs", async () => {
    vi.stubGlobal("document", { documentElement: { lang: "en" } });
    try {
      expect(formula(link)).toBe(`=IMPORTDATA("${link}/expenses/all.csv",",","en_US")`);
      for (const code of ["de", "es", "fr", "ru"]) {
        await setLanguage(code);
        expect(formula(link), code).toBe(`=IMPORTDATA("${link}/expenses/all.csv";",";"en_US")`);
      }
    } finally {
      await setLanguage("en");
      vi.unstubAllGlobals();
    }
  });

  it("goes to Claude with its window filled in, by a link that nobody on the way has anything to write out in", () => {
    const window = claudeWindow(link);
    expect(window).not.toContain("%");
    expect([...new URL(window).searchParams]).toEqual([["modal", "add-custom-connector"], ["connectorName", "Non Bank"], ["connectorUrl", `${link}/mcp`]]);
  });
});
