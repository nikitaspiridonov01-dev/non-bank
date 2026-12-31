// What is left unfinished when the app is closed: how it is kept on the
// phone, and what is made of it once the app is opened again
// (src/unfinished).

import { type LocalStore, splitEvenly } from "@nonbank/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "../src/data/store.ts";
import { fill } from "../src/demo/story.ts";
import { World } from "../src/demo/world.ts";
import { type Draft, toSplit } from "../src/lib/draft.ts";
import type { Half, HalfExpense, HalfPayback } from "../src/lib/unfinished.ts";
import { MOST, type Unfinished, VERSION, isOver, isThere, keep, kindOf, onItsDay, pictureOf, readBack, renewed, worth, written } from "../src/unfinished/half.ts";
import { KEPT, Keeper, WRITE_MS, keeperOf } from "../src/unfinished/keeper.ts";

const NOON = 1_798_545_600; // 29 December 2026, 12:00 UTC
const DAY = 86_400;
const [ME, MILA] = ["u1001", "u1002"];

/** With everything named that it may have. */
type Whole<T> = { [K in keyof Required<T>]: T[K] };
const draft: Whole<Draft> = {
  title: "Dinner", emoji: "🍽️", category: "food", note: "", currency: "EUR", date: null, mode: "equal", total: "90", people: [ME], owed: {}, weights: undefined, paid: ME, lines: [],
  // `waiting` came later, and what a phone kept before it has none: that is a receipt that waits for nobody, as all of them were.
  bought: undefined, group: undefined, waiting: undefined,
};
/**
 * All there is to an expense on its way. Should this no longer be of its
 * type, or no longer all of it, then what the phones have kept isn't
 * either: `VERSION` has to go up.
 */
const expense: Whole<HalfExpense> = {
  kind: "expense",
  of: { split: undefined, expense: undefined, repeat: undefined, plan: undefined, version: undefined, card: false },
  book: { draft, kept: {}, crowd: null, slide: "own", is: null },
  rule: null, touched: true, picked: false, read: false, spent: null, printed: null,
  ids: { own: "ownOne12", split: "splitOne12345678", plan: "planOne12345", at: 0 }, saving: false, steps: null,
};
const payback: Whole<HalfPayback> = {
  kind: "payback", person: MILA, group: undefined, debts: [["EUR", 7577]], sum: [7577, "EUR"], currency: "EUR", paidIn: null, turned: null, all: false, text: "75.77", ahead: "me", sentFor: null,
};
const line = { id: "l1", name: "Bread", amount: 250, kind: "item" as const, assignees: [] };
const drafted = (changes: Partial<Draft>, half: HalfExpense = expense): HalfExpense => ({ ...half, book: { ...half.book, draft: { ...half.book.draft, ...changes } } });
const steps = (work: Partial<Draft>, changes: Partial<NonNullable<HalfExpense["steps"]>> = {}): HalfExpense["steps"] => ({
  path: [{ name: "people" }], work: { ...draft, ...work }, scanned: null, printed: null, before: null, changed: true, ...changes,
});
/** As the phone gives it back: what was undefined isn't there. */
const back = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe("what is kept", () => {
  it("is what would be missed: an amount, a receipt, or a company", () => {
    expect(worth(expense)).toBe(true);
    // A title, a kind or a day alone is typed again sooner than it is looked for.
    expect(worth(drafted({ total: "" }))).toBe(false);
    expect(worth(drafted({ total: "", lines: [line] }))).toBe(true);
    const shared = drafted({ total: "", people: [ME, MILA] });
    expect(worth({ ...shared, book: { ...shared.book, slide: "equal", is: "equal" } })).toBe(true);
    // Only looked at: it isn't shared that way before its steps have been gone through.
    expect(worth({ ...shared, book: { ...shared.book, slide: "equal", is: null } })).toBe(false);
    // What was said in the steps counts while they are open.
    expect(worth({ ...drafted({ total: "" }), steps: steps({ total: "12" }) })).toBe(true);
    expect(worth(payback)).toBe(true);
    expect(worth({ ...payback, sum: [0, "EUR"], text: "" })).toBe(false);
  });

  it("stands with the latest change first, and nobody has a list of it to look after", () => {
    const first = keep([], "a", expense, NOON);
    expect(first).toEqual([{ run: "a", at: NOON, half: expense }]);
    // Looked at and not changed, it is as old as it was.
    expect(keep(first, "a", back(expense), NOON + 60)).toEqual(first);
    const second = keep(first, "b", payback, NOON + 1);
    expect(second.map(({ run }) => run)).toEqual(["b", "a"]);
    expect(keep(second, "a", drafted({ total: "91" }), NOON + 2).map(({ run, at }) => [run, at])).toEqual([["a", NOON + 2], ["b", NOON + 1]]);
    // Nothing is left of it: everything was taken back, or there is nothing worth keeping any more.
    expect(keep(second, "a", null, NOON + 3).map(({ run }) => run)).toEqual(["b"]);
    expect(keep(second, "a", drafted({ total: "" }), NOON + 3).map(({ run }) => run)).toEqual(["b"]);
    expect(keep(second, "c", null, NOON + 3)).toBe(second);
    const many = ["c", "d", "e"].reduce((list, run, i) => keep(list, run, expense, NOON + 10 + i), second);
    expect(many.map(({ run }) => run)).toEqual(["e", "d", "c"].slice(0, MOST));
  });

  it("comes back as it was written, or not at all", () => {
    const list: Unfinished[] = [{ run: "a", at: NOON, half: { ...expense, steps: steps({}, { path: [{ name: "people" }, { name: "items", at: 1 }] }) } }, { run: "b", at: NOON - 5, half: payback }];
    expect(readBack(written(list))).toEqual(back(list));
    expect(written([])).toBe("");
    expect(VERSION).toBe(1);
    for (const text of [null, "", "{", "null", "[]", JSON.stringify({ v: VERSION + 1, list }), JSON.stringify({ v: VERSION, list: [{ run: "a", at: NOON }] })]) expect(readBack(text)).toEqual([]);
  });
});

describe("what it is, once the app is opened again", () => {
  let world: World;
  let state: State;
  beforeEach(async () => {
    world = await World.create(async (w) => { await fill(w); });
    world.latency = 0;
    const store = world.store("alex");
    await store.start();
    ({ state } = store);
  });
  afterEach(() => world.close());

  it("is over when it was saved after all, in the moment the app was closed", () => {
    expect(isOver(expense, state)).toBe(false);
    const as = (ids: Partial<HalfExpense["ids"]>): Half => ({ ...expense, ids: { ...expense.ids, ...ids } });
    expect(isOver(as({ own: state.expenses[0]!.id }), state)).toBe(true);
    expect(isOver(as({ own: state.repeats[0]!.id }), state)).toBe(true);
    expect(isOver(as({ split: state.splits[0]!.id }), state)).toBe(true);
    // A change of a split: it was on its way, and the split is a later one now. Otherwise somebody else has changed it: that is said to whoever opens it.
    const { id, version } = state.splits[0]!;
    const changing: HalfExpense = { ...expense, of: { split: id, version: version - 1 } };
    expect(isOver(changing, state)).toBe(false);
    expect(isOver({ ...changing, saving: true }, state)).toBe(true);
    expect(isOver({ ...changing, of: { split: id, version }, saving: true }, state)).toBe(false);
  });

  it("is over when what it was to pay back is no longer what is owed", async () => {
    const [name, sums] = [...state.debts].find(([id]) => id === MILA)!;
    const debts = Object.entries(sums);
    expect([name, debts]).toEqual([MILA, [["EUR", 7577]]]);
    expect(isOver(payback, state)).toBe(false);
    expect(isOver({ ...payback, debts: [["EUR", 7000]] }, state)).toBe(true);
    expect(isOver({ ...payback, debts: [["EUR", 7577], ["RSD", 100]] }, state)).toBe(true);
    // In a group it is what stands between the two there.
    expect(isOver({ ...payback, group: "noSuchGroup1" }, state)).toBe(true);
    const store = world.store("alex");
    await store.start();
    await store.payBack(MILA, ME, 7577, "EUR");
    expect(isOver(payback, store.state)).toBe(true);
  });

  it("needs what it is about to be there still", () => {
    expect(isThere(expense, state)).toBe(true);
    const of = (changes: HalfExpense["of"]): Half => ({ ...expense, of: changes });
    expect(isThere(of({ split: state.splits[0]!.id }), state)).toBe(true);
    expect(isThere(of({ split: "gone" }), state)).toBe(false);
    expect(isThere(of({ expense: state.expenses[0]!.id }), state)).toBe(true);
    expect(isThere(of({ expense: "gone" }), state)).toBe(false);
    expect(isThere(of({ repeat: "gone" }), state)).toBe(false);
    expect(isThere(of({ plan: "gone" }), state)).toBe(false);
    expect(isThere(payback, state)).toBe(true);
    expect(isThere({ ...payback, person: "u9" }, state)).toBe(false);
  });

  it("has the picture and the name of what it was going to be", () => {
    const on = (slide: HalfExpense["book"]["slide"], changes: Partial<HalfExpense> = {}): HalfExpense => ({ ...expense, book: { ...expense.book, slide }, ...changes });
    expect(kindOf(expense)).toBe("own");
    expect(kindOf(on("in"))).toBe("income");
    expect(kindOf(on("items"))).toBe("split");
    // Its steps ask for another way than the one in the middle.
    expect(kindOf({ ...expense, steps: steps({}, {}) && { ...steps({})!, as: "equal" } })).toBe("split");
    expect(kindOf(on("own", { of: { expense: "e1" } }))).toBe("change");
    expect(kindOf(on("equal", { of: { expense: "e1" } }))).toBe("split");
    expect(kindOf(on("equal", { of: { split: "s1", version: 3 } }))).toBe("change");
    // The user's own has the picture of its kind, a split the one it was given.
    const food = state.categories.find(({ id }) => id === "food")!.emoji;
    expect(pictureOf(drafted({ category: "food", emoji: "🍕" }), state)).toBe(food);
    const pizza = drafted({ category: "food", emoji: "🍕" });
    expect(pictureOf({ ...pizza, book: { ...pizza.book, slide: "equal" } }, state)).toBe("🍕");
  });

  it("knows a friend who has come into the app since by their new id", () => {
    const [was, is] = ["pAbCdEf123456", "u42"];
    const half: HalfExpense = {
      ...drafted({ people: [ME, was], paid: { [was]: "50", [ME]: "" }, owed: { [was]: "10" }, lines: [{ ...line, assignees: [was] }], title: "p" }),
      steps: steps({ people: [was] }, { path: [{ name: "forOther", payer: was }] }),
    };
    const now = renewed(half, [{ id: is, aliases: [was] }]);
    expect(JSON.stringify(now)).toBe(JSON.stringify(half).replaceAll(was, is));
    expect(renewed(half, [{ id: "u7", aliases: [] }])).toBe(half);
    expect(renewed({ ...payback, person: was }, [{ id: is, aliases: [was] }]).person).toBe(is);
  });

  it("is of the day it was typed on, unless a day was said", () => {
    // Found again within the day, it goes on having the moment it is saved at.
    expect(onItsDay(expense, NOON, NOON + 60)).toBe(expense);
    const later = onItsDay({ ...expense, steps: steps({}) }, NOON, NOON + 2 * DAY);
    expect([later.book.draft.date, later.steps!.work.date]).toEqual([NOON, NOON]);
    expect(onItsDay(drafted({ date: NOON - DAY }), NOON, NOON + 2 * DAY).book.draft.date).toBe(NOON - DAY);
  });
});

describe("the keeper", () => {
  /** A phone that remembers, and says when it was written to. `slow`: what it knows is read only when that is let go. */
  function phone(kept = "", slow = false) {
    const writes: string[] = [];
    let text = kept;
    let read = () => {};
    const asked = new Promise<void>((resolve) => { read = resolve; });
    const local: LocalStore = {
      get: async (key) => { if (slow) await asked; return key === KEPT ? text : null; },
      set: async (key, value) => { expect(key).toBe(KEPT); text = value; writes.push(value); },
    };
    return { local, writes, read: () => read(), kept: () => readBack(text), text: () => text };
  }
  let time = NOON;
  const now = () => time;
  const runs = (list: readonly Unfinished[]) => list.map(({ run }) => run);
  beforeEach(() => { vi.useFakeTimers(); time = NOON; });
  afterEach(() => { vi.useRealTimers(); });

  it("writes down what is on the screen a moment after it has changed, once for all that happened until then", async () => {
    const at = phone();
    const keeper = new Keeper(at.local, now);
    let half: Half | null = null;
    keeper.tell("a", () => half);
    await vi.advanceTimersByTimeAsync(WRITE_MS);
    expect(at.writes).toEqual([]);
    for (const total of ["1", "12", "125"]) {
      half = drafted({ total });
      keeper.tell("a", () => half);
      await vi.advanceTimersByTimeAsync(WRITE_MS / 4);
    }
    await vi.advanceTimersByTimeAsync(WRITE_MS);
    expect(at.writes).toHaveLength(1);
    expect(at.kept()).toEqual([back({ run: "a", at: NOON, half: drafted({ total: "125" }) })]);
    // It is on the screen: whoever looks at it needn't be told that it waits.
    expect(keeper.waiting).toEqual([]);
    // Told of again without a change, the phone isn't written to.
    keeper.tell("a", () => half);
    await vi.advanceTimersByTimeAsync(WRITE_MS);
    expect(at.writes).toHaveLength(1);
    // The app may be gone in a moment: what isn't written yet is written now.
    half = drafted({ total: "126" });
    keeper.tell("a", () => half);
    keeper.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(at.kept()).toMatchObject([{ half: { book: { draft: { total: "126" } } } }]);
  });

  it("has it waiting in the app that is opened next, until it is on the screen again", async () => {
    const at = phone();
    new Keeper(at.local, now).tell("a", () => expense);
    await vi.advanceTimersByTimeAsync(WRITE_MS);
    // The app was closed: nothing was said to the one before.
    const next = new Keeper(at.local, now);
    const heard = vi.fn();
    next.changed.on(heard);
    await vi.advanceTimersByTimeAsync(0);
    expect(runs(next.waiting)).toEqual(["a"]);
    expect(heard).toHaveBeenCalledTimes(1);
    next.tell("a", () => expense);
    expect(next.waiting).toEqual([]);
    // Off the screen without a word, as when all screens are drawn anew, it waits again.
    next.left("a");
    expect(runs(next.waiting)).toEqual(["a"]);
    next.left("b");
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it("forgets it once it is saved or left, and has it again when that is taken back", async () => {
    const at = phone();
    const keeper = new Keeper(at.local, now);
    keeper.tell("a", () => expense);
    keeper.tell("b", () => payback);
    await vi.advanceTimersByTimeAsync(WRITE_MS);
    expect(runs(at.kept())).toEqual(["b", "a"]);
    const again = keeper.end("a");
    // Its screen is still sliding away, and drawn once more.
    keeper.tell("a", () => expense);
    keeper.left("a");
    await vi.advanceTimersByTimeAsync(WRITE_MS);
    expect(runs(at.kept())).toEqual(["b"]);
    expect(keeper.waiting).toEqual([]);
    again();
    await vi.advanceTimersByTimeAsync(0);
    expect(runs(at.kept())).toEqual(["a", "b"]);
    expect(runs(keeper.waiting)).toEqual(["a"]);
    keeper.end("a");
    keeper.end("b");
    await vi.advanceTimersByTimeAsync(0);
    expect(at.text()).toBe("");
    // What was only just typed, and not written down yet, is taken back as well.
    keeper.tell("c", () => expense);
    keeper.end("c")();
    expect(runs(keeper.waiting)).toEqual(["c"]);
  });

  it("doesn't write over what the phone has from before, however long that takes to be read", async () => {
    const before = written([{ run: "old", at: NOON - DAY, half: payback }, { run: "done", at: NOON - DAY, half: expense }]);
    const at = phone(before, true);
    const keeper = new Keeper(at.local, now);
    keeper.tell("a", () => expense);
    keeper.end("done");
    await vi.advanceTimersByTimeAsync(WRITE_MS * 3);
    expect(at.writes).toEqual([]);
    at.read();
    await vi.advanceTimersByTimeAsync(WRITE_MS);
    expect(runs(at.kept())).toEqual(["a", "old"]);
    expect(runs(keeper.waiting)).toEqual(["old"]);
  });

  it("goes without what can't be read or written", async () => {
    const broken: LocalStore = { get: async () => { throw new Error("no storage"); }, set: async () => { throw new Error("no storage"); } };
    const keeper = new Keeper(broken, now);
    keeper.tell("a", () => expense);
    await vi.advanceTimersByTimeAsync(WRITE_MS);
    keeper.left("a");
    expect(runs(keeper.waiting)).toEqual(["a"]);
  });
});

describe("on the phone of one user", () => {
  let world: World;
  beforeEach(async () => {
    world = await World.create(async (w) => { await fill(w); });
    world.latency = 0;
  });
  afterEach(() => world.close());
  const opened = async () => {
    const store = world.store("alex");
    await store.start();
    return store;
  };
  const written = () => new Promise((resolve) => setTimeout(resolve, 5));

  it("is found by the next app, and by nobody else's", async () => {
    const first = keeperOf(await opened());
    first.tell("a", () => expense);
    first.flush();
    await written();
    world.closed("alex");
    // What the closed app still does isn't on the phone any more.
    first.end("a");
    await written();
    const next = keeperOf(await opened());
    await written();
    expect(next).not.toBe(first);
    expect(next.waiting).toEqual([back({ run: "a", at: next.waiting[0]!.at, half: expense })]);
    const dan = world.store("dan");
    await dan.start();
    await written();
    expect(keeperOf(dan).waiting).toEqual([]);
  });

  it("is over when the split it became is on the server, and gone with the account", async () => {
    const store = await opened();
    const half: HalfExpense = { ...drafted({ people: [ME, MILA], owed: {} }), saving: true };
    const { data, lines } = toSplit(half.book.draft, NOON);
    expect(data.members.map(({ owed }) => owed)).toEqual(splitEvenly(9000, 2));
    await store.saveSplit(half.ids.split, 0, data, lines);
    expect(isOver(half, store.state)).toBe(true);
    const keeper = keeperOf(store);
    keeper.tell("a", () => expense);
    keeper.flush();
    await written();
    const { local } = world.storage("alex");
    expect(readBack(await local.get(`u1001.${KEPT}`))).toHaveLength(1);
    await store.deleteAccount();
    expect(await local.get(`u1001.${KEPT}`)).toBe("");
  });
});
