import { DEFAULT_CATEGORIES, type Expense, type Rates } from "@nonbank/core";
import type { Plan } from "@nonbank/server";
import type { Split } from "../src/data/store.ts";
import { describe, expect, it } from "vitest";
import { feed, monthTotals, planned, timeline } from "../src/lib/feed.ts";

const at = (day: number, hour = 12) => Math.floor(new Date(2026, 11, day, hour).getTime() / 1000);
const expense = (id: string, date: number, amount: number, more: Partial<Expense> = {}): Expense =>
  ({ id, date, amount, currency: "EUR", income: false, category: "food", title: id, note: "", ...more });
const split = (id: string, date: number, owed: number, more: Partial<Split> = {}): Split => ({
  id, date, kind: "expense", mode: "amounts", title: id, emoji: "🍕", category: "food", note: "", currency: "EUR", total: owed + 100,
  members: [{ id: "me", paid: owed + 100, owed }, { id: "x", paid: 0, owed: 100 }], version: 1, createdBy: "me", createdAt: date, changedAt: 0, hasLines: false, ...more,
});
const rates: Rates = { base: "USD", updatedAt: 0, rates: { EUR: 1, RSD: 100 } };
const NOW = at(22);

describe("the feed", () => {
  it("has the user's share of splits among their own expenses", () => {
    const entries = feed(
      [expense("coffee", at(20), 300), expense("later", at(28), 500)],
      [split("dinner", at(21), 2000), split("back", at(21), 0), split("paid back", at(21), 700, { kind: "payback" }), split("planned", at(30), 900)],
      "me", DEFAULT_CATEGORIES, NOW,
    );
    expect(entries.map(({ id, amount, expense: own }) => [id, amount, own !== null])).toEqual([["dinner", 2000, false], ["coffee", 300, true]]);
    // A share says what it is a share of; an expense of one's own is all of it.
    expect(entries.map(({ of }) => of)).toEqual([2100, null]);
  });

  it("lists everything once, newest first: own expenses and every split, whatever the user's part in it", () => {
    const items = timeline(
      [expense("coffee", at(20), 300), expense("pay", at(21, 9), 9000, { income: true }), expense("later", at(28), 500), expense("a", at(18), 100)],
      [split("dinner", at(21), 2000), split("for them", at(19), 0), split("paid back", at(21, 15), 700, { kind: "payback" }), split("planned", at(30), 900), split("b", at(18), 100)],
      NOW,
    );
    // A split is in it even when none of it is the user's own, and so is what was paid back: the month's total leaves those out.
    expect(items.map(({ id, expense: own, split: shared }) => [id, own !== null, shared !== null])).toEqual([
      ["paid back", false, true], ["dinner", false, true], ["pay", true, false], ["coffee", true, false], ["for them", false, true],
      // At the same minute the order still never changes between two looks.
      ["b", false, true], ["a", true, false],
    ]);
  });

  it("marks what came by itself: an expense a repeat has added, a split a plan has made", () => {
    const entries = feed(
      // Ids as `dueExpenses` and the server's `runPlans` make them: the repeat or the plan, then the minute.
      [expense("gymrepeat.t5k2w", at(20), 3000), expense("coffee01", at(19), 300), expense("0A1B2C3D-0000-4000-8000-00000000FFFF", at(18), 100)],
      [split("rentplan1234-t5k2w", at(21), 45_000), split("dinner0000000001", at(17), 2000)],
      "me", DEFAULT_CATEGORIES, NOW,
    );
    expect(entries.map(({ id, repeated }) => [id.slice(0, 8), repeated])).toEqual([
      ["rentplan", true], ["gymrepea", true], ["coffee01", false], ["0A1B2C3D", false], ["dinner00", false],
    ]);
  });

  it("adds up a month in one currency, by day, and names what it can't convert", () => {
    const entries = feed(
      [expense("a", at(1, 0), 100), expense("b", at(1, 23), 50_000, { currency: "RSD" }), expense("c", at(31), 300, { currency: "XAF" }), expense("pay", at(2), 9000, { income: true })],
      [], "me", DEFAULT_CATEGORIES, at(31, 23),
    );
    const totals = monthTotals(entries, 31, "EUR", rates);
    expect(totals).toMatchObject({ spent: 600, earned: 9000, missing: ["XAF"] });
    expect([totals.days[0], totals.days[30], totals.days.length]).toEqual([600, 0, 31]);
  });

  it("shows what comes next, a repeating one by its next time", () => {
    const next = planned(
      [expense("dentist", at(27), 500), expense("past", at(3), 1)],
      [{ id: "rent", rule: { every: "month", days: [1], time: "10:00" }, template: expense("rent", 0, 1), done: at(1) },
        { id: "gym", rule: { every: "day", time: "09:00" }, template: expense("gym", 0, 1), done: at(29) }],
      [],
      NOW,
    );
    expect(next.map(({ id, date }) => [id, new Date(date * 1000).getMonth() * 100 + new Date(date * 1000).getDate()])).toEqual([["dentist", 1127], ["gym", 1130], ["rent", 1]]);
  });

  it("has the splits that will be made by themselves among it, each on the day it comes next", () => {
    const flat: Plan["split"] = { kind: "expense", mode: "equal", title: "Flat", emoji: "🏠", category: "rent", note: "", currency: "EUR", total: 900, members: [] };
    const plan = (id: string, next: number, rule: Plan["rule"] = null): Plan => ({ id, version: 1, rule, split: flat, lines: [], next, last: next, made: 0 });
    const next = planned([expense("dentist", at(27), 500)], [], [
      plan("trip", at(28) + 3600),
      plan("flat", at(26) + 3600, { every: "month", days: [26], time: "10:00" }),
      // Its moments have run out: until the app has brought more, it is shown on the next day of its rule.
      plan("club", 0, { every: "day", time: "09:00" }),
    ], NOW);
    expect(next.map(({ id, plan: one }) => [id, one !== null])).toEqual([["club", true], ["flat", true], ["dentist", false], ["trip", true]]);
    expect(next[0]!.date).toBeGreaterThan(NOW);
  });
});
