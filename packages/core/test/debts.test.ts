import { describe, expect, it } from "vitest";
import {
  type Member, type SplitForBalance, type SplitOfGroup,
  NO_GROUP, addSums, balances, between, groupBalances, inCurrency, position, transfers,
} from "../src/index.ts";
import { seeded } from "./random.ts";

const NOW = 1_718_452_800;
const YESTERDAY = NOW - 86_400;

/** People as [id, paid, share]. */
const members = (...rows: [string, number, number][]): Member[] => rows.map(([id, paid, owed]) => ({ id, paid, owed }));
const split = (rows: [string, number, number][], currency = "USD", date = YESTERDAY): SplitForBalance => ({
  currency, date, members: members(...rows),
});
const mine = (splits: SplitForBalance[]) => Object.fromEntries(balances(splits, "me", NOW));

describe("balances", () => {
  it("is empty without splits", () => {
    expect(mine([])).toEqual({});
  });

  it("shows what a friend owes me and what I owe", () => {
    expect(mine([split([["me", 20, 10], ["A", 0, 10]])])).toEqual({ A: { USD: 10 } });
    expect(mine([split([["me", 0, 10], ["A", 20, 10]])])).toEqual({ A: { USD: -10 } });
    expect(mine([split([["me", 30, 10], ["A", 0, 10], ["B", 0, 10]])])).toEqual({ A: { USD: 10 }, B: { USD: 10 } });
  });

  it("cancels opposite debts with the same friend", () => {
    expect(mine([
      split([["me", 20, 10], ["A", 0, 10]]),
      split([["me", 0, 10], ["A", 20, 10]]),
    ])).toEqual({ A: {} });
  });

  it("keeps other people's debts out of mine", () => {
    // A and B settle between themselves; I only wrote it down.
    expect(mine([
      split([["A", 0, 3000], ["B", 6000, 3000]]),
      split([["me", 3000, 0], ["B", 0, 3000]]),
    ])).toEqual({ A: {}, B: { USD: 3000 } });
  });

  it("doesn't turn sharing a bill into a debt between the two who shared", () => {
    // Mama pays twice for me and a friend, then I cover Mama.
    expect(mine([
      split([["me", 0, 100], ["Friend", 0, 100], ["Mama", 200, 0]]),
      split([["me", 0, 300], ["Friend", 0, 300], ["Mama", 600, 0]]),
      split([["me", 1000, 200], ["Mama", 0, 800]]),
    ])).toEqual({ Friend: {}, Mama: { USD: 400 } });
  });

  it("never pairs people from unrelated groups", () => {
    expect(mine([
      split([["me", 6000, 0], ["C", 0, 6000]]),
      split([["A", 0, 6000], ["B", 6000, 0]]),
    ])).toEqual({ A: {}, B: {}, C: { USD: 6000 } });
  });

  it("ignores splits planned for later", () => {
    expect(mine([
      split([["me", 20, 10], ["A", 0, 10]]),
      split([["me", 30, 10], ["B", 0, 20]], "USD", NOW + 86_400),
    ])).toEqual({ A: { USD: 10 } });
  });

  it("keeps currencies apart", () => {
    expect(mine([
      split([["me", 1000, 0], ["A", 0, 1000]], "EUR"),
      split([["me", 500, 0], ["A", 0, 500]], "USD"),
      split([["me", 0, 700], ["A", 700, 0]], "RSD"),
    ])).toEqual({ A: { EUR: 1000, USD: 500, RSD: -700 } });
  });

  it("looks the same from both sides, and all debts add up to zero", () => {
    const random = seeded(11);
    const ids = ["a", "b", "c", "d", "e"];
    for (let round = 0; round < 300; round++) {
      const splits = Array.from({ length: 4 }, () => {
        const people = ids.filter(() => random() < 0.7);
        if (people.length < 2) people.push(...ids.slice(0, 2).filter((id) => !people.includes(id)));
        const total = 1 + Math.floor(random() * 10_000);
        const cut = (n: number) => {
          let left = total;
          return Array.from({ length: n }, (_, i) => {
            const part = i === n - 1 ? left : Math.floor(random() * (left + 1));
            left -= part;
            return part;
          });
        };
        const paid = cut(people.length);
        const owed = cut(people.length).reverse();
        return split(people.map((id, i) => [id, paid[i]!, owed[i]!]));
      });
      const views = new Map(ids.map((id) => [id, balances(splits, id, NOW)]));
      let everything = 0;
      for (const a of ids) {
        for (const b of ids) {
          if (a === b) continue;
          const ab = views.get(a)!.get(b)?.USD ?? 0;
          const ba = views.get(b)!.get(a)?.USD ?? 0;
          expect(ab + ba).toBe(0);
          everything += ab;
        }
        const own = splits.reduce((acc, s) => {
          const me = s.members.find((m) => m.id === a);
          return acc + (me ? me.paid - me.owed : 0);
        }, 0);
        const total = [...views.get(a)!.values()].reduce((acc, sums) => acc + (sums.USD ?? 0), 0);
        expect(total).toBe(own);
      }
      expect(everything).toBe(0);
    }
  });
});

describe("balances by group", () => {
  let days = 0;
  /** An expense or a payment of a day after the ones before it; without a group, outside of all of them. */
  const thing = (kind: "expense" | "payback", rows: [string, number, number][], group?: string | null, currency = "USD"): SplitOfGroup => {
    days += 1;
    return { id: `s${String(days).padStart(4, "0")}`, kind, group, ...split(rows, currency, NOW - (10_000 - days) * 86_400) };
  };
  /** Someone paid it all, for the other one. */
  const owes = (person: string, amount: number, group?: string | null) => thing("expense", [["me", amount, 0], [person, 0, amount]], group);
  const iOwe = (person: string, amount: number, group?: string | null) => thing("expense", [["me", 0, amount], [person, amount, 0]], group);
  const paysMe = (person: string, amount: number, group?: string | null) => thing("payback", [[person, amount, 0], ["me", 0, amount]], group);
  const iPay = (person: string, amount: number, group?: string | null) => thing("payback", [["me", amount, 0], [person, 0, amount]], group);
  const parts = (...splits: SplitOfGroup[]) =>
    Object.fromEntries([...groupBalances(splits, "me", NOW)].map(([group, people]) => [group || "outside", Object.fromEntries([...people].map(([id, sums]) => [id, sums.USD]))]));

  it("keep what belongs to a group in it, and the rest outside", () => {
    expect(parts()).toEqual({});
    expect(parts(owes("A", 50, "trip"), owes("B", 20, "trip"), iOwe("A", 5, "flat"), owes("A", 7), owes("B", 1, null)))
      .toEqual({ trip: { A: 50, B: 20 }, flat: { A: -5 }, outside: { A: 7, B: 1 } });
    // Money handed over in a group pays what is owed there.
    expect(parts(owes("A", 50, "trip"), owes("A", 7), paysMe("A", 50, "trip"))).toEqual({ outside: { A: 7 } });
    expect(parts(owes("A", 50, "trip"), owes("A", 7), paysMe("A", 30, "trip"))).toEqual({ trip: { A: 20 }, outside: { A: 7 } });
    // What is more than that pays what else is open between the two, and only what is left of it is ahead in the group.
    expect(parts(owes("A", 50, "trip"), owes("A", 7), paysMe("A", 60, "trip"))).toEqual({ trip: { A: -3 } });
    expect(parts(owes("A", 50, "trip"), paysMe("A", 60, "trip"))).toEqual({ trip: { A: -10 } });
  });

  it("add up the same for two people who have the same splits in different groups", () => {
    // One of the two keeps a group that the other one has not come into: one has their splits in it, the other one outside of any.
    const theirs = (group: string | undefined) => parts(owes("A", 50, group), owes("A", 30, group), paysMe("A", 80, "flat"));
    expect(theirs("flat")).toEqual({});
    // Handed over in the group, where nothing is owed for this one: it pays what is open outside.
    expect(theirs(undefined)).toEqual({});
    expect(parts(owes("A", 50), owes("A", 30, "trip"), paysMe("A", 60, "flat"))).toEqual({ trip: { A: 20 } });
    // And where nothing is open at all, it is ahead in the group it was handed over in.
    expect(parts(paysMe("A", 60, "flat"))).toEqual({ flat: { A: -60 } });
  });

  it("are all even once a friend has paid everything at once", () => {
    expect(parts(owes("A", 50, "trip"), owes("A", 30, "flat"), owes("A", 7), paysMe("A", 87))).toEqual({});
    // Also where each owes the other in another group: only what was left of it on the whole was handed over.
    expect(parts(owes("A", 50, "trip"), iOwe("A", 20, "flat"), paysMe("A", 30))).toEqual({});
    expect(parts(owes("A", 50, "trip"), iOwe("A", 80, "flat"), iPay("A", 30))).toEqual({});
    // What comes after it is owed where it belongs.
    expect(parts(owes("A", 50, "trip"), iOwe("A", 20, "flat"), paysMe("A", 30), iOwe("A", 4, "trip"))).toEqual({ trip: { A: -4 } });
    // Others in the same group still owe what they did.
    expect(parts(owes("A", 50, "trip"), owes("B", 20, "trip"), paysMe("A", 50))).toEqual({ trip: { B: 20 } });
  });

  it("have a part of a debt paid where it has been open the longest", () => {
    expect(parts(owes("A", 50, "trip"), owes("A", 30, "flat"), paysMe("A", 60))).toEqual({ flat: { A: 20 } });
    expect(parts(owes("A", 7), owes("A", 50, "trip"), paysMe("A", 10))).toEqual({ trip: { A: 47 } });
    // The other way round in another group stays as it is, as long as the two aren't even.
    expect(parts(owes("A", 50, "trip"), iOwe("A", 20, "flat"), paysMe("A", 10))).toEqual({ trip: { A: 40 }, flat: { A: -20 } });
    // Money that goes against the debt on the whole pays what is owed that way first.
    expect(parts(owes("A", 50, "trip"), iOwe("A", 20, "flat"), iPay("A", 15))).toEqual({ trip: { A: 50 }, flat: { A: -5 } });
  });

  it("have what was paid ahead outside, for what comes to be owed after it", () => {
    expect(parts(paysMe("A", 100))).toEqual({ outside: { A: -100 } });
    expect(parts(paysMe("A", 100), owes("A", 30, "trip"))).toEqual({ outside: { A: -70 } });
    expect(parts(paysMe("A", 100), owes("A", 30, "trip"), owes("A", 90, "flat"))).toEqual({ flat: { A: 20 } });
    expect(parts(owes("A", 50, "trip"), iOwe("A", 20, "flat"), paysMe("A", 40))).toEqual({ outside: { A: -10 } });
    // It doesn't pay what the other one owes by it.
    expect(parts(paysMe("A", 100), iOwe("A", 30, "trip"))).toEqual({ outside: { A: -100 }, trip: { A: -30 } });
    // Money that goes back in a group is some of it handed back.
    expect(parts(paysMe("A", 100), iPay("A", 30, "trip"))).toEqual({ outside: { A: -70 } });
  });

  it("go by the day a thing happened on, not by when it was written down, and leave out what is planned", () => {
    const [dinner, all, late] = [owes("A", 50, "trip"), paysMe("A", 50), owes("A", 20, "trip")];
    expect(parts(late, all, dinner)).toEqual({ trip: { A: 20 } });
    expect(parts({ ...owes("A", 50, "trip"), date: NOW + 60 })).toEqual({});
  });

  it("add up to the balance with each person, and are the same from the other side", () => {
    const random = seeded(23);
    const ids = ["me", "A", "B", "C"];
    const groups = ["trip", "flat", "office", null, undefined];
    const one = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
    for (let round = 0; round < 400; round++) {
      const splits = Array.from({ length: 1 + Math.floor(random() * 14) }, (): SplitOfGroup => {
        const amount = 1 + Math.floor(random() * 60);
        const from = one(ids);
        const to = one(ids.filter((id) => id !== from));
        if (random() < 0.4) return thing("payback", [[from, amount, 0], [to, 0, amount]], one(groups), one(["USD", "EUR"]));
        const people = [from, ...ids.filter((id) => id !== from && random() < 0.6)];
        return thing("expense", people.map((id, i) => [id, i === 0 ? amount * people.length : 0, amount]), one(groups), one(["USD", "EUR"]));
      });
      const whole = balances(splits, "me", NOW);
      const mine = groupBalances(splits, "me", NOW);
      const sums = new Map(ids.slice(1).map((id) => [id, [...mine.values()].reduce((all, people) => addSums(all, people.get(id) ?? {}), {})]));
      for (const [id, sum] of sums) expect(sum).toEqual(whole.get(id) ?? {});
      for (const id of ids.slice(1)) {
        const theirs = groupBalances(splits, id, NOW);
        for (const group of new Set([...mine.keys(), ...theirs.keys()])) {
          expect(addSums(mine.get(group)?.get(id) ?? {}, theirs.get(group)?.get("me") ?? {})).toEqual({});
        }
      }
      // Nothing is listed for nothing.
      for (const people of mine.values()) for (const sum of people.values()) expect(Object.values(sum).every((amount) => amount !== 0) && Object.keys(sum).length > 0).toBe(true);
    }
    expect(NO_GROUP).toBe("");
  });
});

describe("transfers", () => {
  it("settles one bill with as few transfers as the amounts allow", () => {
    expect(transfers(members(["a", 60, 0], ["b", 40, 0], ["c", 0, 50], ["d", 0, 50]))).toEqual([
      { from: "c", to: "a", amount: 50 },
      { from: "d", to: "b", amount: 40 },
      { from: "d", to: "a", amount: 10 },
    ]);
  });

  it("breaks ties by id, so everyone sees the same pairs", () => {
    const people = members(["x", 10, 0], ["b", 10, 0], ["a", 0, 10], ["y", 0, 10]);
    const expected = [{ from: "a", to: "b", amount: 10 }, { from: "y", to: "x", amount: 10 }];
    expect(transfers(people)).toEqual(expected);
    expect(transfers([...people].reverse())).toEqual(expected);
  });

  it("does not change its input", () => {
    const people = members(["a", 10, 0], ["b", 0, 10]);
    transfers(people);
    expect(people).toEqual(members(["a", 10, 0], ["b", 0, 10]));
  });
});

describe("between", () => {
  const dinner = members(["me", 0, 100], ["Friend", 0, 100], ["Mama", 200, 0]);
  it("is what moved between two people in one split", () => {
    expect(between(dinner, "me", "Mama")).toBe(-100);
    expect(between(dinner, "Mama", "me")).toBe(100);
    expect(between(dinner, "me", "Friend")).toBe(0);
  });
});

describe("position", () => {
  it("tells apart lending, borrowing, being even and not taking part", () => {
    expect(position(members(["me", 20, 10], ["A", 0, 10]), "me")).toEqual({ kind: "lent", amount: 10 });
    expect(position(members(["me", 0, 10], ["A", 20, 10]), "me")).toEqual({ kind: "borrowed", amount: 10 });
    expect(position(members(["me", 5, 5], ["A", 5, 5]), "me")).toEqual({ kind: "even" });
    expect(position(members(["me", 0, 0], ["A", 5, 5]), "me")).toEqual({ kind: "none" });
    expect(position(members(["A", 20, 10], ["B", 0, 10]), "me")).toEqual({ kind: "none" });
  });
});

describe("inCurrency", () => {
  const rates = { base: "USD", updatedAt: 0, rates: { EUR: 0.8, RSD: 100, JPY: 150 } };

  it("adds up several currencies in one", () => {
    expect(inCurrency({ EUR: 800, USD: 500 }, "USD", rates)).toEqual({ amount: 1500, missing: [] });
    expect(inCurrency({ JPY: 150, USD: 100 }, "EUR", rates)).toEqual({ amount: 160, missing: [] });
  });

  it("names a currency without a rate instead of adding a wrong number", () => {
    expect(inCurrency({ EUR: 800, XYZ: 5000 }, "USD", rates)).toEqual({ amount: 1000, missing: ["XYZ"] });
    expect(inCurrency({ EUR: 800 }, "USD", null)).toEqual({ amount: 0, missing: ["EUR"] });
    expect(inCurrency({ EUR: 800 }, "EUR", null)).toEqual({ amount: 800, missing: [] });
  });
});

describe("addSums", () => {
  it("adds by currency and drops what cancels out", () => {
    expect(addSums({ EUR: 5, USD: 1 }, { EUR: -5, RSD: 2 })).toEqual({ USD: 1, RSD: 2 });
  });
});
