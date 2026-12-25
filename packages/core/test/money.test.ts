import { describe, expect, it } from "vitest";
import { CURRENCIES, allocate, formatMoney, moneyParts, parseAmount, splitEvenly, toMajor, toMinor } from "../src/index.ts";
import { seeded } from "./random.ts";

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

describe("toMinor", () => {
  it("rounds halves away from zero", () => {
    expect(toMinor(12.996666, "EUR")).toBe(1300);
    expect(toMinor(12.344999, "EUR")).toBe(1234);
    expect(toMinor(-12.996666, "EUR")).toBe(-1300);
    expect(toMinor(0.005, "EUR")).toBe(1);
    expect(toMinor(-0.005, "EUR")).toBe(-1);
    expect(toMinor(0, "EUR")).toBe(0);
  });

  it("reads a decimal as written, not as the nearest double", () => {
    expect(toMinor(2.675, "EUR")).toBe(268);
    expect(toMinor(1.005, "EUR")).toBe(101);
    expect(toMinor(8.165, "EUR")).toBe(817);
    expect(toMinor(1.115, "EUR")).toBe(112);
  });

  it("follows the currency's own number of decimals", () => {
    expect(toMinor(1500, "JPY")).toBe(1500);
    expect(toMinor(151.5, "JPY")).toBe(152);
    expect(toMinor(1.2345, "KWD")).toBe(1235);
    expect(toMajor(1235, "KWD")).toBe(1.235);
  });

  it("never returns minus zero or a broken number", () => {
    expect(Object.is(toMinor(-0.001, "EUR"), 0)).toBe(true);
    expect(toMinor(Number.NaN, "EUR")).toBe(0);
    expect(toMinor(Infinity, "EUR")).toBe(0);
  });

  it("round-trips every amount with two decimals", () => {
    for (let minor = 0; minor < 200_000; minor += 37) {
      expect(toMinor(toMajor(minor, "EUR"), "EUR")).toBe(minor);
    }
  });
});

describe("splitEvenly", () => {
  it("splits 38.99 between three without losing a cent", () => {
    expect(splitEvenly(3899, 3)).toEqual([1300, 1300, 1299]);
  });

  it("gives the extra units to the first people", () => {
    expect(splitEvenly(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(splitEvenly(3000, 2)).toEqual([1500, 1500]);
    expect(splitEvenly(2, 3)).toEqual([1, 1, 0]);
  });

  it("keeps the sign of a negative total", () => {
    expect(splitEvenly(-300, 2)).toEqual([-150, -150]);
    expect(splitEvenly(-3, 2)).toEqual([-2, -1]);
  });

  it("returns nothing for nobody", () => {
    expect(splitEvenly(1000, 0)).toEqual([]);
    expect(splitEvenly(1000, -1)).toEqual([]);
  });

  it("always adds up and never differs by more than one unit", () => {
    for (let total = 1; total <= 5000; total += 7) {
      for (let n = 1; n <= 9; n++) {
        const parts = splitEvenly(total, n);
        expect(sum(parts)).toBe(total);
        expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("allocate", () => {
  it("follows the weights", () => {
    expect(allocate(300, [20, 10])).toEqual([200, 100]);
    expect(allocate(-300, [20, 10])).toEqual([-200, -100]);
  });

  it("hands leftovers to the largest fractions, in order on ties", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(100, [1, 2])).toEqual([33, 67]);
  });

  it("gives nothing to zero and negative weights", () => {
    expect(allocate(500, [0, 1])).toEqual([0, 500]);
    expect(allocate(500, [-1, 1])).toEqual([0, 500]);
    expect(allocate(500, [0, 0])).toEqual([0, 0]);
    expect(allocate(500, [])).toEqual([]);
  });

  it("always adds up", () => {
    const next = seeded();
    for (let i = 0; i < 2000; i++) {
      const weights = Array.from({ length: 1 + Math.floor(next() * 6) }, () => Math.round(next() * 5000));
      const total = Math.round(next() * 2_000_000) - 500_000;
      const parts = allocate(total, weights);
      expect(sum(parts)).toBe(sum(weights) > 0 ? total : 0);
      expect(parts.every((part) => Number.isInteger(part))).toBe(true);
    }
  });
});

describe("parseAmount", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12,50", 1250],
    ["1 234,56", 123456],
    ["1,234.56", 123456],
    ["1.234,56", 123456],
    ["1,234", 123400],
    ["1.234.567", 123456700],
    ["€ 12.00", 1200],
    ["10 071,00 RSD", 1007100],
    ["0.005", 1],
    ["-3.20", -320],
    [".5", 50],
  ])("reads %s", (text, minor) => {
    expect(parseAmount(text, "EUR")).toBe(minor);
  });

  it("returns null when there is no amount or it is too large", () => {
    expect(parseAmount("", "EUR")).toBeNull();
    expect(parseAmount("abc", "EUR")).toBeNull();
    expect(parseAmount("-", "EUR")).toBeNull();
    expect(parseAmount("999999999", "EUR")).toBeNull();
    expect(parseAmount("99999999.99", "EUR")).toBe(9_999_999_999);
  });

  it("knows currencies without decimals", () => {
    expect(parseAmount("1,500", "JPY")).toBe(1500);
    expect(parseAmount("1500", "JPY")).toBe(1500);
  });
});

describe("a sign the screen's font has no shape for", () => {
  const plain = (text: string) => text.replace("\u00a0", " ");
  const latin = (sign: string) => /^[ -~]*$/.test(sign);

  it("is written as the currency's code, set as the language sets a code", () => {
    expect(plain(formatMoney(5000000, "VND", { drawn: latin }))).toBe("VND 5,000,000");
    expect(plain(formatMoney(-1250, "TRY", { drawn: latin }))).toBe("−TRY 12.50");
    expect(moneyParts(1250, "TRY", { drawn: latin }).map((part) => part.type)).toEqual(["currency", "literal", "whole", "fraction"]);
    // In a language that puts the money after the number, the code goes there too.
    expect(plain(formatMoney(1250, "TRY", { locale: "de", drawn: latin }))).toBe("12,50 TRY");
  });

  it("leaves a sign that can be drawn as it is, and so does asking nothing", () => {
    expect(formatMoney(1250, "USD", { drawn: latin })).toBe("$12.50");
    expect(formatMoney(1250, "EUR", { drawn: () => true })).toBe("€12.50");
    expect(formatMoney(5000000, "VND")).toBe("₫5,000,000");
    // One screen asking does not change what another gets.
    expect(formatMoney(5000000, "VND", { drawn: latin })).not.toBe(formatMoney(5000000, "VND"));
    expect(formatMoney(5000000, "VND")).toBe("₫5,000,000");
  });
});

describe("formatMoney", () => {
  it("shows decimals only when there are any", () => {
    expect(formatMoney(129000, "EUR")).toBe("€1,290");
    expect(formatMoney(1250, "EUR")).toBe("€12.50");
    expect(formatMoney(5, "USD")).toBe("$0.05");
    expect(formatMoney(1500, "JPY")).toBe("¥1,500");
  });

  it("tells apart currencies that share a sign", () => {
    const text = (code: string) => formatMoney(toMinor(25, code), code).replace("\u00a0", " ");
    expect(["USD", "CAD", "AUD", "SGD", "GBP", "SYP", "JPY", "CNY", "NOK", "PKR"].map(text))
      .toEqual(["$25", "CA$25", "A$25", "SGD 25", "£25", "SYP 25", "¥25", "CN¥25", "NOK 25", "PKR 25"]);
    expect(new Set(CURRENCIES.map(text)).size).toBe(CURRENCIES.length);
  });

  it("puts the sign in front of everything", () => {
    expect(formatMoney(-1250, "EUR")).toBe("−€12.50");
    expect(formatMoney(1250, "EUR", { sign: "always" })).toBe("+€12.50");
    expect(formatMoney(-1250, "EUR", { sign: "never" })).toBe("€12.50");
    expect(formatMoney(0, "EUR", { sign: "always" })).toBe("€0");
  });

  it("splits an amount into pieces that add up to the text", () => {
    const parts = moneyParts(1007150, "RSD");
    expect(parts.find((p) => p.type === "whole")?.value).toBe("10,071");
    expect(parts.find((p) => p.type === "fraction")?.value).toBe(".50");
    expect(parts.map((p) => p.value).join("")).toBe(formatMoney(1007150, "RSD"));
  });

  it("falls back to the code for a currency Intl can't format", () => {
    expect(formatMoney(1200, "??")).toBe("?? 12");
  });
});
