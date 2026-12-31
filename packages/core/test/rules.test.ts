import { describe, expect, it } from "vitest";
import { type GroupWithRule, fitsRule, groupByRule, isGroupRule } from "../src/index.ts";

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
