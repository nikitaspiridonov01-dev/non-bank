import { describe, expect, it } from "vitest";
import {
  CURRENCIES, CcError, convert, currencyFlag, currencyName, currencyOfRegion, fetchQuote, fetchRates, isCurrency, rate,
} from "../src/index.ts";

const rates = { base: "USD", updatedAt: 0, rates: { USD: 1, EUR: 0.5, RSD: 100, JPY: 150, BAD: 0 } };

describe("currencies", () => {
  it("lists each code once", () => {
    expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length);
    expect(CURRENCIES.every((code) => /^[A-Z]{3}$/.test(code))).toBe(true);
    expect(isCurrency("RSD")).toBe(true);
    expect(isCurrency("rsd")).toBe(false);
    expect(isCurrency(undefined)).toBe(false);
  });

  it("knows flags and names", () => {
    expect(currencyFlag("RSD")).toBe("🇷🇸");
    expect(currencyFlag("EUR")).toBe("🇪🇺");
    expect(currencyFlag("XCD")).toBe("🌎");
    expect(currencyFlag("ANG")).toBe("🇨🇼");
    expect(currencyName("RSD")).toBe("Serbian Dinar");
    expect(currencyName("EUR", "ru")).toBe("евро");
  });
});

describe("the currency of a country", () => {
  it("is the one whose code begins with the country, for most", () => {
    expect(["RS", "US", "JP", "GB", "RU", "CH", "TR", "GE", "AE"].map(currencyOfRegion)).toEqual(["RSD", "USD", "JPY", "GBP", "RUB", "CHF", "TRY", "GEL", "AED"]);
    expect(currencyOfRegion("rs")).toBe("RSD");
  });

  it("knows who shares money with the neighbours, and who uses someone else's", () => {
    expect(["DE", "FR", "HR", "BG", "ME", "XK"].map(currencyOfRegion)).toEqual(["EUR", "EUR", "EUR", "EUR", "EUR", "EUR"]);
    expect(["EC", "SV", "PR"].map(currencyOfRegion)).toEqual(["USD", "USD", "USD"]);
    expect(["SN", "CM", "LI", "GL", "PF"].map(currencyOfRegion)).toEqual(["XOF", "XAF", "CHF", "DKK", "XPF"]);
    // Two codes begin with CN: the one for use in the country is meant.
    expect(currencyOfRegion("CN")).toBe("CNY");
  });

  it("is always one the app offers, or nothing", () => {
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const all = [...letters].flatMap((a) => [...letters].map((b) => currencyOfRegion(a + b)));
    expect(all.every((code) => code === null || isCurrency(code))).toBe(true);
    // The codes that stand for a group of countries are not a country themselves.
    expect(["XA", "XC", "XO", "XP", "AQ", "ZZ", ""].map(currencyOfRegion)).toEqual([null, null, null, null, null, null, null]);
  });
});

describe("convert", () => {
  it("goes through the base currency", () => {
    expect(rate("EUR", "RSD", rates)).toBe(200);
    expect(convert(1000, "EUR", "RSD", rates)).toBe(200_000);
    expect(convert(1000, "EUR", "JPY", rates)).toBe(3000);
    expect(convert(3000, "JPY", "EUR", rates)).toBe(1000);
  });

  it("returns null without a rate, never the same number in another currency", () => {
    expect(convert(1000, "EUR", "XYZ", rates)).toBeNull();
    expect(convert(1000, "BAD", "EUR", rates)).toBeNull();
    expect(convert(1000, "EUR", "USD", null)).toBeNull();
    expect(convert(1000, "XYZ", "XYZ", null)).toBe(1000);
  });
});

describe("CC client", () => {
  const answer = (body: unknown, status = 200) => {
    const urls: string[] = [];
    return {
      urls,
      fetch: async (url: string) => {
        urls.push(url);
        return { ok: status < 400, status, json: async () => body };
      },
    };
  };

  it("reads rates and drops broken ones", async () => {
    const { fetch, urls } = answer({
      base: "USD", updated_at: "2026-12-22T12:47:28.613Z", rates: { EUR: 0.93, RSD: 110.132, NIL: null, NEG: -1, TXT: "5" },
    });
    expect(await fetchRates(fetch)).toEqual({ base: "USD", updatedAt: 1_797_943_648, rates: { EUR: 0.93, RSD: 110.132 } });
    expect(urls[0]).toMatch(/\/v1\/rates\?base=USD$/);
  });

  it("fails loudly on an error or an empty answer", async () => {
    await expect(fetchRates(answer({}, 429).fetch)).rejects.toMatchObject({ status: 429 });
    await expect(fetchRates(answer({ rates: {} }).fetch)).rejects.toBeInstanceOf(CcError);
    await expect(fetchRates(answer(null).fetch)).rejects.toBeInstanceOf(CcError);
  });

  it("reads transfer offers, best first, and only with web links", async () => {
    const { fetch, urls } = answer({
      from: "EUR", to: "RSD", amount: 50, mid_result: 5889.61,
      providers: [
        { id: "slow", name: "Slow", received: 5000, fee_pct: 15.1, estimate: true, url: "https://ccvia.app/go/slow" },
        { id: "paysend", name: "Paysend", received: 5640.94, fee_pct: 4.22, estimate: false, url: "https://ccvia.app/go/paysend" },
        { id: "bad", name: "Bad", received: 9999, fee_pct: 0, url: "javascript:alert(1)" },
        { id: "broken", received: "many", url: "https://x" },
      ],
      converter_url: "https://ccvia.app/?from=EUR&to=RSD&amount=50",
    });
    const quote = await fetchQuote(fetch, 5000, "EUR", "RSD");
    expect(urls[0]).toMatch(/\/quote\?from=EUR&to=RSD&amount=50&lang=en$/);
    expect(quote.market).toBe(588_961);
    expect(quote.offers.map((o) => [o.id, o.received, o.estimate])).toEqual([["paysend", 564_094, false], ["slow", 500_000, true]]);
    expect(quote.url).toBe("https://ccvia.app/?from=EUR&to=RSD&amount=50");
  });

  it("copes with a pair nobody serves", async () => {
    const quote = await fetchQuote(answer({ mid_result: 6674.4, providers: [], converter_url: "http://x" }).fetch, 500_000, "RUB", "RSD");
    expect(quote).toEqual({ market: 667_440, offers: [], url: "https://ccvia.app/" });
  });
});
