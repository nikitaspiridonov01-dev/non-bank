import { describe, expect, it } from "vitest";
import {
  COINS, CURRENCIES, allocate, coinDigits, convert, currencyFlag, fetchRates, formatMoney, isCoin, isCurrency, maxAmount, minorDigits, moneyParts,
  parseAmount, plainMajor, shownDigits, splitEvenly, toMajor, toMinor, wholeDigits,
} from "../src/index.ts";
import { COIN_NAMES } from "../src/coins.ts";

const text = (amount: number, code: string, locale = "en") => formatMoney(amount, code, { locale }).replaceAll("\u00a0", " ");

describe("coins as money", () => {
  it("is a list of its own, with no code that is a country's money", () => {
    expect(COINS.length).toBeGreaterThan(200);
    expect(new Set(COINS).size).toBe(COINS.length);
    expect(COINS.filter((code) => CURRENCIES.includes(code))).toEqual([]);
    // The ones people pay each other with are offered first.
    expect(COINS.slice(0, 5)).toEqual(["BTC", "ETH", "USDT", "USDC", "GRAM"]);
    for (const code of ["BTC", "USDT", "GRAM", "1INCH", "USDe", "S"]) expect(isCoin(code)).toBe(true);
    for (const code of ["EUR", "RSD", "MNT", "btc", "XXX", ""]) expect(isCoin(code)).toBe(false);
  });

  it("can be what an amount is in, like any currency", () => {
    for (const code of ["BTC", "USDT", "DOGE", "EUR"]) expect(isCurrency(code)).toBe(true);
    for (const code of ["btc", "XXX", 5, null]) expect(isCurrency(code)).toBe(false);
    // A coin has no country, and so no flag.
    expect(currencyFlag("BTC")).toBe("🪙");
    expect(currencyFlag("USDT")).toBe("🪙");
  });

  it("each has a name", () => {
    expect(Object.keys(COIN_NAMES)).toEqual([...COINS]);
    expect(COIN_NAMES.BTC).toBe("Bitcoin");
    expect(COIN_NAMES.GRAM).toBe("Gram (TON)");
    for (const name of Object.values(COIN_NAMES)) expect(name.trim()).not.toBe("");
  });

  it("is kept with as many decimals as it is written with", () => {
    expect(minorDigits("BTC")).toBe(8);
    expect(minorDigits("ETH")).toBe(6);
    expect(minorDigits("SOL")).toBe(4);
    expect(minorDigits("USDT")).toBe(2);
    expect(coinDigits("EUR")).toBeUndefined();
    expect(toMinor(0.0021, "BTC")).toBe(210_000);
    expect(toMinor(0.000000015, "BTC")).toBe(2);
    expect(toMajor(210_000, "BTC")).toBe(0.0021);
    // Of its decimals, two are always written when there are any; money shows all of its own.
    expect(shownDigits("BTC")).toBe(2);
    expect(shownDigits("USDT")).toBe(2);
    expect(shownDigits("KWD")).toBe(3);
    expect(shownDigits("JPY")).toBe(0);
  });

  it("stays a number that is exact: the more decimals, the fewer digits before the point", () => {
    expect(wholeDigits("EUR")).toBe(8);
    expect(wholeDigits("BTC")).toBe(7);
    expect(wholeDigits("ETH")).toBe(9);
    // One shiba is worth next to nothing: a dinner is a hundred million of them.
    expect(wholeDigits("SHIB")).toBe(12);
    expect(maxAmount("EUR")).toBe(9_999_999_999);
    for (const code of COINS) {
      expect(Number.isSafeInteger(maxAmount(code) + 1), code).toBe(true);
      expect(maxAmount(code), code).toBeLessThan(10 ** 15);
    }
    // The largest amount goes there and back without losing its last place.
    const most = maxAmount("BTC");
    expect(toMinor(toMajor(most, "BTC"), "BTC")).toBe(most);
    expect(plainMajor(most, "BTC")).toBe("9999999.99999999");
  });

  it("is written as a plain number, however small", () => {
    expect(plainMajor(1, "BTC")).toBe("0.00000001");
    expect(plainMajor(210_000, "BTC")).toBe("0.0021");
    expect(plainMajor(100_000_000, "BTC")).toBe("1");
    expect(plainMajor(-150_000_000, "BTC")).toBe("-1.5");
    expect(plainMajor(0, "BTC")).toBe("0");
    expect(plainMajor(1250, "EUR")).toBe("12.5");
    expect(plainMajor(1200, "EUR")).toBe("12");
    expect(plainMajor(5, "EUR")).toBe("0.05");
    expect(plainMajor(1500, "JPY")).toBe("1500");
    expect(plainMajor(1005, "KWD")).toBe("1.005");
    // What a number says of itself is no use: a small one is written with an exponent.
    expect(String(toMajor(1, "BTC"))).toBe("1e-8");
  });

  it("is said with its code where a currency's code stands, and only the decimals it has", () => {
    expect(text(210_000, "BTC")).toBe("BTC 0.0021");
    expect(text(100_000_000, "BTC")).toBe("BTC 1");
    expect(text(150_000_000, "BTC")).toBe("BTC 1.50");
    expect(text(1, "BTC")).toBe("BTC 0.00000001");
    expect(text(123_456_789_012, "BTC")).toBe("BTC 1,234.56789012");
    expect(text(1250, "USDT")).toBe("USDT 12.50");
    expect(text(120_000, "USDT")).toBe("USDT 1,200");
    expect(text(15_000, "ETH")).toBe("ETH 0.015");
    expect(text(5, "1INCH")).toBe("1INCH 0.05");
    expect(text(1250, "USDe")).toBe("USDe 12.50");
    expect(text(-210_000, "BTC")).toBe("−BTC 0.0021");
    expect(formatMoney(210_000, "BTC", { sign: "always" }).replace("\u00a0", " ")).toBe("+BTC 0.0021");
    // Whatever the screen's font has signs for: a coin is its code.
    expect(formatMoney(1250, "USDT", { drawn: () => false }).replace("\u00a0", " ")).toBe("USDT 12.50");
  });

  it("stands on the side of the number a currency's code stands on in that language", () => {
    /** A currency the screen's font has no sign for: it is written by its code. */
    const coded = (amount: number, code: string, locale: string) => formatMoney(amount, code, { locale, drawn: () => false }).replaceAll("\u00a0", " ");
    // Here a code is before the number, and so is a coin's: one place to look for the currency, whatever kind of money it is.
    expect([coded(589_000, "RSD", "en"), text(1250, "USDT", "en")]).toEqual(["RSD 5,890", "USDT 12.50"]);
    // In German and in Russian it follows the number, written as the language writes numbers.
    expect([coded(589_000, "RSD", "de"), text(123_450_000_000, "BTC", "de")]).toEqual(["5.890 RSD", "1.234,50 BTC"]);
    expect(text(1250, "USDT", "ru")).toBe("12,50 USDT");
    // No coin is ever said as the currency that isn't one.
    for (const locale of ["en", "de", "ru", "ja", "tr"]) expect(text(1250, "USDT", locale)).not.toContain("XXX");
  });

  it("comes in the same pieces as money does", () => {
    expect(moneyParts(123_456_000_000, "BTC")).toEqual([
      { type: "currency", value: "BTC" }, { type: "literal", value: "\u00a0" }, { type: "whole", value: "1,234" }, { type: "fraction", value: ".56" },
    ]);
    expect(moneyParts(-500, "USDT").map((part) => part.type)).toEqual(["sign", "currency", "literal", "whole"]);
    expect(moneyParts(-500, "USDT", { locale: "de" }).map((part) => part.type)).toEqual(["sign", "whole", "literal", "currency"]);
  });

  it("is read from what was typed or pasted", () => {
    expect(parseAmount("0.0021", "BTC")).toBe(210_000);
    expect(parseAmount("0,0021 BTC", "BTC")).toBe(210_000);
    expect(parseAmount("12.5 USDT", "USDT")).toBe(1250);
    expect(parseAmount("1,234.5", "USDT")).toBe(123_450);
    // More than an amount may be.
    expect(parseAmount("99999999", "BTC")).toBeNull();
  });

  it("is shared out to the last unit", () => {
    expect(splitEvenly(100_000_000, 3)).toEqual([33_333_334, 33_333_333, 33_333_333]);
    expect(allocate(210_000, [1, 2])).toEqual([70_000, 140_000]);
    const parts = splitEvenly(maxAmount("USDT"), 7);
    expect(parts.reduce((sum, part) => sum + part, 0)).toBe(maxAmount("USDT"));
  });

  it("is changed for money at the market rate, both ways", () => {
    const rates = { base: "USD", updatedAt: 0, rates: { EUR: 0.9, BTC: 0.00002, USDT: 1, SHIB: 300_000 } };
    expect(convert(100_000_000, "BTC", "USD", rates)).toBe(5_000_000);
    expect(convert(100_000_000, "BTC", "EUR", rates)).toBe(4_500_000);
    expect(convert(4_500, "EUR", "BTC", rates)).toBe(100_000);
    expect(convert(1250, "USDT", "EUR", rates)).toBe(1125);
    expect(convert(1000, "USD", "SHIB", rates)).toBe(300_000_000);
    expect(convert(1, "EUR", "BTC", rates)).toBe(22);
    expect(convert(100, "BTC", "DOGE", rates)).toBeNull();
  });
});

describe("a code that is a coin at CC and a country's money here", () => {
  it("has no rate: CC's is the coin's", async () => {
    const answers = async () => ({ ok: true, status: 200, json: async () => ({ updated_at: "2026-12-26T00:00:00Z", rates: { EUR: 0.93, MNT: 5.03, BTC: 0.00002 } }) });
    const rates = await fetchRates(answers, "USD");
    expect(rates.rates).toEqual({ EUR: 0.93, BTC: 0.00002 });
    expect(isCoin("MNT")).toBe(false);
    expect(CURRENCIES).toContain("MNT");
    expect(convert(1000, "USD", "MNT", rates)).toBeNull();
  });
});
