import { describe, expect, it } from "vitest";
import { CURRENCIES, currencyOfRegion } from "../src/currency.ts";
import { minorDigits } from "../src/money.ts";
import { fieldsOf, readSum, shopName, toldOf } from "../src/purchase.ts";

const read = (text: string, main: string, tag: string | null = null) =>
  readSum(text, { main, home: tag && currencyOfRegion(new Intl.Locale(tag).region!), languages: tag ? [tag] : [] });
const said = (text: string, main: string, tag: string | null = null) => {
  const sum = read(text, main, tag);
  return sum && `${sum.amount} ${sum.currency}`;
};

describe("the sum of a payment as the phone wrote it", () => {
  it("is read as the phones of many countries write it, in any currency", () => {
    const wrong: string[] = [];
    for (const tag of ["en-US", "en-GB", "en-CA", "fr-CA", "en-IN", "de-DE", "de-CH", "de-AT", "fr-FR", "es-ES", "es-MX", "es-AR", "pt-BR", "it-IT", "nl-NL", "pl-PL", "cs-CZ", "sr-Latn-RS", "sr-RS", "ru-RU", "uk-UA", "tr-TR", "sv-SE", "nb-NO", "da-DK", "ja-JP", "zh-CN", "zh-TW", "ko-KR", "he-IL", "ar-EG", "fa-IR", "th-TH", "vi-VN", "hu-HU", "bg-BG", "ka-GE", "id-ID", "en-ZA", "bn-BD", "en-RS", "ru-RS"]) {
      const main = currencyOfRegion(new Intl.Locale(tag).region!)!;
      for (const currency of CURRENCIES) {
        const written = new Intl.NumberFormat(tag, { style: "currency", currency });
        const places = written.resolvedOptions().maximumFractionDigits!;
        for (const sum of [4, 12.34, 1240, 23400.5, 1234567.89]) {
          const amount = Math.round(Number(sum.toFixed(places)) * 10 ** minorDigits(currency));
          const got = read(written.format(Number(sum.toFixed(places))), main, tag);
          if (got?.amount !== amount || got.currency !== currency) wrong.push(`${tag} ${written.format(sum)}: ${JSON.stringify(got)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it("asks the main currency and then the money of the place where several share a sign", () => {
    expect(said("$12.34", "EUR", "en-US")).toBe("1234 USD");
    expect(said("$12.34", "EUR", "en-CA")).toBe("1234 CAD");
    expect(said("$12.34", "AUD", "en-US")).toBe("1234 AUD");
    expect(said("$12.34", "EUR", "en-RS")).toBe("1234 USD");
    expect(said("CA$12.34", "USD", "en-US")).toBe("1234 CAD");
    expect(said("¥1,200", "EUR", "en-CN")).toBe("120000 CNY");
    expect(said("¥1,200", "EUR", "fr-FR")).toBe("1200 JPY");
    expect(said("120,00 kr.", "EUR", "da-DK")).toBe("12000 DKK");
    expect(said("120,00 kr", "EUR")).toBe("12000 SEK");
  });

  it("is in the main currency where it has no sign", () => {
    expect(said("12.34", "RSD")).toBe("1234 RSD");
    expect(said("1.234,50", "RSD")).toBe("123450 RSD");
    expect(said("12,5", "EUR")).toBe("1250 EUR");
    // Nobody pays at a till with a coin of a blockchain: the money of the place, or dollars.
    expect(said("12.34", "USDT", "en-RS")).toBe("1234 RSD");
    expect(said("12.34", "BTC")).toBe("1234 USD");
  });

  it("knows three digits after a point for a thousand, unless that money is written with three", () => {
    expect(said("RSD 1,240", "RSD")).toBe("124000 RSD");
    expect(said("KWD 1.240", "KWD")).toBe("1240 KWD");
    expect(said("1.240,500 KWD", "EUR")).toBe("1240500 KWD");
    expect(said("IQD 1,240", "IQD")).toBe("1240000 IQD");
    expect(said("1’240.50 CHF", "CHF")).toBe("124050 CHF");
    expect(said("¥1,240", "JPY")).toBe("1240 JPY");
  });

  it("is nothing where nothing was paid, or it isn't said", () => {
    for (const nothing of ["", " ", "€", "€0.00", "0", "-12.34 €", "−12.34 €", "(12.34)", "-€5.00", "€ -5", "123,456,789,012 €", "Maxi"]) expect(said(nothing, "EUR"), nothing).toBeNull();
  });
});

describe("the name of a shop", () => {
  it("doesn't shout, where the phone has only what a terminal is called", () => {
    expect(shopName("LIDL SRBIJA KD BEOGRAD")).toBe("Lidl Srbija KD Beograd");
    expect(shopName("MCDONALD'S BEOGRAD")).toBe("Mcdonald's Beograd");
    expect(shopName("ПЯТЁРОЧКА 1234 МОСКВА")).toBe("Пятёрочка 1234 Москва");
    expect(shopName("PEKARA KOD BRANKE DOO NIŠ")).toBe("Pekara Kod Branke DOO Niš");
    expect(shopName("ЧАЙ И КОФЕ ООО")).toBe("Чай И Кофе ООО");
  });

  it("is left as it is written otherwise", () => {
    for (const name of ["IKEA", "MAXI 321", "H&M", "7-ELEVEN", "Trader Joe’s", "SumUp *Kafeterija", "iStyle", ""]) expect(shopName(name)).toBe(name);
    expect(shopName("  Coffee \n House\u0000 ")).toBe("Coffee House");
  });

  it("is no longer than the title of an expense, and ends with a word", () => {
    expect(shopName("Very long name of a restaurant near the old fortress over the river Sava")).toBe("Very long name of a restaurant near the old fortress over");
    expect(shopName("A".repeat(80))).toBe("A".repeat(60));
  });
});

describe("what the phone sends", () => {
  it("is taken by the names the app tells people to give", () => {
    expect(toldOf([["shop", "Maxi"], ["sum", "RSD 1,240.00"]])).toEqual({ shop: "Maxi", sum: "RSD 1,240.00" });
    expect(toldOf([["Sum", " 4 € "], ["Shop", " Maxi "]])).toEqual({ shop: "Maxi", sum: "4 €" });
  });

  it("is taken by what else people call them, and by what they say", () => {
    expect(toldOf([["Merchant", "7-Eleven"], ["Amount", "12,34 €"], ["Card or Pass", "Visa 1234"]])).toEqual({ shop: "7-Eleven", sum: "12,34 €" });
    expect(toldOf([["продавец", "Пекара"], ["сумма", "240"]])).toEqual({ shop: "Пекара", sum: "240" });
    expect(toldOf([["a", "12,34 €"], ["b", "Lidl"]])).toEqual({ shop: "Lidl", sum: "12,34 €" });
    expect(toldOf([["text", "7-Eleven"], ["amount", "$4.00"]])).toEqual({ shop: "7-Eleven", sum: "$4.00" });
  });

  it("is a run by hand when both are empty, and nothing when there is no field for either", () => {
    expect(toldOf([["shop", ""], ["sum", ""]])).toEqual({ shop: "", sum: "" });
    expect(toldOf([["shop", "Maxi"], ["sum", ""]])).toEqual({ shop: "Maxi", sum: "" });
    expect(toldOf([["shop", "Maxi"]])).toEqual({ shop: "Maxi", sum: "" });
    expect(toldOf([])).toBeNull();
    expect(toldOf([["card", "Visa"]])).toBeNull();
    expect(toldOf([["url", "https://non-bank.app/pay/abc"]])).toBeNull();
    expect(toldOf([["a", ""], ["b", ""]])).toBeNull();
  });

  it("may be a plain text, a line for each", () => {
    expect(toldOf(fieldsOf("Merchant: Maxi\r\nAmount: RSD 1,240.00\nCard or Pass: Visa"))).toEqual({ shop: "Maxi", sum: "RSD 1,240.00" });
    expect(toldOf(fieldsOf("Maxi\n\n12,34 €"))).toEqual({ shop: "Maxi", sum: "12,34 €" });
    expect(toldOf(fieldsOf("Merchant:\nAmount:"))).toEqual({ shop: "", sum: "" });
    expect(toldOf(fieldsOf(""))).toBeNull();
  });
});
