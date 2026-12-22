import type { Rates } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { marketRate } from "../src/lib/format.ts";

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
