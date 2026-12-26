import { describe, expect, it } from "vitest";
import {
  type LineKind, type Member, type SplitLine,
  assign, breakdown, checkSplit, claimants, equalShares, isLinePercent, itemShares, keepPeople, linesTotal, percentAmount, percentBase, percentFor, settled, sharing,
  stableId,
  tidyLine, unassigned, weightsFit, withHonestPercents,
} from "../src/index.ts";
import { MAX_TIME, TIME_UNITS, isTimeUnit, mostOf } from "../src/split.ts";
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

describe("a line shared unevenly", () => {
  const parts = (of: Record<string, number>) => ({ unit: "parts" as const, of });
  const percent = (of: Record<string, number>) => ({ unit: "percent" as const, of });
  const people = ["alice", "bob", "carol"];

  it("goes by parts: three bottles, two of them for one person", () => {
    const milk = { ...line("Milk", 387, ["alice", "bob"]), weights: parts({ alice: 2, bob: 1 }), quantity: 3 };
    expect(claimants(milk, people)).toEqual([{ id: "alice", amount: 258 }, { id: "bob", amount: 129 }]);
    expect(shares([milk], people)).toEqual({ alice: 258, bob: 129, carol: 0 });
  });

  it("goes by percent, to the cent", () => {
    const cake = { ...line("Cake", 1001, ["bob", "alice"]), weights: percent({ alice: 3000, bob: 7000 }) };
    expect(claimants(cake, people)).toEqual([{ id: "bob", amount: 701 }, { id: "alice", amount: 300 }]);
    expect(claimants(cake, people).reduce((sum, part) => sum + part.amount, 0)).toBe(1001);
  });

  it("is shared equally when the weights don't say something for everyone", () => {
    const cake = { ...line("Cake", 1000, ["alice", "bob"]), weights: parts({ alice: 3 }) };
    expect(claimants(cake, people).map((part) => part.amount)).toEqual([500, 500]);
    const zero = { ...line("Cake", 1000, ["alice", "bob"]), weights: parts({ alice: 3, bob: 0 }) };
    expect(claimants(zero, people).map((part) => part.amount)).toEqual([500, 500]);
    const half = { ...line("Cake", 1000, ["alice", "bob"]), weights: parts({ alice: 1.5, bob: 1 }) };
    expect(claimants(half, people).map((part) => part.amount)).toEqual([500, 500]);
  });

  it("is all of one person's when the others have left, whatever the weights were", () => {
    const cake = { ...line("Cake", 1000, ["alice", "ghost"]), weights: percent({ alice: 3000, ghost: 7000 }) };
    expect(claimants(cake, people)).toEqual([{ id: "alice", amount: 1000 }]);
  });

  it("is as it was for a line without weights, cent for cent", () => {
    const nachos = line("Nachos", 1000, ["bob", "alice", "carol"]);
    expect(claimants(nachos, people).map((part) => part.amount)).toEqual([334, 333, 333]);
    // Someone named twice has two shares of a line shared equally, and one weight of a line with weights.
    expect(claimants(line("Nachos", 900, ["bob", "bob", "alice"]), people).map((part) => [part.id, part.amount])).toEqual([["bob", 300], ["bob", 300], ["alice", 300]]);
    expect(claimants({ ...line("Nachos", 900, ["bob", "bob", "alice"]), weights: parts({ bob: 2, alice: 1 }) }, people))
      .toEqual([{ id: "bob", amount: 600 }, { id: "alice", amount: 300 }]);
  });

  it("says how it is shared: who, how much of it, and what that comes to", () => {
    expect(sharing(line("Nachos", 1000, ["bob", "alice"]), people)).toEqual({
      unit: "equal", whole: 2, parts: [{ id: "alice", amount: 500, weight: 1 }, { id: "bob", amount: 500, weight: 1 }],
    });
    expect(sharing({ ...line("Milk", 387, ["bob", "alice"]), weights: parts({ alice: 2, bob: 1 }) }, people)).toEqual({
      unit: "parts", whole: 3, parts: [{ id: "alice", amount: 258, weight: 2 }, { id: "bob", amount: 129, weight: 1 }],
    });
    expect(sharing({ ...line("Cake", 1000, ["alice", "bob"]), weights: percent({ alice: 3000, bob: 7000 }) }, people)).toMatchObject({ unit: "percent", whole: 10_000 });
    expect(sharing(line("Tea", 300), people)).toEqual({ unit: "equal", whole: 0, parts: [] });
  });
});

describe("a fee, a tip or a discount shared between the people named for it", () => {
  const people = ["alice", "bob", "carol"];
  const items = [line("Pizza", 3000, ["alice"]), line("Pasta", 1000, ["bob"]), line("Soup", 1000, ["carol"])];

  it("follows the items when nobody is named, as it always did", () => {
    const lines = [...items, line("Tip", 500, [], "tip")];
    expect(shares(lines, people)).toEqual({ alice: 3300, bob: 1100, carol: 1100 });
    expect(sharing(lines[3]!, people, lines)).toEqual({
      unit: "items", whole: 5000,
      parts: [{ id: "alice", amount: 300, weight: 3000 }, { id: "bob", amount: 100, weight: 1000 }, { id: "carol", amount: 100, weight: 1000 }],
    });
  });

  it("is shared equally between two of three, whatever they had", () => {
    const lines = [...items, line("Tip", 500, ["alice", "bob"], "tip")];
    expect(shares(lines, people)).toEqual({ alice: 3250, bob: 1250, carol: 1000 });
    const alice = breakdown(lines, people).get("alice")!;
    expect(alice.charges).toEqual([{ kind: "tip", name: "Tip", amount: 250, line: lines[3] }]);
    expect(breakdown(lines, people).get("carol")!.charges).toEqual([]);
  });

  it("can be a discount in halves, or in parts", () => {
    const halves = [...items, line("Discount", -501, ["alice", "bob"], "discount")];
    expect(shares(halves, people)).toEqual({ alice: 2749, bob: 750, carol: 1000 });
    const uneven = [...items, { ...line("Discount", -600, ["alice", "bob"], "discount"), weights: { unit: "parts" as const, of: { alice: 2, bob: 1 } } }];
    expect(shares(uneven, people)).toEqual({ alice: 2600, bob: 800, carol: 1000 });
  });

  it("keeps apart what follows the items and what doesn't, kind by kind", () => {
    const lines = [...items, line("Service", 500, [], "fee"), line("Delivery", 300, ["carol"], "fee"), line("Tip", 200, ["alice", "bob"], "tip")];
    const parts = breakdown(lines, people);
    expect(parts.get("carol")!.charges).toEqual([{ kind: "fee", name: "Service", amount: 100 }, { kind: "fee", name: "Delivery", amount: 300, line: lines[4] }]);
    expect(parts.get("alice")!.charges.map((cut) => [cut.name, cut.amount])).toEqual([["Service", 300], ["Tip", 100]]);
    for (const [id, member] of parts) {
      expect([...member.items, ...member.charges].reduce((sum, row) => sum + row.amount, 0)).toBe(member.total);
      expect(member.total).toBe(itemShares(lines, people).get(id));
    }
    expect([...itemShares(lines, people).values()].reduce((a, b) => a + b, 0)).toBe(linesTotal(lines));
  });

  it("is handed out to the people named even when no item is anybody's yet", () => {
    const lines = [line("Pizza", 3000), line("Tip", 500, ["alice", "bob"], "tip"), line("Service", 300, [], "fee")];
    expect(shares(lines, people)).toEqual({ alice: 250, bob: 250, carol: 0 });
  });

  it("follows the items again once the people named for it have left", () => {
    const lines = [...items, line("Tip", 500, ["ghost"], "tip")];
    expect(shares(lines, people)).toEqual({ alice: 3300, bob: 1100, carol: 1100 });
  });
});

describe("a line that is tidied, and people who come and go", () => {
  const parts = (of: Record<string, number>) => ({ unit: "parts" as const, of });
  const percent = (of: Record<string, number>) => ({ unit: "percent" as const, of });

  it("keeps weights only where they say something", () => {
    const cake = line("Cake", 1000, ["alice", "bob"]);
    expect(tidyLine(cake)).toBe(cake);
    expect(tidyLine({ ...cake, weights: parts({ alice: 2, bob: 1, ghost: 5 }) })).toEqual({ ...cake, weights: parts({ alice: 2, bob: 1 }) });
    // All the same is sharing equally; so is a weight that is missing, not whole, or too large.
    expect(tidyLine({ ...cake, weights: parts({ alice: 2, bob: 2 }) })).toEqual(cake);
    expect(tidyLine({ ...cake, weights: percent({ alice: 5000, bob: 5000 }) })).toEqual(cake);
    expect(tidyLine({ ...cake, weights: parts({ alice: 2 }) })).toEqual(cake);
    expect(tidyLine({ ...cake, weights: parts({ alice: 100, bob: 1 }) })).toEqual(cake);
    expect(tidyLine({ ...cake, weights: parts({ alice: 0.5, bob: 1 }) })).toEqual(cake);
    const alone = { ...cake, assignees: ["alice"] };
    expect(tidyLine({ ...alone, weights: parts({ alice: 3 }) })).toEqual(alone);
    expect("weights" in tidyLine({ ...cake, weights: parts({ alice: 2, bob: 2 }) })).toBe(false);
    // Time is how a whole bill is shared: a line that came with it is shared equally.
    expect(tidyLine({ ...cake, weights: { unit: "days", of: { alice: 2, bob: 1 } } as never })).toEqual(cake);
  });

  it("gives one part to whoever joins a line shared by parts", () => {
    const milk = { ...line("Milk", 400, ["alice", "bob"]), weights: parts({ alice: 2, bob: 1 }) };
    expect(assign(milk, "carol", true)).toEqual({ ...milk, assignees: ["alice", "bob", "carol"], weights: parts({ alice: 2, bob: 1, carol: 1 }) });
    expect(assign(milk, "alice", true)).toBe(milk);
  });

  it("shares a line equally again when someone joins percents that were typed without them", () => {
    const plain = line("Cake", 1000, ["alice", "bob"]);
    const cake = { ...plain, weights: percent({ alice: 3000, bob: 7000 }) };
    expect(assign(cake, "carol", true)).toEqual({ ...plain, assignees: ["alice", "bob", "carol"] });
    const tea = line("Tea", 300);
    expect(assign(tea, "carol", true)).toEqual({ ...tea, assignees: ["carol"] });
  });

  it("lets the others keep their proportions when someone leaves", () => {
    const plain = line("Milk", 400, ["alice", "bob", "carol"]);
    const milk = { ...plain, weights: parts({ alice: 2, bob: 1, carol: 1 }) };
    expect(assign(milk, "carol", false)).toEqual({ ...milk, assignees: ["alice", "bob"], weights: parts({ alice: 2, bob: 1 }) });
    // Two who are left with the same have it equally; one who is left alone has all of it.
    expect(assign(milk, "alice", false)).toEqual({ ...plain, assignees: ["bob", "carol"] });
    expect(keepPeople(milk, ["alice"])).toEqual({ ...plain, assignees: ["alice"] });
    const cake = { ...plain, weights: percent({ alice: 2000, bob: 3000, carol: 5000 }) };
    expect(keepPeople(cake, ["alice", "bob"])).toEqual({ ...cake, assignees: ["alice", "bob"], weights: percent({ alice: 4000, bob: 6000 }) });
    expect(keepPeople(cake, ["alice", "bob", "carol", "dan"])).toBe(cake);
    const tea = line("Tea", 300, ["alice", "ghost"]);
    expect(keepPeople(tea, ["alice"])).toEqual({ ...tea, assignees: ["alice"] });
  });
});

describe("a markup: what paying cost, added by hand", () => {
  const dinner = () => [line("Pizza", 3000, ["a"]), line("Salad", 1000, ["b"])];

  it("follows the items like a fee when nobody is named for it", () => {
    const lines = [...dinner(), line("Card fee", 80, [], "markup")];
    expect(shares(lines, ["a", "b"])).toEqual({ a: 3060, b: 1020 });
    expect(breakdown(lines, ["a", "b"]).get("a")!.charges).toEqual([{ kind: "markup", name: "Card fee", amount: 60 }]);
    expect(sharing(lines[2]!, ["a", "b"], lines).unit).toBe("items");
  });

  it("is shared between the people named for it, like any other charge", () => {
    const lines = [...dinner(), line("Card fee", 80, ["b"], "markup")];
    expect(shares(lines, ["a", "b"])).toEqual({ a: 3000, b: 1080 });
  });

  it("is counted apart from a fee and a tip: each kind is handed out by itself", () => {
    const lines = [...dinner(), line("Service", 400, [], "fee"), line("Tip", 200, [], "tip"), line("Bank rate", 100, [], "markup")];
    const parts = breakdown(lines, ["a", "b"]);
    expect(parts.get("a")!.charges.map(({ kind, amount }) => [kind, amount])).toEqual([["fee", 300], ["tip", 150], ["markup", 75]]);
    expect(parts.get("b")!.charges.map(({ kind, amount }) => [kind, amount])).toEqual([["fee", 100], ["tip", 50], ["markup", 25]]);
    expect(shares(lines, ["a", "b"])).toEqual({ a: 3525, b: 1175 });
  });
});

describe("a charge given as a percent of the receipt", () => {
  const percent = (name: string, kind: LineKind, hundredths: number, amount = 0): SplitLine => ({ ...line(name, amount, [], kind), percent: hundredths });
  const amounts = (lines: readonly SplitLine[]) => lines.map((each) => each.amount);

  it("is a percent of what stands on the bill before it", () => {
    const lines = [line("Pizza", 6000), line("Wine", 2415), line("Card", -415, [], "discount"), line("Service", 800, [], "fee"), line("Tip", 500, [], "tip")];
    // A discount is taken off what was had; the place's fee is added to what is left; a tip counts the fee in; a markup is of all of it.
    expect(percentBase(lines, "discount")).toBe(8415);
    expect(percentBase(lines, "fee")).toBe(8000);
    expect(percentBase(lines, "tip")).toBe(8800);
    expect(percentBase(lines, "markup")).toBe(9300);
    expect(percentBase(lines, "item")).toBe(0);
    // Lines of one kind stand side by side: a second tip is not a percent of the first.
    expect(percentBase([...lines, line("More", 100, [], "tip")], "tip")).toBe(8800);
    // A receipt that comes to less than nothing has nothing to take a percent of.
    expect(percentBase([line("Return", -500)], "tip")).toBe(0);
  });

  it("comes to whole cents, and a discount is taken off", () => {
    expect(percentAmount(8415, 1000, "tip")).toBe(842);
    expect(percentAmount(8415, 1250, "markup")).toBe(1052);
    expect(percentAmount(8415, 1000, "discount")).toBe(-842);
    expect(percentAmount(0, 1000, "discount")).toBe(0);
    expect(Object.is(percentAmount(3, 1, "discount"), 0)).toBe(true);
  });

  it("is the roundest percent that says an amount, when an amount is turned into one", () => {
    // Ten percent of €84.15 is paid as €8.42: that amount is ten percent, not the 10.01 it is nearest to.
    expect(percentFor(842, 8415)).toBe(1000);
    expect(percentFor(841, 8415)).toBe(999);
    expect(percentFor(1052, 8415)).toBe(1250);
    expect(percentFor(800, 8415)).toBe(951);
    expect(percentAmount(8415, percentFor(800, 8415), "tip")).toBe(800);
    // On a large bill not every amount is some percent with two places: then it is the nearest one.
    expect(percentFor(12345, 5000000)).toBe(25);
    // Nothing of nothing, and never more than all of it.
    expect(percentFor(0, 8415)).toBe(0);
    expect(percentFor(500, 0)).toBe(0);
    expect(percentFor(9000, 8415)).toBe(10000);
    for (let amount = 1; amount <= 8415; amount += 7) expect(percentAmount(8415, percentFor(amount, 8415), "tip"), String(amount)).toBe(amount);
  });

  it("is worked out again when the receipt changes, each percent counting in the ones before it", () => {
    const tip = percent("", "tip", 1000);
    const card = percent("Card fee", "markup", 200);
    const before = settled([line("Pizza", 6000), line("Wine", 2415), tip, card]);
    expect(amounts(before)).toEqual([6000, 2415, 842, 185]);
    // The order of the lines says nothing: the bill is added up kind by kind.
    expect(amounts(settled([card, tip, line("Pizza", 6000), line("Wine", 2415)]))).toEqual([185, 842, 6000, 2415]);
    // A line goes: both follow. Lines that are amounts stay what they are.
    const after = settled([before[0]!, before[2]!, before[3]!, line("Service", 300, [], "fee")]);
    expect(amounts(after)).toEqual([6000, 630, 139, 300]);
    expect(linesTotal(after)).toBe(7069);
    // Nothing to change is nothing changed: the same lines, not copies of them.
    const again = settled(after);
    expect(again.every((each, i) => each === after[i])).toBe(true);
  });

  it("can be a discount and a fee at once: the fee is of what the discount leaves", () => {
    const lines = settled([line("Dinner", 10000), percent("Card", "discount", 1000), percent("Service", "fee", 1000)]);
    expect(amounts(lines)).toEqual([10000, -1000, 900]);
  });

  it("is handed out like the amount it comes to, and says what percent it was", () => {
    const lines = settled([line("Pizza", 3000, ["a"]), line("Salad", 1000, ["b"]), percent("", "tip", 1000)]);
    expect(shares(lines, ["a", "b"])).toEqual({ a: 3300, b: 1100 });
    expect(breakdown(lines, ["a", "b"]).get("a")!.charges).toEqual([{ kind: "tip", name: null, amount: 300, percent: 1000 }]);
    // Two tips are percents of the same bill: together they are fifteen. With one that is an amount among them, no percent says it all.
    const two = settled([...lines, percent("", "tip", 500)]);
    expect(breakdown(two, ["a", "b"]).get("b")!.charges).toEqual([{ kind: "tip", name: null, amount: 150, percent: 1500 }]);
    expect(breakdown([...two, line("", 100, [], "tip")], ["a", "b"]).get("b")!.charges).toEqual([{ kind: "tip", name: null, amount: 175 }]);
    // Named for someone, it is theirs with its percent.
    const named = two.map((each) => (each.percent === 500 ? { ...each, assignees: ["b"] } : each));
    expect(breakdown(named, ["a", "b"]).get("b")!.charges).toEqual([
      { kind: "tip", name: null, amount: 100, percent: 1000 }, { kind: "tip", name: null, amount: 200, line: named[3], percent: 500 },
    ]);
  });

  it("is kept only where the amount is what it says", () => {
    expect(isLinePercent(1250, "tip")).toBe(true);
    for (const bad of [0, -5, 12.5, 10001, Number.NaN, "10", null, undefined]) expect(isLinePercent(bad, "tip"), String(bad)).toBe(false);
    expect(isLinePercent(1000, "item")).toBe(false);

    const honest = settled([line("Pizza", 6000), percent("", "tip", 1000), percent("Card fee", "markup", 200)]);
    expect(withHonestPercents(honest)).toEqual(honest);
    // An amount that was changed by something that doesn't know percents: the amount stays, the percent goes.
    const edited = honest.map((each) => (each.kind === "tip" ? { ...each, amount: 700 } : each));
    const kept = withHonestPercents(edited);
    expect(kept[1]).toEqual({ id: edited[1]!.id, name: "", amount: 700, kind: "tip", assignees: [] });
    // The markup was two percent of 6600 and is no more of 6700: it is an amount now too.
    expect("percent" in kept[2]!).toBe(false);
    expect(amounts(kept)).toEqual(amounts(edited));
    // An item has no percent, and a percent that is no such number is none.
    expect(withHonestPercents([{ ...line("Pizza", 6000), percent: 1000 }])[0]).not.toHaveProperty("percent");
    expect(withHonestPercents([line("Pizza", 6000), { ...line("Tip", 600, [], "tip"), percent: 10.5 }])[1]).not.toHaveProperty("percent");
  });

  it("stays with a line that is tidied or shared in another way", () => {
    const tip = { ...percent("", "tip", 1000, 400), assignees: ["a", "b"], weights: { unit: "parts" as const, of: { a: 2, b: 1 } } };
    expect(tidyLine(tip).percent).toBe(1000);
    expect(keepPeople(tip, ["a"]).percent).toBe(1000);
    expect(assign(tip, "c", true).percent).toBe(1000);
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

describe("shares given as percent or as parts", () => {
  const members = (...owed: number[]) => owed.map((amount, i) => ({ id: ["me", "ana", "bo", "payer"][i]!, paid: i === 0 ? owed.reduce((a, b) => a + b, 0) : 0, owed: amount }));

  it("fit when they come to the members' shares exactly, in their order", () => {
    expect(weightsFit({ unit: "percent", of: { me: 6000, ana: 4000 } }, 90_000, members(54_000, 36_000))).toBe(true);
    // A third each of €100: the odd cent goes to the first, as `allocate` hands it out.
    const thirds = { unit: "percent" as const, of: { me: 3334, ana: 3333, bo: 3333 } };
    expect(weightsFit(thirds, 10_000, members(3334, 3333, 3333))).toBe(true);
    expect(weightsFit(thirds, 10_000, members(3333, 3334, 3333))).toBe(false);
    // Parts: two parts and two single ones of €99.99. The cents left over go to the largest remainders.
    expect(weightsFit({ unit: "parts", of: { me: 2, ana: 1, bo: 1 } }, 9999, members(4999, 2500, 2500))).toBe(true);
    expect(weightsFit({ unit: "parts", of: { me: 2, ana: 1, bo: 1 } }, 9999, members(5000, 2500, 2499))).toBe(false);
  });

  it("fit as time: so many days, weeks or months each", () => {
    // €900 of rent for a month of 31 days; one of the three was there for 12 of them. A day costs each of them the same.
    const rent = { unit: "days" as const, of: { me: 31, ana: 31, bo: 12 } };
    expect(weightsFit(rent, 90_000, members(37_703, 37_703, 14_594))).toBe(true);
    expect(weightsFit(rent, 90_000, members(30_000, 30_000, 30_000))).toBe(false);
    // A year of a subscription, of which one came in for the last five months.
    expect(weightsFit({ unit: "months", of: { me: 12, ana: 5 } }, 1700, members(1200, 500))).toBe(true);
    expect(weightsFit({ unit: "weeks", of: { me: 4, ana: 0 } }, 1000, members(1000, 0))).toBe(true);
    // Time has more room than parts do: nearly three years in days.
    expect(weightsFit({ unit: "days", of: { me: MAX_TIME, ana: 1 } }, 1000, members(999, 1))).toBe(true);
    expect(weightsFit({ unit: "days", of: { me: MAX_TIME + 1, ana: 1 } }, 1001, members(1000, 1))).toBe(false);
    expect(weightsFit({ unit: "days", of: { me: 1.5, ana: 1.5 } }, 1000, members(500, 500))).toBe(false);
    expect(weightsFit({ unit: "days", of: { me: 0, ana: 0 } }, 1000, members(0, 0))).toBe(false);
    expect([mostOf("percent"), mostOf("parts"), ...TIME_UNITS.map(mostOf)]).toEqual([10_000, 99, 999, 999, 999]);
    expect(["days", "weeks", "months", "parts", "percent", "years", "", 3, null, undefined].map(isTimeUnit)).toEqual([true, true, true, false, false, false, false, false, false, false]);
  });

  it("let someone have no part, and someone pay without having a share", () => {
    expect(weightsFit({ unit: "parts", of: { me: 1, ana: 0, bo: 1 } }, 1000, members(500, 0, 500))).toBe(true);
    // The one who only paid is not among those who share it.
    const paid = [{ id: "payer", paid: 1000, owed: 0 }, { id: "me", paid: 0, owed: 600 }, { id: "ana", paid: 0, owed: 400 }];
    expect(weightsFit({ unit: "percent", of: { me: 6000, ana: 4000 } }, 1000, paid)).toBe(true);
    // But nobody owes anything without a weight to show for it.
    expect(weightsFit({ unit: "percent", of: { me: 10_000 } }, 1000, [{ id: "me", paid: 1000, owed: 600 }, { id: "ana", paid: 0, owed: 400 }])).toBe(false);
  });

  it("don't fit when they are not what they claim to be", () => {
    const two = members(600, 400);
    expect(weightsFit({ unit: "percent", of: { me: 6000, ana: 3000 } }, 1000, two)).toBe(false); // ninety percent
    expect(weightsFit({ unit: "percent", of: { me: 60.5, ana: 39.5 } }, 1000, two)).toBe(false); // not in hundredths
    expect(weightsFit({ unit: "percent", of: { me: 12_000, ana: -2000 } }, 1000, two)).toBe(false);
    expect(weightsFit({ unit: "parts", of: { me: 0, ana: 0 } }, 1000, members(0, 0))).toBe(false); // nobody has a part
    expect(weightsFit({ unit: "parts", of: { me: 100, ana: 1 } }, 1010, members(1000, 10))).toBe(false); // more parts than one may have
    expect(weightsFit({ unit: "parts", of: { me: 3, zoe: 2 } }, 1000, two)).toBe(false); // someone who is not in the split
    expect(weightsFit({ unit: "parts", of: {} }, 1000, two)).toBe(false);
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
