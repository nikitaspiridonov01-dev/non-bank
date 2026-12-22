import { describe, expect, it } from "vitest";
import {
  type Member, type SplitForBalance,
  addSums, balances, between, inCurrency, position, transfers,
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
