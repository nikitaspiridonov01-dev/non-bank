import { describe, expect, it } from "vitest";
// @ts-expect-error A script of the deploy, with no types.
import { TEXTS } from "../scripts/bot-texts.mjs";
import { WEB_WORDS, webWords } from "../src/webwords.ts";

/** Every word of a set by its path. One that is made of what it is given is made twice: of numbers, and of a name and a sum. */
function said(words: object, path = ""): Map<string, unknown> {
  const all = new Map<string, unknown>();
  for (const [key, value] of Object.entries(words)) {
    const at = path ? `${path}.${key}` : key;
    if (typeof value === "function") {
      all.set(`${at}(numbers)`, value(2, 3));
      all.set(`${at}(texts)`, value("Ana", "€5"));
    } else if (typeof value === "object" && value !== null) {
      for (const [inner, text] of said(value, at)) all.set(inner, text);
    } else all.set(at, value);
  }
  return all;
}

describe("the words of the pages a browser opens", () => {
  it("are the same set in every language, with nothing left empty", () => {
    const english = said(WEB_WORDS.en!);
    expect(english.size).toBeGreaterThan(80);
    for (const [code, words] of Object.entries(WEB_WORDS)) {
      const theirs = said(words);
      expect([...theirs.keys()].sort(), code).toEqual([...english.keys()].sort());
      for (const [key, text] of theirs) {
        expect(typeof text, `${code} ${key}`).toBe("string");
        expect((text as string).trim(), `${code} ${key}`).not.toBe("");
        expect(text as string, `${code} ${key}`).not.toMatch(/undefined|NaN|\[object/);
      }
      expect(words.lang, code).toBe(code);
      // What amounts and dates are written by is something the runtime knows how to write.
      expect(Intl.NumberFormat.supportedLocalesOf([words.locale]), code).toHaveLength(1);
      expect(Intl.DateTimeFormat.supportedLocalesOf([words.dates]), code).toHaveLength(1);
    }
  });

  it("put a name into every sentence about someone as it is written", () => {
    for (const [code, words] of Object.entries(WEB_WORDS)) {
      for (const [key, text] of said(words)) {
        // The few that are the same for everyone need no name: a button in a card that has it already.
        if (key.endsWith("(texts)") && !/^(debts\.)?(iPaid|theyPaid|yes|more|paidUp)\(/.test(key) && !/^(sharedBy|part|parts|percent|receipt|debts\.earlier)\(/.test(key)) {
          expect(text as string, `${code} ${key}`).toContain("Ana");
        }
      }
    }
  });

  it("count in Russian the way Russian counts", () => {
    const ru = WEB_WORDS.ru!;
    expect([1, 2, 5, 11, 21, 22].map(ru.parts)).toEqual(["1 доля", "2 доли", "5 долей", "11 долей", "21 доля", "22 доли"]);
    expect([ru.part(2, 3), ru.part(1, 21), ru.part(3, 11)]).toEqual(["2 из 3 долей", "1 из 21 доли", "3 из 11 долей"]);
    expect([1, 3, 5, 12, 31].map(ru.receipt)).toEqual(["Чек · 1 строка", "Чек · 3 строки", "Чек · 5 строк", "Чек · 12 строк", "Чек · 31 строка"]);
    expect([ru.percent(30), ru.percent(12.5)]).toEqual(["30 %", "12,5 %"]);
    expect([1, 4, 21].map(ru.debts.earlier)).toEqual(["И ещё 1 более ранний.", "И ещё 4 более ранних.", "И ещё 21 более ранний."]);
  });

  it("are picked by what a browser says it reads", () => {
    const lang = (header: string | null) => webWords(header).lang;
    expect(lang("ru")).toBe("ru");
    expect(lang("ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7")).toBe("ru");
    expect(lang("RU-ru")).toBe("ru");
    expect(lang("en-GB,en;q=0.9,ru;q=0.8")).toBe("en");
    // The most wanted of those the pages speak, however the list is ordered.
    expect(lang("en;q=0.3, ru;q=0.8")).toBe("ru");
    expect(lang("uk-UA,uk;q=0.9,ru;q=0.8,en;q=0.7")).toBe("ru");
    // Nothing they speak, nothing wanted, nothing at all.
    for (const header of [null, "", "*", "pl", "ru;q=0", "constructor", "__proto__", "toString;q=1"]) {
      expect(lang(header), String(header)).toBe("en");
    }
    // A weight that is no number is no weight: the language is wanted as much as one without any.
    expect(lang("ru;q=abc,en")).toBe("ru");
  });
});

describe("what Telegram shows of the bot before anyone has written to it", () => {
  const texts = TEXTS as Record<string, { about: string; short: string; commands: { command: string; description: string }[] }>;

  it("is there in every language the pages are in, and for everyone else in English", () => {
    expect(Object.keys(texts).map((code) => code || "en").sort()).toEqual(Object.keys(WEB_WORDS).sort());
  });

  it("is as long as Telegram takes, and names the same commands", () => {
    for (const [code, { about, short, commands }] of Object.entries(texts)) {
      expect(about.length, code).toBeGreaterThan(200);
      expect(about.length, code).toBeLessThanOrEqual(512);
      expect(short.length, code).toBeGreaterThan(40);
      expect(short.length, code).toBeLessThanOrEqual(120);
      expect(commands.map(({ command }) => command), code).toEqual(["start", "help", "stickers", "paysupport"]);
      for (const { description } of commands) expect(description.length, code).toBeGreaterThan(5);
      expect(new Set(commands.map(({ description }) => description)).size, code).toBe(commands.length);
    }
  });
});
