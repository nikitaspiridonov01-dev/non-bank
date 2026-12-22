import { describe, expect, it } from "vitest";
import { cleanReceipt, dropStrayTotals, withoutFiscalSuffix } from "../../src/receipt/clean.ts";
import { type ReceiptItem, lineTotal, totalsMatch } from "../../src/receipt/index.ts";
import { DM_LINES, DM_TOTAL } from "./dmReceipt.ts";
import { item, names, receipt, sum, totalsOnly } from "./helpers.ts";

const cleaned = (items: ReceiptItem[], total: number | null = null) => cleanReceipt(receipt(items, total)).items;

describe("lines that aren't items", () => {
  it("are dropped by their name, but a fee is kept", () => {
    expect(names(cleaned([
      item("Burger", 10), item("TOTAL", 18), item("Service charge", 3), item("Card **** 1234", 18), item("Fries", 5),
    ], 18))).toEqual(["Burger", "Service charge", "Fries"]);
  });

  it("are dropped at the end when they explain the excess exactly", () => {
    // The salad costs the same as the stray line, but stands above it.
    expect(names(cleaned([
      item("Pizza", 100), item("Wine", 80), item("Salad", 20), item("Mystery line", 20),
    ], 200))).toEqual(["Pizza", "Wine", "Salad"]);
  });

  it("are not looked for when the total itself was misread", () => {
    // "11.243,86" read as 1243.86: fitting the items to it would delete real ones.
    expect(cleaned([
      item("Maslinovo ulje", 1500), item("Rib eye steak", 3000), item("Maline", 800), item("Kinder cokolada", 200),
      item("Šargarepa 500g", 150), item("Paprika Mix", 350), item("Borovnica 250g", 1200), item("Pečeni pistaci", 1800),
      item("Ementaler sir", 2000),
    ], 1244)).toHaveLength(9);
  });

  it("are not looked for when the items already add up", () => {
    expect(cleaned([item("Coffee", 3), item("Croissant", 4)], 7)).toHaveLength(2);
  });

  it("are not looked for without a total", () => {
    expect(cleaned([item("Coffee", 3), item("Croissant", 4), item("Bread", 5)])).toHaveLength(3);
  });

  it("don't include the only line there is", () => {
    expect(cleaned([item("Big bill", 100)], 50)).toHaveLength(1);
  });

  it("are dropped by name and by amount together", () => {
    const items = cleaned([
      item("Burger", 10), item("Fries", 5), item("Drink", 3), item("TOTAL", 22), item("Tax", 4),
    ], 18);
    expect(names(items)).toEqual(["Burger", "Fries", "Drink"]);
    expect(sum(items)).toBeCloseTo(18);
  });

  it("are dropped in a language the keywords don't cover", () => {
    expect(names(cleaned([
      item("Φέτα 400g", 300), item("Ελιές", 200), item("Ψωμί", 100), item("Σύνολο", 600), item("Κάρτα", 600),
    ], 600))).toEqual(["Φέτα 400g", "Ελιές", "Ψωμί"]);
  });

  it("are only looked for among the last ones", () => {
    // The lemon on top costs exactly the excess.
    const items = [
      item("Limun", 20), item("Pizza", 100), item("Wine", 80), item("Pasta", 55), item("Salad", 45), item("Water", 30),
    ];
    expect(dropStrayTotals(items, 310)).toHaveLength(6);
  });

  it("may be a little off when they are as large as the receipt", () => {
    // Rounded for cash: the items add up to 59.70.
    const items = [item("Kaffe", 32.4), item("Bulle", 27.3), item("Summa", 60)];
    expect(names(dropStrayTotals(items, 60))).toEqual(["Kaffe", "Bulle"]);
  });
});

describe("nothing that was bought is dropped to make the sum fit", () => {
  it("when a price was misread", () => {
    const result = cleanReceipt(receipt([
      item("Sir gauda 300g", 559.99), // printed 459.99
      item("Mleko 1L", 149.99), item("Hleb beli", 89.99), item("Jogurt 1kg", 179.99),
    ], 879.96));
    expect(result.items).toHaveLength(4);
    expect(totalsMatch(result)).toBe(false);
  });

  it("when a discount was missed", () => {
    // 60 off at the till: the roll and the bag together are close to it.
    expect(cleaned([
      item("Piletina 1kg", 899.99), item("Kifla", 45), item("Kesa", 10), item("Sok 1L", 189.99),
    ], 1084.98)).toHaveLength(4);
  });
});

describe("discounts", () => {
  it("are not what a positive line with a marketing word is", () => {
    // Once shown as −380, which left 590 of 1350.
    const items = cleaned([item("Chicken Bucket", 770), item("Drinks", 200), item("Super Deal", 380)], 1350);
    expect(items).toHaveLength(3);
    expect(lineTotal(items[2]!)).toBe(380);
    expect(sum(items)).toBeCloseTo(1350);
  });

  it("are not what a positive line with a real word for a discount is", () => {
    const items = cleaned([item("Pasta", 100), item("Discount bundle", 50)], 150);
    expect(lineTotal(items[1]!)).toBe(50);
    expect(sum(items)).toBeCloseTo(150);
  });

  it("stay negative when they already are", () => {
    const items = cleaned([item("Pizza", 20), item("Скидка", -5)], 15);
    expect(lineTotal(items[1]!)).toBe(-5);
  });

  it("are never taken for a stray total", () => {
    expect(names(cleaned([item("Pizza", 100), item("Скидка", -10), item("Mystery", 30)], 90)))
      .toEqual(["Pizza", "Скидка"]);
  });

  it("can't be all there is on a receipt", () => {
    expect(cleaned([item("OPENAI *CHATGPT SUBSCR", -20)]).map(lineTotal)).toEqual([20]);
    expect(cleaned([item("Coffee", -3), item("Bread", -4)], 7).map(lineTotal)).toEqual([3, 4]);
    expect(cleaned([item("Coffee", 3), item("Popust", -1)], 2).map(lineTotal)).toEqual([3, -1]);
  });
});

describe("products named like labels", () => {
  it("are kept when the receipt adds up with them", () => {
    const products = [
      "Colgate Total 75ml", "Table salt 1kg", "Greeting card", "Supa od mesa", "SIM kartica", "Merci", "Bus ticket",
      "Hleb beli",
    ];
    expect(names(cleaned(products.map((name, i) => item(name, 100 + i * 10)), 1080))).toEqual(products);
  });

  it("are told apart by their name when the total can't decide", () => {
    // Sales tax on top: 30.48 + 2.44, which no reading of the lines gives.
    expect(names(cleaned([
      item("Table salt", 1.99), item("Gift card", 25), item("Eggs", 3.49), item("Subtotal", 30.48), item("Change", 7.08),
    ], 32.92))).toEqual(["Table salt", "Gift card", "Eggs"]);
  });

  it("are not payment lines with extra words", () => {
    expect(names(cleaned([
      item("Burger", 10), item("Fries", 8), item("Card payment", 18), item("Change due", 2),
    ], 18))).toEqual(["Burger", "Fries"]);
  });

  it("are not a bare label the receipt adds up without", () => {
    expect(names(cleaned([item("Merci", 459.99), item("Mleko", 149.99), item("Ukupno", 609.98)], 609.98)))
      .toEqual(["Merci", "Mleko"]);
  });

  it("are not tax lines, whatever the total says", () => {
    expect(names(cleaned([item("Dinner", 42.5), item("Tip", 9), item("Sales tax", 3.51)], 55.01)))
      .toEqual(["Dinner", "Tip"]);
  });

  it("are told apart by their name on one part of a receipt, whose total is not its own", () => {
    const part = receipt([
      item("Table salt", 100),
      item("Brot", 5000), // costs what the receipt totals
      item("Card payment", 5000), item("UKUPNO", 5000),
    ], 5000);
    expect(names(cleanReceipt(part, false).items)).toEqual(["Table salt", "Brot"]);
  });
});

describe("the code fiscal printers put after a name", () => {
  it("goes with its unit and tax letter", () => {
    const line = withoutFiscalSuffix(item("Nutella sladoled/KOM/9004375 (Б)", 549));
    expect(line.name).toBe("Nutella sladoled");
    expect(line.total).toBe(549);
  });

  it("goes without a unit", () => {
    expect(withoutFiscalSuffix(item("Paprika Mix, süß/0082531 (E)", 120)).name).toBe("Paprika Mix, süß");
  });

  it("is not a slash or a bracket in an ordinary name", () => {
    for (const name of ["5/8 inch bolt", "Vitamin C (E)", "Milk 1L"]) {
      expect(withoutFiscalSuffix(item(name, 3)).name).toBe(name);
    }
  });

  it("doesn't get the line dropped as a phone number", () => {
    expect(names(cleaned([
      item("Nutella sladoled/KOM/9004375 (Б)", 549), item("Rib eye steak/KG/9004639 (E)", 1200),
    ]))).toEqual(["Nutella sladoled", "Rib eye steak"]);
  });
});

it("keeps every line of a real receipt that adds up", () => {
  const items = cleaned(totalsOnly(DM_LINES), DM_TOTAL);
  expect(names(items)).toEqual(DM_LINES.map(([name]) => name));
  expect(sum(items)).toBeCloseTo(DM_TOTAL, 3);
});
