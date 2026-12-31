// A split that waits for its people to say what they had (split.ts,
// `Waiting`): nobody owes anybody while it does, one person's word never
// takes away another's, and once all is said it is the split one hand
// would have made of the same receipt.

import { describe, expect, it } from "vitest";
import {
  type LineKind, type Member, type SplitLine,
  checkSplit, claimed, itemShares, settledBy, sharesByItems, transfers, unsettled,
} from "../src/index.ts";
import { seeded } from "./random.ts";

const line = (id: string, amount: number, assignees: string[] = [], kind: LineKind = "item", more: Partial<SplitLine> = {}): SplitLine => ({
  id, name: id, amount, kind, assignees, ...more,
});
const paid = (by: string, total: number, others: string[]): Member[] => [{ id: by, paid: total, owed: 0 }, ...others.map((id) => ({ id, paid: 0, owed: 0 }))];
const had = (lines: readonly SplitLine[]) => Object.fromEntries(lines.map((each) => [each.id, [...each.assignees].sort()]));

describe("while it waits", () => {
  it("is a sound split in which nobody owes anybody: what each paid is their own", () => {
    const members = unsettled(paid("ann", 4500, ["bob", "cy"]));
    expect(members).toEqual([{ id: "ann", paid: 4500, owed: 4500 }, { id: "bob", paid: 0, owed: 0 }, { id: "cy", paid: 0, owed: 0 }]);
    expect(checkSplit("expense", 4500, members)).toBeNull();
    expect(transfers(members)).toEqual([]);
  });

  it("is that with several payers as well", () => {
    const members = unsettled([{ id: "ann", paid: 3000, owed: 0 }, { id: "bob", paid: 1500, owed: 0 }, { id: "cy", paid: 0, owed: 0 }]);
    expect(checkSplit("expense", 4500, members)).toBeNull();
    expect(transfers(members)).toEqual([]);
  });
});

describe("one person's word", () => {
  const receipt = [line("pizza", 2000, ["ann"]), line("beer", 1000), line("salad", 900, ["ann", "bob"]), line("service", 390, [], "fee")];

  it("gives them the items they name and takes the others from them: nobody else's change", () => {
    const next = claimed(receipt, "bob", new Set(["beer", "pizza"]));
    expect(had(next)).toEqual({ pizza: ["ann", "bob"], beer: ["bob"], salad: ["ann"], service: [] });
  });

  it("is the same said twice, and in whatever order two people say theirs", () => {
    const bob = new Set(["beer", "salad"]);
    const cy = new Set(["beer"]);
    const once = claimed(receipt, "bob", bob);
    expect(claimed(once, "bob", bob)).toEqual(once);
    expect(had(claimed(claimed(receipt, "bob", bob), "cy", cy))).toEqual(had(claimed(claimed(receipt, "cy", cy), "bob", bob)));
  });

  it("leaves a fee, a tip and a discount as they are, also one that is shared between people named", () => {
    const lines = [line("pizza", 2000, ["ann"]), line("tip", 300, ["ann", "bob"], "tip"), line("off", -200, [], "discount")];
    const next = claimed(lines, "bob", new Set(["pizza", "tip", "off"]));
    expect(had(next)).toEqual({ pizza: ["ann", "bob"], tip: ["ann", "bob"], off: [] });
  });

  it("joins a line shared by parts with one part, and leaves the others their proportions when it goes", () => {
    const beers = line("beers", 900, ["ann", "bob"], "item", { weights: { unit: "parts", of: { ann: 2, bob: 1 } } });
    const joined = claimed([beers], "cy", new Set(["beers"]))[0]!;
    expect(joined.weights).toEqual({ unit: "parts", of: { ann: 2, bob: 1, cy: 1 } });
    const left = claimed([joined], "bob", new Set())[0]!;
    expect(left.assignees).toEqual(["ann", "cy"]);
    expect(left.weights).toEqual({ unit: "parts", of: { ann: 2, cy: 1 } });
  });

  it("makes a line shared by percent an equal one again when someone joins: the percents were typed for other people", () => {
    const cake = line("cake", 1000, ["ann", "bob"], "item", { weights: { unit: "percent", of: { ann: 7000, bob: 3000 } } });
    const joined = claimed([cake], "cy", new Set(["cake"]))[0]!;
    expect(joined.assignees).toEqual(["ann", "bob", "cy"]);
    expect(joined.weights).toBeUndefined();
  });

  it("may leave an item with nobody: then it is nobody's, and waits", () => {
    const next = claimed([line("pizza", 2000, ["bob"])], "bob", new Set());
    expect(had(next)).toEqual({ pizza: [] });
  });
});

describe("once all is said", () => {
  it("is what one hand would have made of the receipt: the shares by its items, a fee along with them", () => {
    const lines = [line("pizza", 2000, ["ann"]), line("beer", 1000, ["bob"]), line("salad", 900, ["ann", "bob"]), line("service", 390, [], "fee")];
    const members = unsettled(paid("ann", 4290, ["bob"]));
    const done = settledBy(lines, members, 4290)!;
    expect(done).toEqual([{ id: "ann", paid: 4290, owed: 2695 }, { id: "bob", paid: 0, owed: 1595 }]);
    expect(checkSplit("expense", 4290, done)).toBeNull();
    expect(transfers(done)).toEqual([{ from: "bob", to: "ann", amount: 1595 }]);
  });

  it("goes on waiting while an item is nobody's, and with a receipt that has no items at all", () => {
    const members = unsettled(paid("ann", 3000, ["bob"]));
    expect(settledBy([line("pizza", 2000, ["ann"]), line("beer", 1000)], members, 3000)).toBeNull();
    expect(settledBy([line("service", 3000, [], "fee")], members, 3000)).toBeNull();
    expect(settledBy([], members, 3000)).toBeNull();
  });

  it("gives someone who only paid no share, and someone who had nothing none either", () => {
    const lines = [line("pizza", 2000, ["bob"]), line("beer", 1000, ["bob"])];
    const done = settledBy(lines, unsettled(paid("ann", 3000, ["bob", "cy"])), 3000)!;
    expect(done).toEqual([{ id: "ann", paid: 3000, owed: 0 }, { id: "bob", paid: 0, owed: 3000 }, { id: "cy", paid: 0, owed: 0 }]);
  });

  it("goes on waiting where a share would be less than nothing: a discount of one person bigger than what they had", () => {
    const lines = [line("pizza", 2000, ["ann"]), line("gum", 100, ["bob"]), line("off", -600, ["bob"], "discount")];
    expect(Object.fromEntries(itemShares(lines, ["ann", "bob"]))).toEqual({ ann: 2000, bob: -500 });
    expect(settledBy(lines, unsettled(paid("ann", 1500, ["bob"])), 1500)).toBeNull();
  });

  it("shares a total that the lines don't come to in the proportion of what everyone had", () => {
    // The receipt says 31.00, its lines come to 30.00: the difference is everyone's, by what they had.
    const lines = [line("pizza", 2000, ["ann"]), line("beer", 1000, ["bob"])];
    expect(Object.fromEntries(sharesByItems(lines, ["ann", "bob"], 3000))).toEqual({ ann: 2000, bob: 1000 });
    expect(Object.fromEntries(sharesByItems(lines, ["ann", "bob"], 3100))).toEqual({ ann: 2067, bob: 1033 });
    expect(settledBy(lines, unsettled(paid("ann", 3100, ["bob"])), 3100)).toEqual([{ id: "ann", paid: 3100, owed: 2067 }, { id: "bob", paid: 0, owed: 1033 }]);
  });

  it("goes on waiting where nothing can be shared out: items that cost nothing under a total that is something", () => {
    const lines = [line("water", 0, ["ann"]), line("bread", 0, ["bob"])];
    expect(settledBy(lines, unsettled(paid("ann", 500, ["bob"])), 500)).toBeNull();
  });

  it("always comes to the total, whoever said what and in which order", () => {
    const random = seeded(352);
    const people = ["ann", "bob", "cy", "dee"];
    for (let round = 0; round < 300; round++) {
      const count = 1 + Math.floor(random() * 12);
      let lines: SplitLine[] = Array.from({ length: count }, (_, i) => line(`i${i}`, 1 + Math.floor(random() * 5000)));
      if (random() < 0.5) lines.push(line("fee", Math.floor(random() * 900), [], "fee"));
      if (random() < 0.3) lines.push(line("off", -Math.floor(random() * 300), [], "discount"));
      const total = lines.reduce((sum, each) => sum + each.amount, 0);
      if (total <= 0) continue;
      const members = unsettled(paid("ann", total, people.slice(1)));
      const order = [...people].sort(() => random() - 0.5);
      for (const person of order) {
        const mine = new Set(lines.filter((each) => each.kind === "item" && random() < 0.45).map((each) => each.id));
        lines = claimed(lines, person, mine);
      }
      const done = settledBy(lines, members, total);
      const open = lines.some((each) => each.kind === "item" && each.assignees.length === 0);
      if (open) {
        expect(done).toBeNull();
        continue;
      }
      // A discount may leave someone with less than nothing: only then does it go on waiting with everything handed out.
      const less = [...itemShares(lines, people).values()].some((share) => share < 0);
      expect(done === null).toBe(less);
      if (done) expect(checkSplit("expense", total, done)).toBeNull();
    }
  });
});
