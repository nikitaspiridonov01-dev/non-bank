import { describe, expect, it } from "vitest";
import { type ReceiptItem, type ScanResult, mergePhotos, totalsMatch } from "../../src/receipt/index.ts";
import { photoOrder, photoSeam, readings, sameLineOnPhotos, stitch } from "../../src/receipt/photos.ts";
import { item, names, receipt, sum } from "./helpers.ts";

const photo = (items: ReceiptItem[], total: number | null = null, rest: Partial<ScanResult> = {}): ScanResult => ({
  receipt: receipt(items, total, { storeName: "Store", currency: "RSD" }),
  confidence: "high", provider: "test", attemptedProviders: 1, poolRemaining: 500, poolLow: false, passes: 1,
  layout: "whole", ...rest,
});
const merged = (...photos: ScanResult[]) => {
  const result = mergePhotos(photos);
  return { ...result, items: result.receipt.items, total: result.receipt.totalAmount };
};

describe("screenshots of one order", () => {
  it("have one total, the printed one", () => {
    // Two real Wolt screenshots. 3 550 is only what the first one's dishes add up to; the two
    // together once gave a total of 8 114.40 and a false warning.
    const result = merged(
      photo([
        item("Ćuretina u slatko-kiselom sosu sa boranijom 300 g (Gotovo smrznuto jelo)", 1000),
        item("Pileća jetrica u pavlaki sa pire krompirom 350g (gotovo smrznuto jelo)", 720),
        item("Piletina sa pečurkama u krem sosu sa heljdom 350 g (Gotovo smrznuto jelo)", 830),
        item("Krem čorba od bundeve (Крем-суп сливочный из тыквы)", 540),
        item("Corba-pire od sociva (Суп-пюре из чечевицы)", 460),
      ], 3550),
      photo([
        item("Klasične kotlete sa heljdom i kremasto-mesnim sosom 350 g (Gotovo smrznuto jelo)", 870),
        item("Pečene ćufte sa kuvanom heljdom i paradajz povrćem 350 g (Gotovo smrznuto jelo)", 760),
        item("Тариф за сервис", 161.4),
        item("Скидки", -777),
      ], 4564.4),
    );
    expect(result.items).toHaveLength(9);
    expect(result.total).toBeCloseTo(4564.4, 3);
    expect(sum(result.items)).toBeCloseTo(4564.4, 3);
    expect(totalsMatch(result.receipt)).toBe(true);
    expect(result.confidence).toBe("high");
  });

  it("show the lines around a scroll twice, and the total confirms it", () => {
    const result = merged(
      photo([item("Apple", 100), item("Bread", 200), item("Cheese", 300)]),
      photo([item("Cheese", 300), item("Dates", 400), item("Service fee", 50)], 1050),
    );
    expect(names(result.items)).toEqual(["Apple", "Bread", "Cheese", "Dates", "Service fee"]);
    expect(result.total).toBeCloseTo(1050, 3);
    expect(result.confidence).toBe("high");
  });

  it("show them twice without any total as well", () => {
    const result = merged(
      photo([item("Apple", 100), item("Bread", 200), item("Cheese", 300)]),
      photo([item("Bread", 200), item("Cheese", 300), item("Dates", 400)]),
    );
    expect(names(result.items)).toEqual(["Apple", "Bread", "Cheese", "Dates"]);
    expect(result.total).toBeNull();
    expect(result.confidence).toBe("high");
  });

  it("don't have a total when each one's is only the sum of its own items", () => {
    const result = merged(
      photo([item("Apple", 100), item("Bread", 200), item("Cheese", 300)], 600),
      photo([item("Cheese", 300), item("Dates", 400), item("Service fee", 50)], 750),
    );
    expect(names(result.items)).toEqual(["Apple", "Bread", "Cheese", "Dates", "Service fee"]);
    expect(result.total).toBeNull();
    expect(totalsMatch(result.receipt)).toBe(true);
  });

  it("give one copy when the same one was added twice", () => {
    const lines = Array.from({ length: 14 }, (_, i) => item(`Dish ${String.fromCharCode(65 + i)} special`, 100 + i));
    const copy = lines.map((line) => item(line.name, line.total!));
    expect(names(merged(photo(lines), photo(copy)).items)).toEqual(names(lines));
  });

  it("go on through three", () => {
    const result = merged(
      photo([item("A1 item", 10), item("A2 item", 20), item("A3 item", 30)]),
      photo([item("A3 item", 30), item("B1 item", 40), item("B2 item", 50)]),
      photo([item("B2 item", 50), item("C1 item", 60), item("Fee", 5)], 215),
    );
    expect(names(result.items)).toEqual(["A1 item", "A2 item", "A3 item", "B1 item", "B2 item", "C1 item", "Fee"]);
    expect(result.total).toBeCloseTo(215, 3);
  });

  it("may show the fees and the discount on the last two", () => {
    const result = merged(
      photo([item("Apple", 100), item("Bread", 200)]),
      photo([item("Cheese", 300), item("Fee", 50), item("Discount", -20)], 630),
      photo([item("Fee", 50), item("Discount", -20)], 630),
    );
    expect(names(result.items)).toEqual(["Apple", "Bread", "Cheese", "Fee", "Discount"]);
    expect(result.total).toBeCloseTo(630, 3);
  });
});

describe("two identical lines at a seam", () => {
  const upper = () => photo([item("Burger", 900), item("Beer", 300)]);

  it("were ordered twice when the total says so", () => {
    expect(names(merged(upper(), photo([item("Beer", 300), item("Fries", 250)], 1750)).items))
      .toEqual(["Burger", "Beer", "Beer", "Fries"]);
  });

  it("are one line seen twice when the total says so", () => {
    expect(names(merged(upper(), photo([item("Beer", 300), item("Fries", 250)], 1450)).items))
      .toEqual(["Burger", "Beer", "Fries"]);
  });

  it("stay two when both are on one screenshot", () => {
    expect(names(merged(
      photo([item("Apple", 100), item("Beer", 300), item("Beer", 300)]),
      photo([item("Beer", 300), item("Beer", 300), item("Chips", 150)], 850),
    ).items)).toEqual(["Apple", "Beer", "Beer", "Chips"]);
  });

  it("are decided seam by seam", () => {
    const result = merged(
      photo([item("Soup", 400), item("Cola", 250)]),
      photo([item("Cola", 250), item("Pasta", 800)]), // seen twice
      photo([item("Pasta", 800), item("Cake", 350)], 2600), // ordered twice
    );
    expect(sum(result.items)).toBeCloseTo(2600, 3);
    expect(names(result.items)).toEqual(["Soup", "Cola", "Pasta", "Pasta", "Cake"]);
  });

  it("are found away from the seam too, when the total confirms it", () => {
    const result = merged(
      photo([item("Apple", 100), item("Bread", 200), item("Cheese", 300)]),
      photo([item("Dates", 400), item("Eggs", 50)]),
      photo([item("Bread", 200), item("Fig", 70)], 1120),
    );
    expect(sum(result.items)).toBeCloseTo(1120, 3);
    expect(names(result.items).filter((name) => name === "Bread")).toHaveLength(1);
  });
});

describe("the order of the photos", () => {
  const top = () => [item("A1 item", 10), item("A2 item", 20), item("A3 item", 30)];

  it("follows the receipt when they were picked the other way round", () => {
    const result = merged(
      photo([item("Bread", 200), item("Cheese", 300), item("Dates", 400), item("Fee", 50)], 1050),
      photo([item("Apple", 100), item("Bread", 200), item("Cheese", 300)]),
    );
    expect(names(result.items)).toEqual(["Apple", "Bread", "Cheese", "Dates", "Fee"]);
    expect(result.total).toBeCloseTo(1050, 3);
  });

  it("doesn't matter for three that add up", () => {
    const middle = [item("A3 item", 30), item("B1 item", 40), item("B2 item", 50)];
    const bottom = [item("B2 item", 50), item("C1 item", 60), item("Fee", 5)];
    const result = merged(photo(middle), photo(top()), photo(bottom, 215));
    expect(sum(result.items)).toBeCloseTo(215, 3);
    expect(result.total).toBeCloseTo(215, 3);
  });

  it("is the one in which they overlap the most", () => {
    const middle = [item("A2 item", 20), item("A3 item", 30), item("B1 item", 40), item("B2 item", 50)];
    const bottom = [item("B1 item", 40), item("B2 item", 50), item("C1 item", 60)];
    expect(photoOrder([bottom, top(), middle])).toEqual([1, 2, 0]);
    expect(photoOrder([top(), middle, bottom])).toEqual([0, 1, 2]);
  });

  it("is found for more photos than can be tried in every order", () => {
    const pages = Array.from({ length: 8 }, (_, page) =>
      [0, 1, 2].map((line) => item(`Dish number ${page * 2 + line}`, 100 + page * 2 + line)));
    const shuffled = [3, 0, 7, 5, 1, 6, 2, 4];
    const order = photoOrder(shuffled.map((page) => pages[page]!));
    expect(order.map((i) => shuffled[i])).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("a line on two photos", () => {
  it("is recognised with its name cut by the edge of the screen, and keeps the full name", () => {
    const result = merged(
      photo([item("Apple", 100), item("Krem čorba od bund", 540)]),
      photo([item("Krem čorba od bundeve (Крем-суп сливочный из тыквы)", 540), item("Dates", 400)], 1040),
    );
    expect(names(result.items)).toEqual(["Apple", "Krem čorba od bundeve (Крем-суп сливочный из тыквы)", "Dates"]);
    expect(sum(result.items)).toBeCloseTo(1040, 3);
  });

  it("is recognised when only one photo has its name in both languages", () => {
    expect(sameLineOnPhotos(
      item("Krem čorba od bundeve", 540), item("(Крем-суп) Krem čorba od bundeve", 540),
    )).toBe(true);
    expect(sameLineOnPhotos(item("Coffee", 4.5), item("Coffee", 3))).toBe(false);
    expect(sameLineOnPhotos(item("Klasične kotlete", 870), item("Pečene ćufte", 870))).toBe(false);
  });

  it("is not a seam when it is the only one and not at the edge", () => {
    expect(photoSeam([item("Beer", 300), item("Chips", 150)], [item("Beer", 300), item("Fries", 250)]).run).toBe(0);
  });

  it("is not a seam in a pair with other lines on both sides", () => {
    expect(photoSeam(
      [item("Piletina", 830), item("Beer", 300), item("Cola", 250), item("Krem", 540)],
      [item("Voda", 180), item("Piletina", 830), item("Beer", 300), item("Kafa", 220)],
    ).run).toBe(0);
  });

  it("doesn't cost the one next to it that the other photo missed", () => {
    expect(names(stitch([
      [item("Apple", 100), item("Bread", 200), item("Cheese", 300)],
      [item("Xylo", 80), item("Bread", 200), item("Cheese", 300), item("Dates", 400)],
    ]))).toEqual(["Apple", "Bread", "Cheese", "Xylo", "Dates"]);
  });
});

describe("the result", () => {
  it("still doesn't add up when something was misread", () => {
    const result = merged(
      photo([item("Apple", 100), item("Bread", 200)]),
      photo([item("Cheese", 380), item("Dates", 400)], 1000),
    );
    expect(result.total).toBeCloseTo(1000, 3);
    expect(sum(result.items)).toBeCloseTo(1080, 3);
    expect(totalsMatch(result.receipt)).toBe(false);
    expect(result.confidence).toBe("medium");
  });

  it("is one bill for different receipts photographed together", () => {
    const result = merged(
      photo([item("Milk", 120), item("Eggs", 250)], 370),
      photo([item("Soap", 90), item("Towel", 400)], 490),
    );
    expect(names(result.items)).toEqual(["Milk", "Eggs", "Soap", "Towel"]);
    expect(result.total).toBeCloseTo(860, 3);
  });

  it("is the photo itself when there is only one", () => {
    const only = photo([item("Apple", 100), item("Bread", 200)], 999);
    expect(mergePhotos([only])).toBe(only);
    expect(() => mergePhotos([])).toThrow(RangeError);
  });

  it("says how the photo that needed the most was read", () => {
    const framed = photo([item("Apple", 100)], null, { layout: "framed", passes: 3 });
    const tiled = photo([item("Bread", 200)], 300, { layout: "tiled", poolRemaining: 12, poolLow: true });
    const milk = photo([item("Milk", 50)]);
    expect(merged(milk, framed, tiled)).toMatchObject({ layout: "framed", passes: 3, poolRemaining: 12, poolLow: true });
    expect(merged(milk, tiled).layout).toBe("tiled");
    expect(merged(milk, photo([item("Egg", 20)])).layout).toBe("whole");
  });
});

describe("a row that the edge of a photo cut in two", () => {
  // Printed as a name and, under it, its numbers. The top photo ends with the name of the water,
  // the bottom one starts with its numbers.
  const upper = () => [item("Hleb Sava 500g", 69.99), item("Sok Next jabuka 1l", 169.99)];
  const lower = () => [item("Cokolada Milka 80g", 279.98), item("Kafa Grand Gold 200g", 399.99)];
  const water = { quantity: 6, price: 64.99, total: 389.94 };
  const cut = { name: { above: null, below: "Voda Rosa 1,5l/KOM (Ђ)" }, numbers: { above: water, below: null } };
  const total = 69.99 + 169.99 + 389.94 + 279.98 + 399.99;

  it("is one line again, between the two photos", () => {
    const result = merged(photo(upper(), null, { edges: cut.name }), photo(lower(), total, { edges: cut.numbers }));
    expect(names(result.items)).toEqual(["Hleb Sava 500g", "Sok Next jabuka 1l", "Voda Rosa 1,5l/KOM (Ђ)", "Cokolada Milka 80g", "Kafa Grand Gold 200g"]);
    expect(result.items[2]).toMatchObject({ ...water, assignees: [], forcedKind: null });
    expect(sum(result.items)).toBeCloseTo(total, 2);
    expect(result.confidence).toBe("high");
    expect(result.edges).toBeUndefined();
  });

  it("is one line also where nothing says what the receipt comes to", () => {
    const result = merged(photo(upper(), null, { edges: cut.name }), photo(lower(), null, { edges: cut.numbers }));
    expect(names(result.items)).toHaveLength(5);
    expect(sum(result.items)).toBeCloseTo(total, 2);
  });

  it("tells the order of the photos, whichever was picked first", () => {
    const [top, bottom] = [upper(), lower()];
    expect(photoOrder([bottom, top], [cut.numbers, cut.name])).toEqual([1, 0]);
    expect(photoOrder([top, bottom], [cut.name, cut.numbers])).toEqual([0, 1]);
    const result = merged(photo(bottom, total, { edges: cut.numbers }), photo(top, null, { edges: cut.name }));
    expect(names(result.items)).toEqual(["Hleb Sava 500g", "Sok Next jabuka 1l", "Voda Rosa 1,5l/KOM (Ђ)", "Cokolada Milka 80g", "Kafa Grand Gold 200g"]);
  });

  it("needs both halves: a name alone or numbers alone are of rows that are whole on the other photo", () => {
    expect(names(merged(photo(upper(), null, { edges: cut.name }), photo(lower(), total - 389.94)).items)).toHaveLength(4);
    expect(names(merged(photo(upper()), photo(lower(), total - 389.94, { edges: cut.numbers })).items)).toHaveLength(4);
  });

  it("is not made of the halves of two rows where the photos overlap", () => {
    // The bottom photo starts with the numbers of the juice, which the top one has whole; the top one ends
    // with the name of the chocolate, which the bottom one has whole.
    const juice = { quantity: 1, price: 169.99, total: 169.99 };
    const result = merged(
      photo(upper(), null, { edges: { above: null, below: "Cokolada Milka 80g" } }),
      photo(lower(), total - 389.94, { edges: { above: juice, below: null } }),
    );
    expect(names(result.items)).toEqual(["Hleb Sava 500g", "Sok Next jabuka 1l", "Cokolada Milka 80g", "Kafa Grand Gold 200g"]);
    expect(result.confidence).toBe("high");
  });

  it("is still tried the other way when the total says so", () => {
    // Two bags at the same price, one after the other: by its numbers the second looks like the first seen twice.
    const bag = { quantity: 1, price: 9.99, total: 9.99 };
    const top = [item("Hleb Sava 500g", 69.99), item("Kesa tregerica", 9.99)];
    const result = merged(
      photo(top, null, { edges: { above: null, below: "Kesa tregerica" } }),
      photo(lower(), 69.99 + 9.99 + 9.99 + 279.98 + 399.99, { edges: { above: bag, below: null } }),
    );
    expect(names(result.items)).toEqual(["Hleb Sava 500g", "Kesa tregerica", "Kesa tregerica", "Cokolada Milka 80g", "Kafa Grand Gold 200g"]);
    expect(result.confidence).toBe("high");
  });

  it("is no line when it is the label of a total, and is one when a product has such a word in its name", () => {
    const numbers = { quantity: 1, price: 919.95, total: 919.95 };
    const ending = (below: string) => merged(
      photo(upper(), null, { edges: { above: null, below } }), photo(lower(), null, { edges: { above: numbers, below: null } }),
    ).items;
    expect(names(ending("Укупан износ:"))).toHaveLength(4);
    expect(names(ending("TOTAL"))).toHaveLength(4);
    expect(names(ending("Colgate Total 75ml"))[2]).toBe("Colgate Total 75ml");
  });

  it("is added to a photo that has nothing else on it", () => {
    const result = merged(photo(upper(), null, { edges: cut.name }), photo([], 69.99 + 169.99 + 389.94, { edges: cut.numbers }));
    expect(names(result.items)).toEqual(["Hleb Sava 500g", "Sok Next jabuka 1l", "Voda Rosa 1,5l/KOM (Ђ)"]);
    expect(result.total).toBeCloseTo(629.92, 2);
    expect(result.confidence).toBe("high");
  });
});

describe("the photo with the receipt's total on it", () => {
  const top = () => [item("Hleb Sava 500g", 69.99), item("Sok Next jabuka 1l", 169.99)];
  const bottom = () => [item("Cokolada Milka 80g", 279.98), item("Kafa Grand Gold 200g", 399.99)];
  const total = 69.99 + 169.99 + 279.98 + 399.99;

  it("is the bottom of the receipt, also when it was picked first and shares no line with the other", () => {
    const result = merged(photo(bottom(), total), photo(top()));
    expect(names(result.items)).toEqual(["Hleb Sava 500g", "Sok Next jabuka 1l", "Cokolada Milka 80g", "Kafa Grand Gold 200g"]);
    expect(result.confidence).toBe("high");
  });

  it("stays where it was picked when every photo has a total of its own: those are different receipts", () => {
    const result = merged(photo(bottom(), 279.98 + 399.99), photo(top(), 69.99 + 169.99));
    expect(names(result.items)).toEqual(["Cokolada Milka 80g", "Kafa Grand Gold 200g", "Hleb Sava 500g", "Sok Next jabuka 1l"]);
    expect(result.total).toBeCloseTo(total, 2);
  });

  it("goes last among the ways to join the photos, unless nothing says which has it", () => {
    const [first] = readings([bottom(), top()], { last: 0 });
    expect(names(first!.lines)[0]).toBe("Hleb Sava 500g");
    expect(readings([bottom(), top()])[0]!.lines.map((line) => line.name)[0]).toBe("Cokolada Milka 80g");
  });

  it("stays first where the next photo goes on from it: a screen can show its total above the list", () => {
    // A screenshot of an order with what it comes to in its header, and the next one, which repeats its last dish.
    const first = [item("Pileća supa", 390), item("Gulaš sa pireom", 1150)];
    const second = [item("Gulaš sa pireom", 1150), item("Palačinke sa džemom", 420)];
    const result = merged(photo(first, 390 + 1150 + 420), photo(second));
    expect(names(result.items)).toEqual(["Pileća supa", "Gulaš sa pireom", "Palačinke sa džemom"]);
    expect(result.confidence).toBe("high");
    // And where a line was misread so that nothing adds up, the list is still in the order of the screens.
    const off = merged(photo(first, 390 + 1150 + 420), photo([item("Gulaš sa pireom", 1150), item("Palačinke sa džemom", 480)]));
    expect(names(off.items)).toEqual(["Pileća supa", "Gulaš sa pireom", "Palačinke sa džemom"]);
    expect(off.confidence).toBe("medium");
  });

  it("is one receipt with the other photo where a row was cut in two between them", () => {
    // Both have a total: with nothing shared these would be two receipts, and the bill their sum.
    const cut = { quantity: 6, price: 64.99, total: 389.94 };
    const result = merged(
      photo(top(), 239.98, { edges: { above: null, below: "Voda Rosa 1,5l" } }),
      photo(bottom(), total + 389.94, { edges: { above: cut, below: null } }),
    );
    expect(names(result.items)).toHaveLength(5);
    expect(result.total).toBeCloseTo(total + 389.94, 2);
    expect(result.confidence).toBe("high");
  });
});
