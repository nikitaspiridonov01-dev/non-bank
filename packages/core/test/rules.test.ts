import { describe, expect, it } from "vitest";
import { type GroupWithRule, fitsRule, groupByRule, holdsGroup, isGroupRule, placeOf } from "../src/index.ts";

const group = (id: string, rule: GroupWithRule["rule"], people: string[], at = 100): GroupWithRule => ({ id, rule, people, at });
const fits = (people: string[], rule: GroupWithRule["rule"], inside: string[]) => fitsRule(new Set(people), { rule, people: inside });

describe("the rule of a group", () => {
  it("takes nothing by itself where only what is marked is of the group", () => {
    expect(fits(["me", "A"], "marked", ["me", "A"])).toBe(false);
    expect(fits(["me", "A"], undefined, ["me", "A"])).toBe(false);
  });

  it("takes what exactly its people share, and nothing with one more or one less", () => {
    expect(fits(["me", "A", "B"], "exact", ["B", "me", "A"])).toBe(true);
    expect(fits(["me", "A"], "exact", ["me", "A", "B"])).toBe(false);
    expect(fits(["me", "A", "B", "C"], "exact", ["me", "A", "B"])).toBe(false);
    expect(fits(["me", "C", "B"], "exact", ["me", "A", "B"])).toBe(false);
  });

  it("takes what any of its people share between them, as long as nobody else is in it", () => {
    expect(fits(["me", "A"], "inside", ["me", "A", "B"])).toBe(true);
    expect(fits(["A", "B"], "inside", ["me", "A", "B"])).toBe(true);
    expect(fits(["me", "A", "B"], "inside", ["me", "A", "B"])).toBe(true);
    expect(fits(["me", "A", "C"], "inside", ["me", "A", "B"])).toBe(false);
  });

  it("takes nothing of one person alone, and counts somebody once who is named twice", () => {
    expect(fits(["me"], "inside", ["me", "A"])).toBe(false);
    expect(fits(["me"], "exact", ["me"])).toBe(false);
    expect(fits(["me", "A"], "exact", ["me", "A", "A"])).toBe(true);
  });

  it("is one of three", () => {
    expect(["marked", "exact", "inside", "all", "", null, undefined, 1].map(isGroupRule)).toEqual([true, true, true, false, false, false, false, false]);
  });
});

describe("the group a split comes into by itself", () => {
  it("is none without a rule that takes it", () => {
    expect(groupByRule(["me", "A"], [])).toBeUndefined();
    expect(groupByRule(["me", "A"], [group("flat", "marked", ["me", "A"]), group("trip", "exact", ["me", "A", "B"])])).toBeUndefined();
  });

  it("is the one of exactly these people before a larger one they are part of", () => {
    const groups = [group("office", "inside", ["me", "A", "B", "C"], 1), group("flat", "inside", ["me", "A", "B"], 2), group("two", "exact", ["me", "A"], 3)];
    expect(groupByRule(["me", "A"], groups)).toBe("two");
    expect(groupByRule(["me", "A", "B"], groups)).toBe("flat");
    expect(groupByRule(["me", "B"], groups)).toBe("flat");
    expect(groupByRule(["me", "C"], groups)).toBe("office");
    expect(groupByRule(["me", "D"], groups)).toBeUndefined();
  });

  it("is, of two that are alike, the one that was there first, and then the one whose id comes first", () => {
    expect(groupByRule(["me", "A"], [group("later", "exact", ["me", "A"], 9), group("first", "inside", ["me", "A"], 5)])).toBe("first");
    expect(groupByRule(["me", "A"], [group("b", "exact", ["me", "A"]), group("a", "exact", ["A", "me"])])).toBe("a");
  });

  it("does not depend on the order the groups or the people are given in", () => {
    const groups = [group("flat", "inside", ["me", "A", "B"], 2), group("two", "exact", ["me", "A"], 3), group("office", "inside", ["me", "A", "B", "C"], 1)];
    const every = [groups, [...groups].reverse(), [groups[1]!, groups[2]!, groups[0]!]];
    for (const order of every) {
      expect(groupByRule(["A", "me"], order)).toBe("two");
      expect(groupByRule(["B", "A"], order)).toBe("flat");
    }
  });
});

describe("the group a split is in", () => {
  const groups = [group("office", "inside", ["me", "A", "B", "C"], 1), group("flat", "inside", ["me", "A", "B"], 2), group("two", "exact", ["me", "A"], 3), group("trip", "marked", ["me", "A", "D"], 4)];
  const place = (people: string[], marked?: string | null, kind = "expense", among = groups) => placeOf({ kind, people, marked }, among, "me");

  it("is the one whose rule takes it, with the others that would as what there is to choose from", () => {
    expect(place(["me", "A"])).toEqual({ group: "two", byHand: false, among: ["two", "flat", "office"] });
    expect(place(["me", "C"])).toEqual({ group: "office", byHand: false, among: ["office"] });
    expect(place(["me", "D"])).toEqual({ group: undefined, byHand: false, among: [] });
    // A rule is asked at every moment: without it the split is in no group, and with another one in another group.
    const off = groups.map((one) => (one.id === "two" ? { ...one, rule: "marked" as const } : one));
    expect(place(["me", "A"], undefined, "expense", off)).toEqual({ group: "flat", byHand: false, among: ["flat", "office"] });
    expect(place(["me", "A"], undefined, "expense", groups.map((one) => ({ ...one, rule: "marked" as const })))).toEqual({ group: undefined, byHand: false, among: [] });
  });

  it("is the one a hand has said, whatever the rules are, as long as someone of that group is in the split", () => {
    expect(place(["me", "A"], "office")).toEqual({ group: "office", byHand: true, among: ["two", "flat", "office"] });
    // A group that takes nothing by itself has what is put into it, also with somebody from outside.
    expect(place(["me", "A"], "trip")).toEqual({ group: "trip", byHand: true, among: ["two", "flat", "office", "trip"] });
    expect(place(["me", "D", "Z"], "trip")).toEqual({ group: "trip", byHand: true, among: ["trip"] });
    // With nobody of it left in the split, what was said holds no more: the rules have it again.
    expect(place(["me", "C"], "trip")).toEqual({ group: "office", byHand: false, among: ["office"] });
    expect(place(["me", "Z"], "trip")).toEqual({ group: undefined, byHand: false, among: [] });
    // Said of the group the rules give it anyway, it is nothing a hand has changed.
    expect(place(["me", "A"], "two")).toEqual({ group: "two", byHand: false, among: ["two", "flat", "office"] });
  });

  it("is none for what was said of a group that the user doesn't see, or has left", () => {
    expect(place(["me", "D"], "gone")).toEqual({ group: undefined, byHand: false, among: [] });
    expect(place(["me", "D"], "~trip")).toEqual({ group: undefined, byHand: false, among: [] });
    expect(place(["me", "A"], "~trip").group).toBe("two");
    expect(place(["me", "A"], null).group).toBe("two");
  });

  it("is only what a hand has said for money handed back: a rule takes none of it", () => {
    expect(place(["me", "A"], undefined, "payback")).toEqual({ group: undefined, byHand: false, among: [] });
    expect(place(["me", "A"], "flat", "payback")).toEqual({ group: "flat", byHand: true, among: ["flat"] });
    expect(place(["me", "D"], "flat", "payback")).toEqual({ group: undefined, byHand: false, among: [] });
  });

  it("holds anything for a group that nobody else is in yet", () => {
    const own = [group("mine", "marked", ["me"])];
    expect(holdsGroup(own[0]!, new Set(["me", "A"]), "me")).toBe(true);
    expect(place(["me", "A"], "mine", "expense", own)).toEqual({ group: "mine", byHand: true, among: ["mine"] });
    expect(holdsGroup(groups[1]!, new Set(["me", "Z"]), "me")).toBe(false);
    expect(holdsGroup(groups[1]!, new Set(["me", "B", "Z"]), "me")).toBe(true);
  });
});
