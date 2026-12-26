import { describe, expect, it } from "vitest";
import { type Sum, major, operate, percentTyped, pressSum, sumOf, sumTyped } from "../src/lib/calc.ts";
import type { Key } from "../src/lib/typed.ts";

/** A sum as the keys make it: "80", "-", "15". A "%" takes the offer under it, where there is one. */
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
      // Taken, the offer is the amount at once, and the sum is over. Where nothing is offered, nothing happens.
      const offer = sum && percentTyped(sum, currency);
      if (offer) {
        total = offer;
        sum = null;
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

  it("offers the second number as a percent of the first where something is added or taken off", () => {
    expect(comesTo("8 0 - 1 5 %")).toBe("68");
    expect(comesTo("5 0 + 1 0 %")).toBe("55");
    expect(comesTo("8 4 . 1 5 + 1 2 . 5 %")).toBe("94.67");
    // Taken, the offer ends the sum: the amount is what it came to, and what is typed next is typed onto that.
    expect(typed("8 0 - 1 5 %")).toEqual({ total: "68", sum: null });
    expect(comesTo("8 0 - 1 5 % + 2")).toBe("70");
    const offered = (keys: string, currency = "EUR") => percentTyped(typed(keys, currency).sum!, currency);
    // What it comes to has all the places of the currency, like any sum.
    expect([offered("1 0 0 + 1"), offered("9 9 . 9 9 + 1 0"), offered("1 0 0 0 + 1 2 . 5"), offered("1 0 0 0 - 3", "JPY")]).toEqual(["101", "109.99", "1125", "970"]);
    // A percent of a product or of a quotient is not what a sum is typed for: nothing is offered there, and the key does nothing.
    expect([offered("2 0 0 * 1 5"), offered("5 0 / 2 0")]).toEqual([null, null]);
    expect([comesTo("2 0 0 * 1 5 %"), comesTo("5 0 / 2 0 %")]).toEqual(["3000", "2.50"]);
    // Nor is there anything to make a percent of before a number is typed, or of nothing.
    expect([offered("8 0 -"), offered("8 0 + 0"), offered("8 0 + ."), offered("0 + 5")]).toEqual([null, null, null, null]);
    // And nothing that comes to no amount: all of it taken off, more than all of it, or more than an amount may be.
    expect([offered("8 0 - 1 0 0"), offered("8 0 - 1 5 0"), offered("9 9 9 9 9 9 9 9 + 9 9 9 9")]).toEqual([null, null, null]);
  });

  it("is the first number until a second one is typed, and changes its mind about the sign", () => {
    expect(typed("8 0 +")).toEqual({ total: "80", sum: { left: "80", op: "+", right: "" } });
    expect(typed("8 0 + -").sum).toMatchObject({ op: "-", right: "" });
    expect(typed("8 0 . +").sum).toMatchObject({ left: "80" });
    // Nothing typed yet: nothing to work with.
    expect(operate("", null, "+", "EUR")).toBeNull();
  });

  it("takes back the way it came: the digits, the sign", () => {
    expect(typed("8 0 - 1 5 back")).toMatchObject({ total: "79", sum: { right: "1" } });
    expect(typed("8 0 - 1 back")).toMatchObject({ total: "80", sum: { right: "" } });
    // Without its sign the amount is what was typed, to the letter.
    expect(typed("8 0 . 5 0 - back")).toEqual({ total: "80.50", sum: null });
  });

  it("is no amount when it comes to less than nothing, to nothing by division, or to too much", () => {
    const of = (keys: string, currency = "EUR") => major(sumOf(typed(keys, currency).sum!, currency), currency);
    expect(of("5 - 8")).toBeNull();
    expect(of("5 / 0")).toBeNull();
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
