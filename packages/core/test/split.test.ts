import { describe, expect, it } from "vitest";
import {
  type LineKind, type Member, type SplitLine,
  breakdown, checkSplit, claimants, equalShares, itemShares, linesTotal, stableId, unassigned,
} from "../src/index.ts";
import { seeded } from "./random.ts";

let next = 0;
const line = (name: string, amount: number, assignees: string[] = [], kind: LineKind = "item"): SplitLine => ({
  id: `l${next++}`, name, amount, kind, assignees,
});
const shares = (lines: SplitLine[], ids: string[]) => Object.fromEntries(itemShares(lines, ids));

describe("equalShares", () => {
  it("keeps the order and the total", () => {
    expect([...equalShares(1000, ["a", "b", "c"])]).toEqual([["a", 334], ["b", 333], ["c", 333]]);
  });
});

describe("itemShares", () => {
  it("gives an item to the one who had it", () => {
    expect(shares([line("Pizza", 2000, ["alice"]), line("Beer", 1000, ["bob"])], ["alice", "bob"]))
      .toEqual({ alice: 2000, bob: 1000 });
  });

  it("shares an item equally between those who had it", () => {
    expect(shares([line("Cheese plate", 3000, ["alice", "bob"])], ["alice", "bob", "carol"]))
      .toEqual({ alice: 1500, bob: 1500, carol: 0 });
  });

  it("leaves an item nobody took out of everyone's share", () => {
    expect(shares([line("Pizza", 2000, ["alice"]), line("Stray dessert", 800)], ["alice", "bob"]))
      .toEqual({ alice: 2000, bob: 0 });
  });

  it("ignores people who left the split", () => {
    expect(shares([line("Pizza", 3000, ["alice", "ghost"])], ["alice", "bob"])).toEqual({ alice: 3000, bob: 0 });
  });

  it("spreads a fee in proportion to what each had", () => {
    expect(shares(
      [line("Pizza", 2000, ["alice"]), line("Beer", 1000, ["bob"]), line("Service fee", 300, [], "fee")],
      ["alice", "bob"],
    )).toEqual({ alice: 2200, bob: 1100 });
  });

  it("spreads a tip and a discount the same way", () => {
    const items = [line("Burger", 1500, ["alice"]), line("Salad", 1000, ["bob"])];
    expect(shares([...items, line("Tip", 500, [], "tip")], ["alice", "bob"])).toEqual({ alice: 1800, bob: 1200 });
    expect(shares(
      [line("Pizza", 2000, ["alice"]), line("Beer", 1000, ["bob"]), line("Discount", -300, [], "discount")],
      ["alice", "bob"],
    )).toEqual({ alice: 1800, bob: 900 });
  });

  it("charges no fee to someone who had nothing", () => {
    expect(shares(
      [line("Pizza", 2000, ["alice"]), line("Beer", 1000, ["bob"]), line("Service fee", 300, [], "fee")],
      ["alice", "bob", "carol"],
    )).toEqual({ alice: 2200, bob: 1100, carol: 0 });
  });

  it("handles empty input", () => {
    expect(shares([line("Pizza", 2000, ["alice"])], [])).toEqual({});
    expect(shares([], ["alice", "bob"])).toEqual({ alice: 0, bob: 0 });
    expect(shares([line("Tip", 200, [], "tip")], ["alice", "bob"])).toEqual({ alice: 0, bob: 0 });
  });

  it("splits a shared item into whole cents", () => {
    expect(shares([line("Nachos", 1000, ["alice", "bob", "carol"])], ["alice", "bob", "carol"]))
      .toEqual({ alice: 334, bob: 333, carol: 333 });
  });

  it("covers the whole receipt, whatever is on it", () => {
    const random = seeded(7);
    const ids = ["alice", "bob", "carol", "dan"];
    for (let round = 0; round < 500; round++) {
      const lines = Array.from({ length: 1 + Math.floor(random() * 12) }, () => {
        const people = ids.filter(() => random() < 0.5);
        return line("x", 1 + Math.floor(random() * 5000), people.length ? people : ["alice"]);
      });
      lines.push(line("Fee", Math.floor(random() * 900), [], "fee"));
      lines.push(line("Tip", Math.floor(random() * 900), [], "tip"));
      lines.push(line("Off", -Math.floor(random() * 400), [], "discount"));
      const total = [...itemShares(lines, ids).values()].reduce((a, b) => a + b, 0);
      expect(total).toBe(linesTotal(lines));
    }
  });

  it("doesn't depend on the order people were picked in", () => {
    const lines = [line("A", 1001, ["alice"]), line("B", 1001, ["bob"]), line("Fee", 101, [], "fee")];
    expect(shares(lines, ["alice", "bob"])).toEqual(shares(lines, ["bob", "alice"]));
  });
});

describe("breakdown", () => {
  const lines = [
    line("Pizza", 1850, ["alice", "bob", "carol"]),
    line("Pasta", 1499, ["bob"]),
    line("Wine", 2210, ["alice", "bob"]),
    line("Тариф за сервис", 555, [], "fee"),
    line("Tips", 444, [], "tip"),
    line("Discount", -333, [], "discount"),
  ];

  it("adds up to each person's share, row by row", () => {
    const people = ["alice", "bob", "carol"];
    const totals = itemShares(lines, people);
    for (const [id, member] of breakdown(lines, people)) {
      const rows = [...member.items, ...member.charges].reduce((acc, row) => acc + row.amount, 0);
      expect(rows).toBe(member.total);
      expect(member.total).toBe(totals.get(id));
    }
  });

  it("names a charge as the receipt does, and leaves it open when lines were added up", () => {
    const alice = breakdown(lines, ["alice", "bob", "carol"]).get("alice")!;
    expect(alice.charges.map((c) => [c.kind, c.name])).toEqual([
      ["fee", "Тариф за сервис"], ["tip", "Tips"], ["discount", "Discount"],
    ]);
    const two = [...lines, line("Delivery", 200, [], "fee")];
    expect(breakdown(two, ["alice", "bob"]).get("bob")!.charges[0]).toMatchObject({ kind: "fee", name: null });
  });

  it("has only items when there are no charges", () => {
    const bob = breakdown([line("Beer", 900, ["bob"])], ["alice", "bob"]).get("bob")!;
    expect(bob.charges).toEqual([]);
    expect(bob.items.map((slice) => slice.amount)).toEqual([900]);
  });
});

describe("claimants and unassigned", () => {
  it("lists who shares an item, in assignment order", () => {
    expect(claimants(line("Nachos", 1000, ["bob", "alice", "ghost"]), ["alice", "bob"]))
      .toEqual([{ id: "bob", amount: 500 }, { id: "alice", amount: 500 }]);
  });

  it("finds items without an owner among the current people", () => {
    const orphan = line("Tea", 300, ["ghost"]);
    const free = line("Cake", 400);
    expect(unassigned([orphan, free, line("Pie", 500, ["bob"]), line("Tip", 100, [], "tip")], ["alice", "bob"]))
      .toEqual([orphan, free]);
  });
});

describe("checkSplit", () => {
  const member = (id: string, paid: number, owed: number): Member => ({ id, paid, owed });

  it("accepts a split whose columns add up", () => {
    expect(checkSplit("expense", 3000, [member("a", 3000, 1000), member("b", 0, 2000)])).toBeNull();
    expect(checkSplit("payback", 500, [member("a", 500, 0), member("b", 0, 500)])).toBeNull();
  });

  it("says what is wrong", () => {
    expect(checkSplit("expense", 3000, [])).toBe("no_people");
    expect(checkSplit("expense", 3000, [member("a", 3000, 0), member("a", 0, 3000)])).toBe("duplicate_person");
    expect(checkSplit("expense", 0, [member("a", 0, 0)])).toBe("bad_amount");
    expect(checkSplit("expense", 10.5, [member("a", 10.5, 10.5)])).toBe("bad_amount");
    expect(checkSplit("expense", 100, [member("a", 200, 100), member("b", -100, 0)])).toBe("bad_amount");
    expect(checkSplit("expense", 3000, [member("a", 2999, 3000)])).toBe("paid_mismatch");
    expect(checkSplit("expense", 3000, [member("a", 3000, 2999)])).toBe("owed_mismatch");
    expect(checkSplit("payback", 500, [member("a", 500, 500)])).toBe("bad_payback");
    expect(checkSplit("payback", 500, [member("a", 500, 0), member("b", 0, 300), member("c", 0, 200)])).toBe("bad_payback");
  });
});

describe("an id made from parts", () => {
  it("is the same for the same parts and fits where ids go", () => {
    const id = stableId("w", "split001", "pAbc", "u1");
    expect(id).toBe(stableId("w", "split001", "pAbc", "u1"));
    expect(id).toMatch(/^w[0-9a-z]{22}$/);
  });

  it("differs when any part does, or when they are cut differently", () => {
    const ids = [
      stableId("w", "split001", "pAbc", "u1"), stableId("w", "split002", "pAbc", "u1"), stableId("w", "split001", "pAbd", "u1"),
      stableId("w", "split001", "pAbc", "u2"), stableId("w", "split001p", "Abc", "u1"), stableId("w", "split001", "pAbcu1"),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
