import { describe, expect, it } from "vitest";
import { type Sum, major, operate, percentOf, pressSum, sumOf, sumTyped } from "../src/lib/calc.ts";
import type { Key } from "../src/lib/typed.ts";

/** A sum as the keys make it: "80", "-", "15", "%". */
function typed(keys: string, currency = "EUR"): { total: string; sum: Sum | null } {
  let total = "";
  let sum: Sum | null = null;
  for (const key of keys.split(" ")) {
    if (key === "+" || key === "-" || key === "*" || key === "/") {
      const next = operate(total, sum, key, currency);
      if (next) {
        sum = next;
        total = sumTyped(next, currency);
      }
    } else if (key === "%") {
      if (sum) {
        sum = percentOf(sum);
        total = sumTyped(sum, currency);
      }
    } else if (key === "=") {
      sum = null;
    } else if (sum) {
      const left: string = sum.left;
      sum = pressSum(sum, key as Key, currency);
      total = sum ? sumTyped(sum, currency) : left;
    } else {
      // Only whole numbers and points are typed here: the keys of an amount have their own tests.
      total = key === "back" ? total.slice(0, -1) : total + key;
    }
  }
  return { total, sum };
}

const comesTo = (keys: string, currency = "EUR") => typed(keys, currency).total;

describe("a sum on the keys of an amount", () => {
  it("adds, takes off, multiplies and divides, one operation at a time", () => {
    expect(comesTo("4 5 + 1 2")).toBe("57");
    expect(comesTo("8 0 - 1 5")).toBe("65");
    expect(comesTo("1 2 . 5 * 3")).toBe("37.50");
    expect(comesTo("1 0 0 / 3")).toBe("33.33");
    // Like a pocket calculator: what stands there is worked out before the next operation begins.
    expect(comesTo("1 0 0 + 5 0 * 2")).toBe("300");
    expect(comesTo("4 5 + 1 2 + 8 =")).toBe("65");
  });

  it("is exact in cents where numbers in halves are not", () => {
    expect(comesTo("0 . 1 + 0 . 2")).toBe("0.30");
    expect(comesTo("1 . 1 5 * 3")).toBe("3.45");
    expect(comesTo("1 . 0 0 5 * 1 0 0 0", "BHD")).toBe("1005");
    // Halves go away from zero.
    expect(comesTo("0 . 0 5 / 2")).toBe("0.03");
    expect(comesTo("1 0 / 3", "JPY")).toBe("3");
  });

  it("reads a percent as a part of the first number", () => {
    expect(comesTo("8 0 - 1 5 %")).toBe("68");
    expect(comesTo("5 0 + 1 0 %")).toBe("55");
    expect(comesTo("2 0 0 * 1 5 %")).toBe("30");
    expect(comesTo("5 0 / 2 0 %")).toBe("250");
    expect(comesTo("8 4 . 1 5 + 1 2 . 5 %")).toBe("94.67");
    // Tapped again, it is a number again.
    expect(comesTo("8 0 - 1 5 % %")).toBe("65");
    // There is nothing to make a percent of before a number is typed.
    const { sum } = typed("8 0 -");
    expect(percentOf(sum!)).toBe(sum);
  });

  it("is the first number until a second one is typed, and changes its mind about the sign", () => {
    expect(typed("8 0 +")).toEqual({ total: "80", sum: { left: "80", op: "+", right: "", percent: false } });
    expect(typed("8 0 + -").sum).toMatchObject({ op: "-", right: "" });
    expect(typed("8 0 . +").sum).toMatchObject({ left: "80" });
    // Nothing typed yet: nothing to work with.
    expect(operate("", null, "+", "EUR")).toBeNull();
  });

  it("takes back the way it came: the percent, the digits, the sign", () => {
    expect(typed("8 0 - 1 5 % back")).toMatchObject({ total: "65", sum: { right: "15", percent: false } });
    expect(typed("8 0 - 1 5 back")).toMatchObject({ total: "79", sum: { right: "1" } });
    expect(typed("8 0 - 1 back")).toMatchObject({ total: "80", sum: { right: "" } });
    // Without its sign the amount is what was typed, to the letter.
    expect(typed("8 0 . 5 0 - back")).toEqual({ total: "80.50", sum: null });
    // A percent is closed: digits don't go behind its sign.
    const { sum } = typed("8 0 - 1 5 %");
    expect(pressSum(sum!, "7", "EUR")).toBe(sum);
  });

  it("is no amount when it comes to less than nothing, to nothing by division, or to too much", () => {
    const of = (keys: string, currency = "EUR") => major(sumOf(typed(keys, currency).sum!, currency), currency);
    expect(of("5 - 8")).toBeNull();
    expect(of("5 / 0")).toBeNull();
    expect(of("5 / 0 %")).toBeNull();
    expect(of("9 9 9 9 9 9 9 9 * 9 9")).toBeNull();
    expect(of("5 - 5")).toBe(0);
    expect(comesTo("5 - 8")).toBe("");
    // The next operation goes on from an amount, not from nothing.
    expect(typed("5 - 8 +").sum).toMatchObject({ left: "5", op: "-", right: "8" });
  });

  it("keeps to the places a currency has", () => {
    expect(comesTo("1 0 0 0 / 3", "JPY")).toBe("333");
    expect(comesTo("1 / 3", "BHD")).toBe("0.333");
    const { sum } = typed("1 0 +", "JPY");
    // Yen have no hundredths to type.
    expect(pressSum(sum!, ".", "JPY")).toBe(sum);
  });
});
