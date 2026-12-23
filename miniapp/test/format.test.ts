import type { Rates } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { each, marketRate } from "../src/lib/format.ts";

const rates: Rates = { base: "USD", updatedAt: 0, rates: { EUR: 0.93476733, RSD: 110.12562, JPY: 162.593, VND: 26105.626 } };

describe("a market rate in words", () => {
  it("starts from the side that buys more than one of the other", () => {
    expect(marketRate("EUR", "RSD", rates)).toEqual(["1 EUR", "117.81 RSD"]);
    expect(marketRate("RSD", "EUR", rates)).toEqual(["1 EUR", "117.81 RSD"]);
    expect(marketRate("JPY", "USD", rates)).toEqual(["1 USD", "162.59 JPY"]);
    expect(marketRate("USD", "VND", rates)).toEqual(["1 USD", "26,105.63 VND"]);
  });
  it("is more exact when the two are worth about the same", () => {
    expect(marketRate("EUR", "USD", rates)).toEqual(["1 EUR", "1.0698 USD"]);
  });
  it("doesn't exist without rates or for a currency that has none", () => {
    expect(marketRate("EUR", "RSD", null)).toBeNull();
    expect(marketRate("EUR", "BZD", rates)).toBeNull();
  });
});

describe("what one of something on a receipt costs", () => {
  it("is said for a line of several, or of a weight", () => {
    expect(each({ amount: 1700, quantity: 2 }, "EUR")).toBe("2 × €8.50");
    expect(each({ amount: 500, quantity: 0.385 }, "EUR")).toBe("0.385 × €12.99");
    expect(each({ amount: 1000, quantity: 3 }, "EUR")).toBe("3 × €3.33");
    expect(each({ amount: 85_000, quantity: 2 }, "RSD")).toBe("2 × RSD 425");
  });

  it("is left out for a line of one, or one that doesn't say", () => {
    expect([each({ amount: 900 }, "EUR"), each({ amount: 900, quantity: 1 }, "EUR"), each({ amount: 900, quantity: 0 }, "EUR"), each({ amount: -200, quantity: -1 }, "EUR")]).toEqual(["", "", "", ""]);
  });
});
