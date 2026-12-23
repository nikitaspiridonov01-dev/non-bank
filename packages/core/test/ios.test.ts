import { describe, expect, it } from "vitest";
import { type LineKind, NotAnIosBackup, balances, checkSplit, importIos, ownCategoryId } from "../src/index.ts";

const kindOf = (name: string, amount: number): LineKind => (amount < 0 ? "discount" : /fee/i.test(name) ? "fee" : "item");
const read = (data: unknown) => importIos(data, { kindOf });

/** Records exactly as the iPhone app writes them. */
const transaction = (changes: Record<string, unknown> = {}) => ({
  amount: 25.5, category: "Food", currency: "USD", date: "2026-12-19T10:00:00Z", editVersion: 0, emoji: "🍽️",
  excludedFromInsights: false, id: 12, lastModified: "2026-12-19T10:00:05Z", syncID: "TX-1", title: "Lunch", type: "Expenses",
  ...changes,
});
const splitInfo = (changes: Record<string, unknown> = {}) => ({
  friends: [{ friendID: "amber-lynx-7K2D", isSettled: false, paidAmount: 0, share: 10 }],
  lentAmount: 10, myShare: 10, paidByMe: 20, splitMode: "50/50", totalAmount: 20, ...changes,
});
const file = (transactions: unknown[], more: Record<string, unknown> = {}) => ({
  exportedAt: "2026-12-20T00:00:00Z", schemaVersion: 1, receiptItems: [], transactions,
  friends: [
    { groups: [], id: "amber-lynx-7K2D", isConnected: true, lastModified: "2026-12-19T10:00:05Z", name: "Anna" },
    { groups: [], id: "calm-owl-9ZZZ", isConnected: false, lastModified: "2026-12-19T10:00:05Z", name: "Bob" },
  ],
  ...more,
});
const date = Date.parse("2026-12-19T10:00:00Z") / 1000;

describe("importIos", () => {
  it("refuses other files", () => {
    for (const other of [null, [], {}, { transactions: {} }, file([], { schemaVersion: 2 }), "text"]) {
      expect(() => read(other)).toThrow(NotAnIosBackup);
    }
  });

  it("reads personal expenses and income", () => {
    const { expenses, splits, skipped } = read(file([
      transaction(),
      transaction({ syncID: "TX-2", type: "Income", amount: 1000, category: "Salary", emoji: "💰", title: " Pay ", description: "Dec" }),
    ]));
    expect(expenses).toEqual([
      { id: "TX-1", income: false, amount: 2550, currency: "USD", date, category: "food", title: "Lunch", note: "" },
      { id: "TX-2", income: true, amount: 100_000, currency: "USD", date, category: "salary", title: "Pay", note: "Dec" },
    ]);
    expect(splits).toEqual([]);
    expect(skipped).toBe(0);
  });

  it("turns my view of a split into one that is the same for everyone", () => {
    const { splits, people } = read(file([transaction({ amount: 20, splitInfo: splitInfo() })]));
    expect(splits).toHaveLength(1);
    expect(splits[0]).toMatchObject({ id: "TX-1", title: "Lunch", emoji: "🍽️", category: "food", currency: "USD", total: 2000, date, mode: "equal" });
    expect(splits[0]!.members).toEqual([{ id: "me", paid: 2000, owed: 1000 }, { id: "amber-lynx-7K2D", paid: 0, owed: 1000 }]);
    expect(people).toEqual([{ id: "amber-lynx-7K2D", name: "Anna" }]);
    expect(Object.fromEntries(balances(splits, "me", date + 1))).toEqual({ "amber-lynx-7K2D": { USD: 1000 } });
  });

  it("gives both people's files the same split id and opposite balances", () => {
    const mine = read(file([transaction({ splitInfo: splitInfo() })]));
    const annas = read(file([transaction({
      amount: 0, id: 3,
      splitInfo: splitInfo({ paidByMe: 0, lentAmount: 0, friends: [{ friendID: "brave-fox-1AAA", isSettled: false, paidAmount: 20, share: 10 }] }),
    })]));
    expect(annas.splits[0]!.id).toBe(mine.splits[0]!.id);
    expect(balances(annas.splits, "me", date + 1).get("brave-fox-1AAA")).toEqual({ USD: -1000 });
  });

  it("maps the old modes", () => {
    const mode = (value: unknown) => read(file([transaction({ splitInfo: splitInfo({ splitMode: value }) })])).splits[0]!.mode;
    expect(mode("50/50")).toBe("equal");
    expect(mode("byItems")).toBe("items");
    expect(mode("byAmount")).toBe("amounts");
    expect(mode("settleUp")).toBe("amounts");
    expect(mode(undefined)).toBe("amounts");
  });

  it("reads receipt lines in order, with owners and kinds", () => {
    const line = (changes: Record<string, unknown>) => ({
      assignedParticipantIDs: [], lastModified: "2026-12-19T10:00:05Z", name: "", position: 0, syncID: "L", transactionSyncID: "TX-1", ...changes,
    });
    const { splits } = read(file([transaction({ splitInfo: splitInfo({ splitMode: "byItems" }) })], {
      receiptItems: [
        line({ syncID: "L3", position: 2, name: "Tips", total: 2, forcedKind: "tip" }),
        line({ syncID: "L1", position: 0, name: "Pizza", quantity: 2, price: 7.5, assignedParticipantIDs: ["__me__", "amber-lynx-7K2D"] }),
        line({ syncID: "L2", position: 1, name: "Service fee", total: 1.5 }),
        line({ syncID: "L4", position: 3, name: "Card", total: -0.5, assignedParticipantIDs: ["__me__"] }),
        line({ syncID: "other", transactionSyncID: "TX-9", name: "Not here", total: 1 }),
      ],
    }));
    expect(splits[0]!.lines).toEqual([
      { id: "L1", name: "Pizza", amount: 1500, kind: "item", assignees: ["me", "amber-lynx-7K2D"], quantity: 2 },
      { id: "L2", name: "Service fee", amount: 150, kind: "fee", assignees: [] },
      { id: "L3", name: "Tips", amount: 200, kind: "tip", assignees: [] },
      { id: "L4", name: "Card", amount: -50, kind: "discount", assignees: [] },
    ]);
  });

  it("keeps the receipt of an expense of my own, when it comes to the amount", () => {
    const line = (changes: Record<string, unknown>) => ({
      assignedParticipantIDs: [], lastModified: "2026-12-19T10:00:05Z", name: "", position: 0, syncID: "L", transactionSyncID: "TX-1", ...changes,
    });
    const items = [
      line({ syncID: "L2", position: 1, name: "Service fee", total: 1.5 }),
      line({ syncID: "L1", position: 0, name: "Pizza", quantity: 2, price: 12.25, assignedParticipantIDs: ["__me__"] }),
      line({ syncID: "L3", position: 2, name: "Card", total: -0.5 }),
      line({ syncID: "L9", transactionSyncID: "TX-2", name: "Coffee", total: 3 }),
    ];
    const { expenses, repeats } = read(file([
      transaction(),
      // Its list says another sum: the amount was changed by hand afterwards.
      transaction({ syncID: "TX-2", amount: 4 }),
      // What repeats has no receipt.
      transaction({ syncID: "TX-3", amount: 3, repeatInterval: { daily: { hour: 9, minute: 0 } } }),
    ], { receiptItems: [...items, line({ syncID: "L8", transactionSyncID: "TX-3", name: "Tea", total: 3 })] }));
    expect(expenses).toEqual([
      {
        id: "TX-1", income: false, amount: 2550, currency: "USD", date, category: "food", title: "Lunch", note: "",
        lines: [
          { name: "Pizza", amount: 2450, kind: "item", quantity: 2 },
          { name: "Service fee", amount: 150, kind: "fee" },
          { name: "Card", amount: -50, kind: "discount" },
        ],
      },
      { id: "TX-2", income: false, amount: 400, currency: "USD", date, category: "food", title: "Lunch", note: "" },
    ]);
    expect(repeats).toHaveLength(1);
    expect(repeats[0]!.template).not.toHaveProperty("lines");
  });

  it("makes every split add up, whatever was stored", () => {
    const cases = {
      "thirds that were rounded": splitInfo({ paidByMe: 10, totalAmount: 10, myShare: 3.33, friends: [
        { friendID: "a", paidAmount: 0, share: 3.33 }, { friendID: "b", paidAmount: 0, share: 3.33 },
      ] }),
      "shares below the total": splitInfo({ paidByMe: 100, totalAmount: 100, myShare: 20, friends: [{ friendID: "a", paidAmount: 0, share: 30 }] }),
      "shares above the total": splitInfo({ paidByMe: 50, totalAmount: 50, myShare: 40, friends: [{ friendID: "a", paidAmount: 0, share: 60 }] }),
      "nobody paid": splitInfo({ paidByMe: 0, totalAmount: 30, myShare: 10, friends: [{ friendID: "a", paidAmount: 0, share: 20 }] }),
    };
    for (const [title, info] of Object.entries(cases)) {
      const { splits, adjusted } = read(file([transaction({ title, splitInfo: info })]));
      expect(checkSplit("expense", splits[0]!.total, splits[0]!.members), title).toBeNull();
      expect(adjusted.length, title).toBe(title === "thirds that were rounded" ? 0 : 1);
    }
  });

  it("leaves a missing part of the shares with the one who paid, so nobody is asked for more", () => {
    const { splits } = read(file([transaction({ splitInfo: splitInfo({
      paidByMe: 100, totalAmount: 100, myShare: 20, friends: [{ friendID: "a", paidAmount: 0, share: 30 }],
    }) })]));
    expect(balances(splits, "me", date + 1).get("a")).toEqual({ USD: 3000 });
  });

  it("keeps a split I only wrote down for friends out of my debts", () => {
    const { splits } = read(file([transaction({ splitInfo: splitInfo({
      paidByMe: 0, myShare: 0, totalAmount: 20,
      friends: [{ friendID: "a", paidAmount: 20, share: 10 }, { friendID: "b", paidAmount: 0, share: 10 }],
    }) })]));
    expect(splits[0]!.members.map((m) => m.id)).toEqual(["a", "b"]);
    expect(Object.values(Object.fromEntries(balances(splits, "me", date + 1)))).toEqual([{}, {}]);
  });

  it("reads repeat rules, counting weekdays from Monday", () => {
    const rule = (repeatInterval: unknown) =>
      read(file([transaction({ repeatInterval })])).repeats[0]?.rule;
    expect(rule({ daily: { hour: 9, minute: 5 } })).toEqual({ every: "day", time: "09:05" });
    expect(rule({ weekly: { hour: 10, minute: 30, daysOfWeek: [1, 2, 7] } })).toEqual({ every: "week", days: [1, 6, 7], time: "10:30" });
    expect(rule({ monthly: { hour: 8, minute: 0, daysOfMonth: [15, 1] } })).toEqual({ every: "month", days: [1, 15], time: "08:00" });
    expect(rule({ yearly: { hour: 12, minute: 0, month: 12, dayOfMonth: 25 } })).toEqual({ every: "year", month: 12, day: 25, time: "12:00" });
  });

  it("keeps past occurrences as expenses and doesn't count the template twice", () => {
    const repeatInterval = { monthly: { hour: 9, minute: 0, daysOfMonth: [1] } };
    const { expenses, repeats, splits, skipped } = read(file([
      transaction({ syncID: "PARENT", id: 1, repeatInterval }),
      transaction({ syncID: "CHILD", id: 2, parentReminderID: 1 }),
      transaction({ syncID: "SPLIT-PARENT", id: 3, repeatInterval, splitInfo: splitInfo() }),
      transaction({ syncID: "SPLIT-CHILD", id: 4, parentReminderID: 3, splitInfo: splitInfo() }),
    ]));
    expect(repeats.map((r) => [r.id, r.start])).toEqual([["PARENT", date]]);
    expect(expenses.map((e) => e.id)).toEqual(["CHILD"]);
    expect(splits.map((s) => s.id)).toEqual(["SPLIT-CHILD"]);
    expect(skipped).toBe(1);
  });

  it("creates categories it doesn't know, the same ones every time", () => {
    const data = file([
      transaction({ category: "Climbing", emoji: "🧗" }),
      transaction({ syncID: "TX-2", category: " climbing ", emoji: "🧗" }),
      transaction({ syncID: "TX-3", category: "FOOD" }),
      transaction({ syncID: "TX-4", category: "" }),
    ]);
    const { categories, expenses } = read(data);
    // The same id as when the user types this name in the app: the two are one category.
    expect(categories).toEqual([{ id: ownCategoryId("climbing"), emoji: "🧗", title: "Climbing" }]);
    // Written down, because files imported earlier point at it: it must never change.
    expect(categories[0]!.id).toBe("x1kppnue");
    expect(expenses.map((e) => e.category)).toEqual([categories[0]!.id, categories[0]!.id, "food", "general"]);
    expect(read(data)).toEqual(read(JSON.parse(JSON.stringify(data))));
  });

  it("skips broken records and says how many", () => {
    const { expenses, skipped } = read(file([
      transaction(), null, "x", {}, transaction({ syncID: "", title: "no id" }), transaction({ syncID: "A", date: "yesterday" }),
      transaction({ syncID: "B", currency: "dollars" }), transaction({ syncID: "C", amount: 0 }),
      transaction({ syncID: "D", splitInfo: splitInfo({ paidByMe: 0, totalAmount: 0, myShare: 0, friends: [] }) }),
    ]));
    expect(expenses.map((e) => e.id)).toEqual(["TX-1"]);
    expect(skipped).toBe(8);
  });
});
