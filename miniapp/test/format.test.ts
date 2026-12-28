import type { Rates } from "@nonbank/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { amountsIn, bareMoney, briefMoney, each, leaf, marketRate, money, onReceipt, plainAmount } from "../src/lib/format.ts";

const rates: Rates = { base: "USD", updatedAt: 0, rates: { EUR: 0.93476733, RSD: 110.12562, JPY: 162.593, VND: 26105.626, BTC: 0.0000200574, USDT: 1, PEPE: 254291 } };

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
  it("is said the same way for a coin: one bitcoin in euros, one euro in a coin worth next to nothing", () => {
    expect(marketRate("EUR", "BTC", rates)).toEqual(["1 BTC", "46,604.61 EUR"]);
    expect(marketRate("EUR", "USDT", rates)).toEqual(["1 EUR", "1.0698 USDT"]);
    expect(marketRate("PEPE", "EUR", rates)).toEqual(["1 EUR", "272,036.68 PEPE"]);
  });
});

describe("an amount of a coin", () => {
  it("is its code and then its number, like money written by its code, as long as the amount is and no longer", () => {
    expect([money(210000, "BTC"), money(1250, "USDT"), money(2500, "USDT"), money(-1250, "USDT")]).toEqual(["BTC\u00a00.0021", "USDT\u00a012.50", "USDT\u00a025", "−USDT\u00a012.50"]);
    expect(money(123456789012, "PEPE")).toBe("PEPE\u00a01,234,567,890.12");
  });
  it("is the number alone where its code stands next to it, and a number a wallet takes for the clipboard", () => {
    expect([briefMoney(210000, "BTC"), bareMoney(125050, "USDT")]).toEqual(["0.0021", "1,250.50"]);
    expect([plainAmount(210000, "BTC"), plainAmount(1250, "USDT"), plainAmount(100000000, "BTC")]).toEqual(["0.0021", "12.50", "1"]);
  });
});

describe("what one of something on a receipt costs", () => {
  it("is said for a line of several, or of a weight", () => {
    expect(each({ amount: 1700, quantity: 2 }, "EUR")).toEqual({ text: "2 × €8.50", sums: [[850, "EUR"]] });
    expect(each({ amount: 500, quantity: 0.385 }, "EUR")).toEqual({ text: "0.385 × €12.99", sums: [[1299, "EUR"]] });
    expect(each({ amount: 1000, quantity: 3 }, "EUR")).toEqual({ text: "3 × €3.33", sums: [[333, "EUR"]] });
    expect(each({ amount: 85_000, quantity: 2 }, "RSD")).toEqual({ text: "2 × RSD 425", sums: [[42_500, "RSD"]] });
  });

  it("is left out for a line of one, or one that doesn't say", () => {
    expect([each({ amount: 900 }, "EUR"), each({ amount: 900, quantity: 1 }, "EUR"), each({ amount: 900, quantity: 0 }, "EUR"), each({ amount: -200, quantity: -1 }, "EUR")]).toEqual([null, null, null, null]);
  });
});

describe("a sentence with amounts in it", () => {
  const cut = (text: string, sums: Parameters<typeof amountsIn>[1]) => amountsIn(text, sums).map((piece) => (typeof piece === "string" ? piece : [piece.text, piece.plain]));

  it("is cut at them, and each knows what it is copied as", () => {
    expect(cut("You: €22.14 → €26.82", [[2214, "EUR"], [2682, "EUR"]])).toEqual(["You: ", ["€22.14", "22.14"], " → ", ["€26.82", "26.82"]]);
    // In the order they are said in, whichever they are asked for in.
    expect(cut("€26.82 of €84.15", [[8415, "EUR"], [2682, "EUR"]])).toEqual([["€26.82", "26.82"], " of ", ["€84.15", "84.15"]]);
    expect(cut("2 × €8.50", [[850, "EUR"]])).toEqual(["2 × ", ["€8.50", "8.50"]]);
  });

  it("doesn't take the start of a larger amount for a smaller one", () => {
    expect(cut("€80 is €8 too much", [[800, "EUR"], [8000, "EUR"]])).toEqual([["€80", "80"], " is ", ["€8", "8"], " too much"]);
  });

  it("finds the same amount as often as it is asked for", () => {
    expect(cut("€5 and €5", [[500, "EUR"], [500, "EUR"]])).toEqual([["€5", "5"], " and ", ["€5", "5"]]);
  });

  it("stays whole where none of them is in it", () => {
    expect(cut("Enter up to 100%", [[10_000, "EUR"]])).toEqual(["Enter up to 100%"]);
    expect(cut("Adds up", [])).toEqual(["Adds up"]);
  });
});

describe("an amount for the clipboard", () => {
  it("is a number a banking app takes: no sign, no spaces, no currency, cents only when there are any", () => {
    expect([plainAmount(169_438, "RSD"), plainAmount(58_500, "RSD"), plainAmount(2450, "EUR"), plainAmount(5, "EUR")]).toEqual(["1694.38", "585", "24.50", "0.05"]);
    // What is owed is copied as the sum to send, whichever way it is owed.
    expect(plainAmount(-120_000, "RSD")).toBe("1200");
    // Currencies without cents, and with three decimals.
    expect([plainAmount(3000, "JPY"), plainAmount(7250, "KWD"), plainAmount(7000, "KWD")]).toEqual(["3000", "7.250", "7"]);
    expect(plainAmount(0, "EUR")).toBe("0");
  });
});

describe("an amount where the currency is known from what stands next to it", () => {
  it("keeps a sign of one letter, and leaves the letters of a currency without one out", () => {
    expect([briefMoney(3000, "EUR"), briefMoney(74_299, "ALL"), briefMoney(555_500, "ALL"), briefMoney(125_075, "USD")]).toEqual(["€30", "742.99", "5,555", "$1,250.75"]);
  });

  it("has no space left where the letters were", () => {
    for (const currency of ["RSD", "CHF", "BZD", "ALL"]) expect(briefMoney(120_050, currency)).toMatch(/^[\d.,]+$/);
  });
});


describe("a day as a leaf of a calendar", () => {
  /** Noon of a day, in the time of the machine the tests run on, as the app counts days. */
  const noon = (year: number, month: number, day: number) => Math.floor(new Date(year, month - 1, day, 12).getTime() / 1000);
  beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 25, 9), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  it("shows the month in short and the number, and says how near the day is", () => {
    expect(leaf(noon(2026, 12, 25))).toEqual({ month: "Dec", day: "25", under: "Today" });
    expect(leaf(noon(2026, 12, 24))).toEqual({ month: "Dec", day: "24", under: "Yesterday" });
    expect(leaf(noon(2026, 12, 26))).toEqual({ month: "Dec", day: "26", under: "Tomorrow" });
  });

  it("names the day of the week of any other day of this year", () => {
    expect(leaf(noon(2026, 12, 22))).toEqual({ month: "Dec", day: "22", under: "Tue" });
    expect(leaf(noon(2026, 3, 1))).toEqual({ month: "Mar", day: "1", under: "Sun" });
  });

  it("names the year of a day in another one", () => {
    expect(leaf(noon(2025, 12, 31))).toEqual({ month: "Dec", day: "31", under: "2025" });
    expect(leaf(noon(2027, 1, 5))).toEqual({ month: "Jan", day: "5", under: "2027" });
  });

  it("keeps what is under it short enough for the leaf", () => {
    for (const day of [24, 25, 26, 22]) expect(leaf(noon(2026, 12, day)).under.length).toBeLessThanOrEqual(9);
  });
});

describe("when something was bought, as its receipt says", () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 25, 9), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  it("is the clock of the shop, wherever the phone is, with the time where the receipt has one", () => {
    expect(onReceipt("2026-12-24T19:42")).toBe("Dec 24, 07:42 PM");
    expect(onReceipt("2026-12-24")).toBe("Dec 24");
    // The first and the last minute of a day, which are another day a few hours east or west of here.
    expect([onReceipt("2026-12-24T00:01"), onReceipt("2026-12-24T23:59")]).toEqual(["Dec 24, 12:01 AM", "Dec 24, 11:59 PM"]);
  });

  it("has the year where it is not this one: a day read a year off is seen", () => {
    expect(onReceipt("2025-12-24T19:42")).toBe("Dec 24, 2025, 07:42 PM");
    expect(onReceipt("2025-12-24")).toBe("Dec 24, 2025");
  });
});
