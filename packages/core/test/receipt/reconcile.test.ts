import { describe, expect, it } from "vitest";
import { type ReceiptItem, makeItem, totalsMatch } from "../../src/receipt/index.ts";
import { correctedTotal, fixedByQuantity, repaired, secondReadSettles } from "../../src/receipt/reconcile.ts";
import { closerToTotal, totalGap } from "../../src/receipt/total.ts";
import { DM_LINES, DM_TOTAL } from "./dmReceipt.ts";
import { type Row, item, names, receipt, sum, totalsOnly } from "./helpers.ts";
import { MAXI_BOTTOM, MAXI_TOP, MAXI_TOTAL, maxiLines } from "./maxiReceipt.ts";

/** A read with these amounts; the names don't matter. */
const read = (amounts: number[], total: number | null, currency: string | null = "RSD") =>
  receipt(amounts.map((amount, i) => item(`Item ${i}`, amount)), total, { currency });

describe("the items match the total", () => {
  it("when there is no total", () => {
    expect(totalsMatch(read([1], null))).toBe(true);
  });

  it("when the total is zero", () => {
    expect(totalsMatch(read([1], 0))).toBe(true);
  });

  it("when they add up to it", () => {
    expect(totalsMatch(read([100, 50], 150))).toBe(true);
  });

  it("within 1 %", () => {
    expect(totalsMatch(read([150.5], 150))).toBe(true);
  });

  it("within 0.50 on a small receipt", () => {
    expect(totalsMatch(read([5.4], 5))).toBe(true);
  });

  it("but not when they are far off", () => {
    expect(totalsMatch(read([200], 150))).toBe(false);
  });

  it("counting quantity times price where the line has no total", () => {
    expect(totalsMatch(receipt([makeItem({ name: "A", quantity: 3, price: 10 })], 30))).toBe(true);
  });
});

describe("the gap to the total", () => {
  it("is endless without a total", () => {
    expect(totalGap(read([100, 50.5], 150.5))).toBeCloseTo(0, 9);
    expect(totalGap(read([100, 60], 150))).toBeCloseTo(10, 9);
    expect(totalGap(read([100], null))).toBe(Infinity);
    expect(totalGap(read([100], 0))).toBe(Infinity);
  });

  // A real receipt: read in bands it came to 5 848.77 instead of 3 805.83.
  it("keeps the read of the whole photo when that adds up", () => {
    const whole = read([
      449.98, 184.99, 169.99, 374.99, 197.99, 217.99, 399.99, 169.99, 35.98, 52.99, 506.99, 607.99, 219.99, 124.99,
      90.99,
    ], 3805.83);
    const bands = read([
      449.98, 184.99, 184.99, 169.99, 374.99, 197.99, 169.99, 374.99, 197.99, 217.99, 399.99, 169.99, 35.98, 52.99,
      506.99, 607.99, 506.99, 607.99, 219.99, 124.99, 90.99,
    ], 3805.83);
    expect(totalGap(whole)).toBeCloseTo(0, 3);
    expect(totalGap(bands)).toBeCloseTo(2042.94, 3);
    expect(closerToTotal(bands, whole)).toBe(false);
  });

  it("takes the bands when they add up and the whole photo doesn't", () => {
    expect(closerToTotal(read([449.98, 184.99, 169.99], 804.96), read([449.98, 184.99, 184.99, 169.99], 805))).toBe(true);
  });

  it("keeps the whole photo on a tie or without a total", () => {
    expect(closerToTotal(read([10, 20], 31), read([10, 22], 31))).toBe(false);
    expect(closerToTotal(read([10, 20], null), read([10, 25], 31))).toBe(false);
  });
});

describe("a second read replaces the first", () => {
  // The first read missed the line of 89.99.
  const first = read([149.99, 179.99], 419.97);

  it("when it adds up to the same total", () => {
    expect(secondReadSettles(read([149.99, 89.99, 179.99], 419.97), first)).toBe(true);
  });

  it("but not when it is off as well", () => {
    expect(secondReadSettles(read([149.99, 99.99, 179.99], 419.97), first)).toBe(false);
    expect(secondReadSettles(read([], 419.97), first)).toBe(false);
  });

  it("nor when it read another total", () => {
    // Tax under the subtotal: 46.01 was paid. A read that takes 42.50 for the total adds up too.
    const taxed = read([30, 12.5], 46.01);
    expect(secondReadSettles(read([30, 12.5], 42.5), taxed)).toBe(false);
    expect(secondReadSettles(read([30, 12.5], null), taxed)).toBe(false);
  });
});

describe("a second read corrects the first one's total", () => {
  it("that was read too low", () => {
    expect(correctedTotal(read([149.99, 89.99, 179.99], 410.97), read([149.99, 89.99, 179.99], 419.97)))
      .toBeCloseTo(419.97, 3);
    // Below its items a total is wrong in any currency.
    expect(correctedTotal(read([30, 12.5], 40, "USD"), read([30, 12.5], 42.5, "USD"))).not.toBeNull();
  });

  it("that was read too high", () => {
    // The cash that was handed over, taken for the total.
    expect(correctedTotal(read([1200, 494.38], 2000), read([1200, 494.38], 1694.38))).toBeCloseTo(1694.38, 3);
  });

  it("unless the gap is the price of a line in the list: both missed its repeat", () => {
    const amounts = [22.5, 134.1, 535.5, 269.1, 269.1];
    const second = read(amounts, 1230.3);
    expect(correctedTotal(read(amounts, 1252.8), second)).toBeNull();
    // A gap that no line explains is still a misread total.
    expect(correctedTotal(read(amounts, 1260.3), second)).toBeCloseTo(1230.3, 3);
  });

  it("unless tax may have been added on top", () => {
    for (const currency of ["USD", "CAD", "usd", null]) {
      expect(correctedTotal(read([30, 12.5], 46.01, currency), read([30, 12.5], 42.5, currency)), `${currency}`)
        .toBeNull();
    }
  });

  it("only when all three other figures agree", () => {
    const first = read([149.99, 89.99, 179.99], 410.97);
    // A discount both missed: the second read has the real, lower total.
    expect(correctedTotal(first, read([149.99, 89.99, 179.99], 399.97))).toBeNull();
    // The second read's items are off.
    expect(correctedTotal(first, read([149.99, 99.99, 179.99], 419.97))).toBeNull();
    // The same total as the first: then it is about the items.
    expect(correctedTotal(first, read([149.99, 80.99, 179.99], 410.97))).toBeNull();
  });
});

describe("a missed line is put back from another read", () => {
  const rows = (lines: readonly Row[], total: number | null) => receipt(totalsOnly(lines), total);
  const withoutSecondBag = DM_LINES.filter((_, i) => i !== 7);
  const milk: Row = ["Mleko 1L", 149.99];
  const bread: Row = ["Hleb beli", 89.99];
  const yoghurt: Row = ["Jogurt 1kg", 179.99];
  const all = ["Mleko 1L", "Hleb beli", "Jogurt 1kg"];

  it("even when that read is off somewhere else", () => {
    // Read in bands: three lines got their neighbour's price and the last line came twice.
    const bands = DM_LINES.map(([name, total]): [string, number] => [name, total]);
    bands[24]![1] = 170.1;
    bands[25]![1] = 121.5;
    bands[26]![1] = 143.1;
    bands.push(bands[34]!);
    const fixed = repaired(rows(withoutSecondBag, DM_TOTAL), rows(bands, DM_TOTAL));
    expect(names(fixed!.items)).toEqual(DM_LINES.map(([name]) => name));
    expect(sum(fixed!.items)).toBeCloseTo(DM_TOTAL, 3);
  });

  it("where the other read has it", () => {
    const fixed = (own: Row[], otherTotal: number | null) =>
      repaired(rows(own, 419.97), rows([milk, bread, yoghurt], otherTotal))!.items;
    expect(names(fixed([milk, yoghurt], 419.97))).toEqual(all);
    expect(names(fixed([bread, yoghurt], null))).toEqual(all);
    expect(names(fixed([milk, bread], 419.97))).toEqual(all);
  });

  it("when it is a discount", () => {
    const fixed = repaired(
      rows([milk, yoghurt], 299.98),
      rows([milk, ["Popust", -30], yoghurt, ["Kesa", 5]], 299.98),
    );
    expect(names(fixed!.items)).toEqual(["Mleko 1L", "Popust", "Jogurt 1kg"]);
  });

  it("as a line of its own, with an id from the given generator", () => {
    const fixed = repaired(rows([milk], 299.98), rows([milk, milk], 299.98), () => "new")!.items;
    expect(fixed).toHaveLength(2);
    expect(fixed[1]!.id).toBe("new");
    expect(fixed[0]!.id).not.toBe("new");
  });

  it("with its own amount, when it is almost the one of a line in the list", () => {
    const fixed = repaired(rows([["Orbit gum", 80.1], milk], 310.79), rows([["ORBIT GUM", 80.1], ["ORBIT GUM", 80.7], milk], 310.79))!;
    expect(fixed.items.map(({ name, total }) => [name, total])).toEqual([["Orbit gum", 80.1], ["Orbit gum", 80.7], milk]);
  });

  it("only when the receipt adds up with it", () => {
    const short = rows([milk, yoghurt], 419.97);
    // The other read's extra line doesn't close the gap.
    expect(repaired(short, rows([milk, ["Hleb beli", 99.99], yoghurt], 419.97))).toBeNull();
    // It read another total.
    expect(repaired(short, rows([milk, bread, yoghurt], 429.97))).toBeNull();
    // It has nothing more.
    expect(repaired(short, rows([milk, yoghurt], 419.97))).toBeNull();
    // A read that adds up, or has no total, needs nothing.
    expect(repaired(rows([milk], 149.99), rows([milk, ["Hleb", 10]], 149.99))).toBeNull();
    expect(repaired(rows([milk], null), rows([milk, ["Hleb", 10]], 159.99))).toBeNull();
  });

  it("not next to the read's own line at another price: that line gets the other amount", () => {
    const fixed = repaired(
      rows([milk, ["Jogurt 1kg", 119.99]], 329.98),
      rows([milk, ["Jogurt 1kg", 60], yoghurt], 329.98),
    );
    expect(fixed!.items.map(({ name, total }) => [name, total])).toEqual([milk, yoghurt]);
  });

  it("not when different lines would do; identical ones are one answer", () => {
    expect(repaired(rows([milk], 179.99), rows([milk, ["Hleb beli", 30], ["Kifla", 30]], 179.99))).toBeNull();
    const gum: Row = ["Orbit WHITE SPEARMINT 14g/KOM", 80.1];
    expect(repaired(rows([gum], 160.2), rows([gum, gum, gum], 160.2))!.items).toHaveLength(2);
  });
});

describe("a wrong amount is put right from another read", () => {
  const amounts = (lines: readonly ReceiptItem[]) => lines.map(({ total }) => total);
  const maxi = (misread: Parameters<typeof maxiLines>[1]) =>
    receipt([...maxiLines(MAXI_TOP), ...maxiLines(MAXI_BOTTOM, misread)], MAXI_TOTAL);
  const printed = amounts(maxi({}).items);

  it("even when that read has another line wrong", () => {
    const first = maxi({ "Jagoda 250g": { quantity: 1, total: 329.99 } });
    const second = maxi({ "Kafa tradicionalna Jacobs 200g": { quantity: 1, total: 459.99 } });
    const fixed = repaired(first, second)!;
    expect(amounts(fixed.items)).toEqual(printed);
    expect(fixed.items[25]).toMatchObject({ id: first.items[25]!.id, name: "Jagoda 250g", quantity: 2, price: 329.99 });
    expect(amounts(repaired(second, first)!.items)).toEqual(printed);
  });

  it("whose names are different, by the place in the list", () => {
    const first = receipt(totalsOnly([["Mleko", 149.99], ["HLEB BELI", 98.99], ["Jogurt", 179.99]]), 419.97);
    const second = receipt(totalsOnly([["Mleko", 149.99], ["Vekna 500 g", 89.99], ["Jogurt", 197.99]]), 419.97);
    const fixed = repaired(first, second)!;
    expect(names(fixed.items)).toEqual(names(first.items));
    expect(amounts(fixed.items)).toEqual([149.99, 89.99, 179.99]);
  });

  it("for up to three lines at once", () => {
    const lines = (...totals: number[]) => receipt(totals.map((total, i) => item(`Product number ${i}`, total)), 1500);
    expect(amounts(repaired(lines(100, 201, 303, 405, 500), lines(100, 200, 300, 400, 999))!.items))
      .toEqual([100, 200, 300, 400, 500]);
    expect(repaired(lines(101, 203, 307, 415, 500), lines(100, 200, 300, 400, 999))).toBeNull();
  });

  it("not when correcting either of two lines would do", () => {
    const lines = (...totals: number[]) => receipt(totals.map((total, i) => item(`Product number ${i}`, total)), 330);
    expect(repaired(lines(110, 220, 10), lines(100, 210, 25))).toBeNull();
  });
});

describe("a unit price taken for the amount is put right by the quantity", () => {
  const maxi = (misread: Parameters<typeof maxiLines>[1], total: number | null = MAXI_TOTAL) =>
    receipt([...maxiLines(MAXI_TOP), ...maxiLines(MAXI_BOTTOM, misread)], total);
  const strawberries = { "Jagoda 250g": { total: 329.99 } };

  it("when the receipt adds up with it", () => {
    const read = maxi(strawberries);
    const fixed = fixedByQuantity(read)!;
    expect(sum(fixed.items)).toBeCloseTo(MAXI_TOTAL, 3);
    expect(fixed.items[25]).toEqual({ ...read.items[25], total: 659.98 });
    expect(fixed.items.filter((line, i) => line !== read.items[i])).toHaveLength(1);
  });

  it("also when the line came without its unit price, like all the others", () => {
    const read = maxi({ "Jagoda 250g": { total: 329.99, price: null }, "Kafa tradicionalna Jacobs 200g": { price: null },
      "Sargarepa domaca": { price: null }, "Limun Mayer": { price: null } });
    expect(fixedByQuantity(read)!.items[25]).toMatchObject({ quantity: 2, price: 329.99, total: 659.98 });
  });

  it("on two lines", () => {
    const fixed = fixedByQuantity(maxi({ ...strawberries, "Kafa tradicionalna Jacobs 200g": { total: 459.99 } }))!;
    expect(fixed.items.filter(({ quantity }) => quantity === 2).map(({ total }) => total)).toEqual([919.98, 659.98]);
  });

  it("and only then", () => {
    expect(fixedByQuantity(maxi({}))).toBeNull();
    expect(fixedByQuantity(maxi(strawberries, null))).toBeNull();
    // Something else is wrong as well.
    expect(fixedByQuantity(maxi({ ...strawberries, "Pomelo komad": { total: 119.99 } }))).toBeNull();
    // Either line would close the gap.
    const twice = [1, 2].map((i) => makeItem({ name: `Item ${i}`, quantity: 2, price: 100, total: 100 }));
    expect(fixedByQuantity(receipt(twice, 300))).toBeNull();
    expect(sum(fixedByQuantity(receipt(twice, 400))!.items)).toBe(400);
  });

  it("among many lines with a quantity, when a single one explains the gap", () => {
    const lines = Array.from({ length: 30 }, (_, i) =>
      makeItem({ name: `Item ${i}`, quantity: 2, total: 100 + i * 1.37 * (i % 3 + 1) }));
    const wrong = lines.map((line, i) => (i === 7 ? { ...line, total: line.total! / 2 } : line));
    expect(sum(fixedByQuantity(receipt(wrong, sum(lines)))!.items)).toBeCloseTo(sum(lines), 3);
  });
});
