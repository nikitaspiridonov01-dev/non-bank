import { describe, expect, it } from "vitest";
import {
  type ParsedReceipt, classifyKind, formatQuantity, isUsable, itemKind, lineTotal, makeItem, newItemId,
} from "../../src/receipt/index.ts";
import { headerOf } from "../../src/receipt/items.ts";

describe("the kind of a line", () => {
  it("is an item when it was paid for, whatever marketing word it has", () => {
    // "Super Deal 380,00" was once shown as −380 and broke the total.
    for (const [name, amount] of [
      ["Super Deal", 380], ["Combo Meal", 12.99], ["Lunch Deal", 8.5], ["Offer of the day", 5], ["Family Bundle", 24],
      ["Promo Box", 15],
    ] as const) expect(classifyKind(name, amount), name).toBe("item");
  });

  it("is an item when it was paid for, even with a real word for a discount", () => {
    expect(classifyKind("Discount package", 50)).toBe("item");
    expect(classifyKind("Скидочный набор", 200)).toBe("item");
  });

  it("is a discount when it lowers the total, whatever it is called", () => {
    expect(classifyKind("Super Deal", -380)).toBe("discount");
    expect(classifyKind("Anything at all", -5)).toBe("discount");
    expect(classifyKind("Member benefit", -1)).toBe("discount");
  });

  it("is a discount by name when there is no amount to go by", () => {
    expect(classifyKind("Loyalty discount", -30)).toBe("discount");
    expect(classifyKind("Скидка по карте", -50)).toBe("discount");
    expect(classifyKind("Voucher AB12", 0)).toBe("discount");
  });

  it("is a fee for a service fee, and an item for a tip that was read off the receipt", () => {
    expect(classifyKind("Service fee", 3.5)).toBe("fee");
    expect(classifyKind("Tip", 10)).toBe("item");
  });

  it("is an item for anything else", () => {
    expect(classifyKind("Cappuccino", 4.5)).toBe("item");
    expect(classifyKind("Burger Deluxe", 12.99)).toBe("item");
  });

  it("is a tip only when it was marked as one", () => {
    expect(itemKind(makeItem({ name: "Tips", total: 10 }))).toBe("item");
    expect(itemKind(makeItem({ name: "Tips", total: 10, forcedKind: "tip" }))).toBe("tip");
  });
});

describe("what several reads of one receipt say about it", () => {
  const says = (fields: Partial<ParsedReceipt>): ParsedReceipt =>
    ({ storeName: null, date: null, items: [], totalAmount: null, currency: null, suggestedCategory: null, language: null, ...fields });

  it("is what the first one says that knows", () => {
    expect(headerOf([says({ storeName: " ", currency: "RSD" }), says({ storeName: "Maxi", currency: "EUR", language: "sr" })]))
      .toEqual({ storeName: "Maxi", date: null, currency: "RSD", suggestedCategory: null, language: "sr" });
    expect(headerOf([])).toEqual({ storeName: null, date: null, currency: null, suggestedCategory: null, language: null });
  });

  it("is the date with the time, where one of them has it: the top has the day, the foot the hour", () => {
    expect(headerOf([says({}), says({ date: "2026-12-24" }), says({ date: "2026-12-24 19:42" })]).date).toBe("2026-12-24 19:42");
    expect(headerOf([says({ date: "2026-12-24" }), says({ date: "2026-12-25" })]).date).toBe("2026-12-24");
  });
});

describe("the amount of a line", () => {
  it("is the printed total, or quantity times price without one", () => {
    expect(lineTotal(makeItem({ name: "A", quantity: 2, price: 10, total: 19 }))).toBe(19);
    expect(lineTotal(makeItem({ name: "A", quantity: 2, price: 10 }))).toBe(20);
    expect(lineTotal(makeItem({ name: "A", quantity: 2, price: 10, total: 0 }))).toBe(20);
    expect(lineTotal(makeItem({ name: "A", price: -10 }))).toBe(-10);
    expect(lineTotal(makeItem({ name: "A", quantity: 0, price: 10 }))).toBe(0);
    expect(lineTotal(makeItem({ name: "A" }))).toBe(0);
  });

  it("has to be there, like the name, for the line to be of use", () => {
    expect(isUsable(makeItem({ name: "Скидка", total: -5 }))).toBe(true);
    expect(isUsable(makeItem({ name: "Bread", price: 3 }))).toBe(true);
    expect(isUsable(makeItem({ name: "Bread", price: 0, total: 0 }))).toBe(false);
    expect(isUsable(makeItem({ name: "  ", total: 5 }))).toBe(false);
  });
});

it("writes quantities without trailing zeros", () => {
  expect([1, 2, 10, 1234567, 1.5, 0.25, 0.746, 1 / 3].map(formatQuantity))
    .toEqual(["1", "2", "10", "1234567", "1.5", "0.25", "0.746", "0.333333"]);
});

it("never gives two lines the same id", () => {
  expect(new Set(Array.from({ length: 1000 }, newItemId)).size).toBe(1000);
  let n = 0;
  expect(makeItem({ name: "A" }, () => `line${n++}`).id).toBe("line0");
});
