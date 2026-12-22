import { DEFAULT_CATEGORIES, type Expense, type Rates } from "@nonbank/core";
import type { Split } from "@nonbank/server";
import { describe, expect, it } from "vitest";
import { feed, monthTotals, planned } from "../src/lib/feed.ts";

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
  });

  it("adds up a month in one currency, by day, and names what it can't convert", () => {
    const entries = feed(
      [expense("a", at(1, 0), 100), expense("b", at(1, 23), 50_000, { currency: "RSD" }), expense("c", at(31), 300, { currency: "XAF" }), expense("pay", at(2), 9000, { income: true })],
      [], "me", DEFAULT_CATEGORIES, at(31, 23),
    );
    const totals = monthTotals(entries, 31, "EUR", rates);
    expect(totals).toMatchObject({ spent: 600, earned: 9000, missing: ["XAF"], about: true });
    expect([totals.days[0], totals.days[30], totals.days.length]).toEqual([600, 0, 31]);
  });

  it("shows what comes next, a repeating one by its next time", () => {
    const next = planned(
      [expense("dentist", at(27), 500), expense("past", at(3), 1)],
      [{ id: "rent", rule: { every: "month", days: [1], time: "10:00" }, template: expense("rent", 0, 1), done: at(1) },
        { id: "gym", rule: { every: "day", time: "09:00" }, template: expense("gym", 0, 1), done: at(29) }],
      NOW,
    );
    expect(next.map(({ id, date }) => [id, new Date(date * 1000).getMonth() * 100 + new Date(date * 1000).getDate()])).toEqual([["dentist", 1127], ["gym", 1130], ["rent", 1]]);
  });
});
