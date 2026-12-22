import { describe, expect, it } from "vitest";
import { type PastSplit, rankPeople, recentSetups } from "../src/index.ts";

const NOW = 1_800_000_000;
const DAY = 86_400;
const known = new Set(["me", "anna", "bob", "carl", "dora"]);
const used = (people: string[], daysAgo: number, mode: PastSplit["mode"] = "equal"): PastSplit => ({
  mode, people: ["me", ...people], date: NOW - daysAgo * DAY, createdAt: NOW - daysAgo * DAY,
});
const setups = (splits: PastSplit[], people = known) =>
  recentSetups(splits, people, NOW).map(({ mode, people: p }) => `${mode}:${p.filter((id) => id !== "me").join("+")}`);

describe("recentSetups", () => {
  it("puts the most used first, the more recent one on a tie", () => {
    expect(setups([used(["bob"], 1), used(["anna"], 2), used(["anna"], 3)])).toEqual(["equal:anna", "equal:bob"]);
    expect(setups([used(["anna"], 5), used(["bob"], 2)])).toEqual(["equal:bob", "equal:anna"]);
  });

  it("counts only the last 30 days", () => {
    expect(setups([used(["anna"], 40), used(["anna"], 41), used(["anna"], 42), used(["bob"], 1)])).toEqual(["equal:bob"]);
  });

  it("keeps a second setup for a week, or while it is used", () => {
    expect(setups([used(["anna"], 1), used(["anna"], 2), used(["bob"], 6)])).toEqual(["equal:anna", "equal:bob"]);
    expect(setups([used(["anna"], 1), used(["anna"], 2), used(["bob"], 8)])).toEqual(["equal:anna"]);
    expect(setups([used(["anna"], 1), used(["anna"], 2), used(["anna"], 3), used(["bob"], 8), used(["bob"], 20)]))
      .toEqual(["equal:anna", "equal:bob"]);
  });

  it("offers at most two, and nothing after 60 quiet days", () => {
    expect(setups([used(["anna"], 1), used(["bob"], 1), used(["carl"], 1)])).toHaveLength(2);
    expect(setups([used(["anna"], 45)])).toEqual(["equal:anna"]);
    expect(setups([used(["anna"], 61)])).toEqual([]);
  });

  it("skips setups with someone who is gone, before choosing", () => {
    const people = new Set(["me", "bob", "carl"]);
    expect(setups([used(["anna"], 1), used(["anna"], 1), used(["bob"], 2), used(["carl"], 3)], people))
      .toEqual(["equal:bob", "equal:carl"]);
  });

  it("treats the same people in another order as one setup, but modes apart", () => {
    expect(setups([used(["anna", "bob"], 3), used(["bob", "anna"], 1)])).toEqual(["equal:bob+anna"]);
    expect(setups([used(["anna"], 1), used(["anna"], 1, "items")])).toHaveLength(2);
  });

  it("counts a split planned ahead from the day it was saved", () => {
    const planned = { ...used(["anna"], -20), createdAt: NOW - 50 * DAY };
    expect(setups([planned, used(["bob"], 40)])).toEqual(["equal:bob"]);
  });
});

describe("rankPeople", () => {
  const people = ["anna", "bob", "carl", "dora"].map((id) => ({ id }));
  const order = (splits: { people: string[]; date: number }[], added: string[] = []) =>
    rankPeople(people, splits, added).map(({ id }) => id);

  it("puts those you split with most first, then the more recent", () => {
    expect(order([
      { people: ["carl"], date: 1 }, { people: ["carl"], date: 2 }, { people: ["bob"], date: 5 }, { people: ["dora"], date: 9 },
    ])).toEqual(["carl", "dora", "bob", "anna"]);
  });

  it("counts a person once per split", () => {
    expect(order([{ people: ["bob", "bob"], date: 1 }, { people: ["anna"], date: 2 }])).toEqual(["anna", "bob", "carl", "dora"]);
  });

  it("keeps the given order without history", () => {
    expect(order([])).toEqual(["anna", "bob", "carl", "dora"]);
  });

  it("leads with people added a moment ago, newest first", () => {
    expect(order([{ people: ["anna"], date: 1 }], ["dora", "carl"])).toEqual(["dora", "carl", "anna", "bob"]);
  });
});
