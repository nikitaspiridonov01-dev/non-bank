import { describe, expect, it } from "vitest";
import { type Device, exampleAmount, likelyCurrency, thisDevice } from "../src/lib/where.ts";

/** A few countries and their time zones, as a device knows them. */
const ZONES: Readonly<Record<string, readonly string[]>> = {
  RS: ["Europe/Belgrade"], DE: ["Europe/Berlin", "Europe/Busingen"], HR: ["Europe/Zagreb"], GB: ["Europe/London"],
  US: ["America/New_York", "America/Chicago", "America/Los_Angeles"], RU: ["Europe/Moscow", "Asia/Vladivostok"],
  // Shared by two countries with the same money, and by two with different money.
  AT: ["Europe/Vienna"], LI: ["Europe/Vaduz", "Europe/Zurich"], CH: ["Europe/Zurich"],
  XA: ["Africa/Nowhere"], NO: ["Europe/Oslo", "Arctic/Shared"], IS: ["Atlantic/Reykjavik", "Arctic/Shared"],
};
const device = (timeZone: string | null, ...languages: string[]): Device => ({ timeZone, languages, zonesOf: (region) => ZONES[region] ?? [] });

describe("the money a newcomer most likely pays with", () => {
  it("is the one of the country their clock is set to, whatever language they speak", () => {
    expect(likelyCurrency(device("Europe/Belgrade", "ru-RU", "en"))).toBe("RSD");
    expect(likelyCurrency(device("Europe/Berlin", "tr"))).toBe("EUR");
    expect(likelyCurrency(device("America/Chicago", "es-MX"))).toBe("USD");
    expect(likelyCurrency(device("Asia/Vladivostok"))).toBe("RUB");
    expect(likelyCurrency(device("Europe/Zagreb", "hr"))).toBe("EUR");
  });

  it("takes a zone that several countries share when they pay with the same money, and not otherwise", () => {
    // Zurich is Switzerland's and Liechtenstein's: francs in both.
    expect(likelyCurrency(device("Europe/Zurich"))).toBe("CHF");
    // Kroner of two kinds: the language decides, or nothing does.
    expect(likelyCurrency(device("Arctic/Shared", "is"))).toBe("ISK");
    expect(likelyCurrency(device("Arctic/Shared"))).toBeNull();
  });

  it("falls back to the country of the language when the clock says no place", () => {
    expect(likelyCurrency(device("UTC", "sr-RS", "en-US"))).toBe("RSD");
    expect(likelyCurrency(device("Etc/GMT-2", "en-GB"))).toBe("GBP");
    expect(likelyCurrency(device(null, "de"))).toBe("EUR");
    // A language alone stands for the country most of its speakers live in.
    expect(likelyCurrency(device(null, "ru"))).toBe("RUB");
    expect(likelyCurrency(device("Mars/Olympus", "ja"))).toBe("JPY");
    // The first language that says something wins.
    expect(likelyCurrency(device(null, "not a language", "eo", "pl"))).toBe("PLN");
  });

  it("knows a zone under its old name and its new one", () => {
    const old = { ...device("Asia/Kolkata"), zonesOf: (region: string) => (region === "IN" ? ["Asia/Calcutta"] : region === "UA" ? ["Europe/Kyiv", "Europe/Simferopol"] : []) };
    expect(likelyCurrency(old)).toBe("INR");
    expect(likelyCurrency({ ...old, timeZone: "Asia/Calcutta" })).toBe("INR");
    expect(likelyCurrency({ ...old, timeZone: "Europe/Kiev" })).toBe("UAH");
    expect(likelyCurrency({ ...old, timeZone: "Europe/Kyiv" })).toBe("UAH");
  });

  it("asks about the country of the language first, and looks no further when the clock agrees", () => {
    const asked: string[] = [];
    const home = { ...device("Europe/Belgrade", "sr-RS"), zonesOf: (region: string) => { asked.push(region); return ZONES[region] ?? []; } };
    expect([likelyCurrency(home), asked]).toEqual(["RSD", ["RS"]]);
    // Abroad every country is asked; the answer is the same as without the hint.
    asked.length = 0;
    expect(likelyCurrency({ ...home, languages: ["ru-RU"] })).toBe("RSD");
    expect(asked.length).toBeGreaterThan(100);
  });

  it("says nothing when it knows nothing", () => {
    expect(likelyCurrency(device(null))).toBeNull();
    expect(likelyCurrency(device("UTC", "eo"))).toBeNull();
    // A group of countries is not a place either.
    expect(likelyCurrency(device("Africa/Nowhere"))).toBeNull();
  });

  it("reads this device without failing, wherever it runs", () => {
    const here = thisDevice(["sr"]);
    expect(here.languages).toContain("sr");
    expect(here.zonesOf("RS")).toContain("Europe/Belgrade");
    expect(here.zonesOf("not a country")).toEqual([]);
    expect(likelyCurrency({ ...here, timeZone: "Europe/Belgrade" })).toBe("RSD");
    expect(likelyCurrency({ ...here, timeZone: "Asia/Tokyo" })).toBe("JPY");
    expect(likelyCurrency({ ...here, timeZone: "Europe/Podgorica" })).toBe("EUR");
  });
});

describe("the sum of the example a newcomer plays with", () => {
  const rates = { base: "USD", updatedAt: 0, rates: { USD: 1, EUR: 0.9, RSD: 105, JPY: 150, HUF: 360, GBP: 0.78, KWD: 0.31, TRY: 41, BAD: 0 } };

  it("is about a pizza for two, as a round number in their money", () => {
    // In minor units: twenty euros, two thousand dinars, three thousand yen.
    expect(["EUR", "USD", "GBP"].map((code) => exampleAmount(code, rates))).toEqual([2000, 2000, 2000]);
    expect(exampleAmount("RSD", rates)).toBe(200_000);
    expect(exampleAmount("JPY", rates)).toBe(3000);
    expect(exampleAmount("HUF", rates)).toBe(800_000);
    expect(exampleAmount("TRY", rates)).toBe(90_000);
    // Dinars of Kuwait have three decimals, and a few of them buy a pizza.
    expect(exampleAmount("KWD", rates)).toBe(7000);
  });

  it("is twenty of anything while the rates are not known", () => {
    expect([exampleAmount("EUR", null), exampleAmount("RSD", null), exampleAmount("JPY", null)]).toEqual([2000, 2000, 20]);
    // A currency the rates don't have, or have wrong.
    expect([exampleAmount("GEL", rates), exampleAmount("BAD", rates)]).toEqual([2000, 2000]);
  });
});
