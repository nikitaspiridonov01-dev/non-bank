import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { wordsFor } from "../../packages/server/src/words.ts";
import { a } from "../src/access/words.ts";
import { c } from "../src/claims/words.ts";
import { k } from "../src/stickers/words.ts";
import { x } from "../src/exchange/words.ts";
import { en } from "../src/i18n/en.ts";
import { LANGUAGES, type Language, languageFor, remember, remembered, setLanguage, spoken, t } from "../src/i18n/index.ts";
import { leaf, money, monthAndYear, titled, weekdayHead } from "../src/lib/format.ts";
import { percentParts, pointOf, typedParts, typedPercent } from "../src/lib/typed.ts";
import { p } from "../src/pay/words.ts";
import { f } from "../src/people/words.ts";
import { more } from "../src/screens/settings-words.ts";
import { u } from "../src/unfinished/words.ts";
import { w } from "../src/wallets/words.ts";

/** What stands in for whatever a text is made of: names and sums, numbers that take every plural form, a list, a kind of wallet, links. */
const GIVEN: unknown[][] = [
  ["Anna", "€5", "Boris", "Dinner"], [1, 2, 3, 4], [2, 3, 4, 5], [5, 6, 7, 8], [21, 22, 25, 31], [0, 0, 0, 0], [["Anna", "Boris"], "€5", "Boris", "Dinner"],
  ["ton", "Anna", "€5", "Boris"], ["Anna", true, "€5", 3], ["Anna", false, "€5", 3], [{ all: "/all", month: "/month", last: "/last", year: "/year", debts: "/debts", connector: "/mcp" }],
];

/**
 * Every text of a set of words by its path, as the list of what it can say:
 * one text, or for a text made of what it is given, one of each of `GIVEN`
 * that it can be made of.
 */
function said(words: object, path = ""): Map<string, unknown[]> {
  const all = new Map<string, unknown[]>();
  for (const [key, value] of Object.entries(words)) {
    const at = path ? `${path}.${key}` : key;
    if (typeof value === "function") {
      all.set(`${at}()`, GIVEN.flatMap((given) => {
        try {
          const text: unknown = value(...given);
          // Not what this one is made of.
          return typeof text === "string" && /undefined|\[object/.test(text) ? [] : [text];
        } catch {
          return [];
        }
      }));
    } else if (Array.isArray(value)) all.set(`${at}[]`, value);
    else if (typeof value === "object" && value !== null) {
      for (const [inner, texts] of said(value, at)) all.set(inner, texts);
    } else all.set(at, [value]);
  }
  return all;
}

/** The English of the whole app: what comes with its first script, and the words of the parts that come later. */
const english = (): Pick<Language, "words" | "parts"> => ({ words: en, parts: { wallets: w, more, people: f, exchange: x, pay: p, unfinished: u, access: a, claims: c, stickers: k } });

/** What is no text to read: how numbers and days are written. */
const SETTINGS = new Set(["words.locale", "words.weekdays"]);

/** What the user hands to an AI: half of it is the table's own words and signs, the same in every language (exchange.test.ts reads it in each of them). */
const FOR_AN_AI = "parts.exchange.request";
/** The words in it that are the table's. */
const OF_THE_TABLE = /\{\w+\}|^- [\w-]+|\b(?:expense|income|payback|paid_by|for|me|csv|UTF-8)\b/gm;

/** What stands on an iPhone, in the pictures of what to tap there: Apple's own words, some of them the English ones, and nothing where they aren't known. */
const ON_THE_PHONE = /^parts\.pay\.there\./;

/** Names that are the same in every language, what an AI's own app calls its settings, what is written into a link by hand, and what the texts above were given. */
const SAME = /Non Bank|Apple(?: Pay)?|\*(?:Wallet|shop|sum|Continue|Add|Connect|No sign-in|Web search|Settings|Capabilities|Connectors|Plugins|Add custom MCP server|today|week|month|last-month|year|\?\w+=\w+)\*|Telegram|Splitwise|Settle Up|Spliit|IHateMoney|Cospend|Tricount|Splitser|Excel|Numbers|ChatGPT|Claude|Gemini|Google(?: Sheets)?|iPhone|iOS|Gram|Bitcoin|Ethereum|Solana|Litecoin|Dogecoin|Tron|Avalanche|Base|BNB Chain|Polygon|Arbitrum|Optimism|[A-Z]{2,5}\b|Anna|anna|Boris|Dinner|ton|true|false|0x[0-9a-f…]+|[\w.-]+\.app\b|\/[a-z]+|@\w+/g;

/** Words that are the same in English and in a language of the same letters: the only ones that may be left as they are. */
const TWINS: Readonly<Record<string, string>> = {
  de: "Plus|Minus|Service|Details|Name|Smileys|Export|Import|Wallets|Transfers?|Link",
  es: "Total",
  fr: "Plus|Service|[Pp]arts?|Total|Smileys|Transaction|Note",
};

describe("the languages the app speaks", () => {
  it("each say everything English says, and leave nothing empty", async () => {
    const theirs = said(english());
    expect(theirs.size).toBeGreaterThan(700);
    for (const [path, texts] of theirs) expect(texts.length, path).toBeGreaterThan(0);
    for (const [code, { name, load }] of Object.entries(LANGUAGES)) {
      expect(name.trim(), code).not.toBe("");
      if (!load) continue;
      const { words, parts } = await load();
      const ours = said({ words, parts });
      expect([...ours.keys()].sort(), code).toEqual([...theirs.keys()].sort());
      for (const [path, texts] of ours) {
        expect(texts.length, `${code} ${path}`).toBeGreaterThan(0);
        // What it says is of the same kind: a text where English has a text, a list where it has a list.
        expect(typeof texts[0], `${code} ${path}`).toBe(typeof theirs.get(path)![0]);
        if (theirs.get(path)!.includes("") || ON_THE_PHONE.test(path)) continue;
        for (const text of texts) if (typeof text === "string") expect(text.trim(), `${code} ${path}`).not.toBe("");
      }
    }
  });

  it("have nothing left in English: a Russian text is in Russian letters, but for the names of things", async () => {
    const ours = said(await LANGUAGES.ru!.load!());
    const left = [...ours].flatMap(([path, texts]) => (SETTINGS.has(path) || ON_THE_PHONE.test(path) ? [] : texts)
      .filter((text) => typeof text === "string" && /[A-Za-z]{2,}/.test((path === FOR_AN_AI ? text.replace(/\w+\.csv/g, "").replace(OF_THE_TABLE, "") : text).replace(SAME, ""))).map((text) => `${path}: ${text as string}`));
    expect([...new Set(left)]).toEqual([]);
  });

  it.each(Object.keys(TWINS))("have nothing left in English: a text in %s is the English one only where the word is the same", async (code) => {
    const theirs = said(english());
    const { words, parts } = await LANGUAGES[code]!.load!();
    const twins = new RegExp(`\\b(${TWINS[code]})\\b`, "g");
    const left = [...said({ words, parts })].flatMap(([path, texts]) => (SETTINGS.has(path) || ON_THE_PHONE.test(path) ? [] : texts)
      // A count that was given a name says it is no number, in both.
      .filter((text, i) => typeof text === "string" && text === theirs.get(path)![i] && !text.includes("NaN") && /\p{L}{2,}/u.test(text.replace(SAME, "").replace(twins, ""))).map((text) => `${path}: ${text as string}`));
    expect([...new Set(left)]).toEqual([]);
  });

  it("are written with the signs each of them is written with", async () => {
    const broken: string[] = [];
    for (const [code, { load }] of Object.entries(LANGUAGES)) {
      const language = load ? await load() : english();
      for (const [path, texts] of said({ words: language.words, parts: language.parts })) {
        for (const text of texts) {
          // What stands for a name nobody gave is a sign and no sentence.
          if (typeof text !== "string" || SETTINGS.has(path) || path === FOR_AN_AI || !/\p{L}/u.test(text)) continue;
          // The end of a link begins with such a sign too, and asks nothing.
          const count = (sign: string) => text.replace(/\*\?\S+\*/g, "").split(sign).length - 1;
          const wrong = /["']/.test(text) ? "a straight quote or apostrophe"
            : code === "es" && (count("?") !== count("¿") || count("!") !== count("¡")) ? "a question or an exclamation that isn't opened"
            : code === "fr" && /[^\s?!][?!;:»](?=\s|$)|«(?!\u00a0)/.test(text) ? "no space before a sign"
            : code === "fr" && / [?!;:»]/.test(text) ? "a space a line can break at before a sign"
            : code === "de" && /[«»”]/.test(text) ? "quotes of another language"
            : (code === "es" || code === "ru") && /[“”„]/.test(text) ? "quotes of another language"
            : null;
          if (wrong) broken.push(`${code} ${path}: ${wrong}: ${text}`);
        }
      }
    }
    expect([...new Set(broken)]).toEqual([]);
  });

  it.each(Object.keys(LANGUAGES))("call what is to be tapped on an iPhone the same in %s where a step tells of it and where its picture shows it", async (code) => {
    const { load } = LANGUAGES[code]!;
    const { steps, taps, there, action } = load ? (await load()).parts.pay : p;
    // Signs, what is typed in, and what the Wallet app is called on an iPhone that calls it by its English name.
    const shown = new Set<string>([...Object.values(there), action.shop, action.sum, "shop", "sum", "•••", "ⓘ", "▶", "+", "URL", "Wallet"]);
    const names = (["ready", "switch", "locked", "join", "shortcut", "fetch", "cards", "names", "fields", "payment"] as const)
      .flatMap((step) => [...[...steps[step], ...(step === "fields" || step === "payment" ? taps[step] : [])].join(" ").matchAll(/\*([^*]+)\*/g)].map(([, name]) => `${step}: ${name}`));
    expect(names.length).toBeGreaterThan(26);
    expect(names.filter((name) => !shown.has(name.split(": ")[1]!))).toEqual([]);
  });

  it("are found for whatever Telegram or the browser calls a language, and English stands in for the rest", () => {
    expect(["ru", "ru-RU", "RU", " ru_RU ", "en", "en-GB"].map(languageFor)).toEqual(["ru", "ru", "ru", "ru", "en", "en"]);
    expect(["pl", "uk", "", "x", "constructor", "__proto__", "r"].map(languageFor)).toEqual(["en", "en", "en", "en", "en", "en", "en"]);
    expect(["de-AT", "es-419", "fr_CA"].map(languageFor)).toEqual(["de", "es", "fr"]);
    // Offered in this order, each under its own name.
    expect(Object.entries(LANGUAGES).map(([code, { name }]) => `${code}: ${name}`)).toEqual(["en: English", "de: Deutsch", "es: Español", "fr: Français", "ru: Русский"]);
  });

  it("count the way each of them counts", async () => {
    const ru = (await LANGUAGES.ru!.load!()).words;
    const forms = (say: (n: number) => string) => [1, 2, 5, 11, 21, 22, 25, 101].map(say);
    expect(forms(ru.time.count.days)).toEqual(["1 день", "2 дня", "5 дней", "11 дней", "21 день", "22 дня", "25 дней", "101 день"]);
    expect(forms(ru.expenses.inDays)).toEqual(["через 1 день", "через 2 дня", "через 5 дней", "через 11 дней", "через 21 день", "через 22 дня", "через 25 дней", "через 101 день"]);
    expect(forms(ru.split.moreLines)).toEqual(["ещё 1 строка", "ещё 2 строки", "ещё 5 строк", "ещё 11 строк", "ещё 21 строка", "ещё 22 строки", "ещё 25 строк", "ещё 101 строка"]);
    expect(forms(ru.tip.send)).toEqual([
      "Отправить 1 звезду", "Отправить 2 звезды", "Отправить 5 звёзд", "Отправить 11 звёзд", "Отправить 21 звезду", "Отправить 22 звезды", "Отправить 25 звёзд", "Отправить 101 звезду",
    ]);
    // People who share something are counted in figures, which the eye finds at once in a line. Only what two share evenly has a word that says it shorter.
    const { split, compose } = ru;
    expect([split.paid(ru.you), split.paid("Мила"), ...[2, 7, 8, 21, 22].map(split.severalPaid)]).toEqual(
      ["Вы платите", "Платит Мила", "Платят 2 человека", "Платят 7 человек", "Платят 8 человек", "Платит 21 человек", "Платят 22 человека"]);
    expect([2, 3, 21].map((n) => compose.ways.equal("Вы платите", n))).toEqual(["Вы платите, делим пополам", "Вы платите, делим поровну на 3", "Вы платите, делим поровну на 21"]);
    expect([1, 2, 5, 21].map((n) => split.partsOf(n, 21))).toEqual(["1 доля из 21", "2 доли из 21", "5 долей из 21", "21 доля из 21"]);
    expect([split.line.part(1, 3), split.line.part(2, 21), compose.ways.parts("Платит Мила", 2)]).toEqual(["1 из 3 долей", "2 из 21 доли", "Платит Мила, делим по долям на 2"]);
    // A thousand is written apart, the way the language writes it.
    expect(ru.time.count.days(1500)).toBe("1\u00a0500 дней");
    expect(forms(en.time.count.days).slice(0, 3)).toEqual(["1 day", "2 days", "5 days"]);
  });
});

describe("the app in each of the others", () => {
  beforeAll(() => { vi.stubGlobal("document", { documentElement: { lang: "en" } }); });
  afterAll(async () => {
    await setLanguage("en");
    vi.unstubAllGlobals();
  });

  it.each([
    ["de", ["22,50\u00a0€", "1.250\u00a0RSD", "12,50\u00a0USDT"], "Dezember 2026", ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], "Dez"],
    ["es", ["22,50\u00a0€", "1250\u00a0RSD", "12,50\u00a0USDT"], "Diciembre de 2026", ["L", "M", "X", "J", "V", "S", "D"], "dic"],
    ["fr", ["22,50\u00a0€", "1\u202f250\u00a0RSD", "12,50\u00a0USDT"], "Décembre 2026", ["L", "M", "M", "J", "V", "S", "D"], "déc"],
  ] as const)("writes money and days the way %s does", async (code, sums, month, week, leafed) => {
    expect(await setLanguage(code)).toBe(true);
    expect([money(2250, "EUR"), money(125_000, "RSD"), money(1250, "USDT")]).toEqual(sums);
    expect(pointOf(t.locale)).toBe(",");
    expect(monthAndYear(new Date(2026, 11, 1))).toBe(month);
    expect([0, 1, 2, 3, 4, 5, 6].map(weekdayHead)).toEqual(week);
    expect(leaf(Math.floor(new Date(2026, 11, 24, 12).getTime() / 1000)).month).toBe(leafed);
  });

  it.each(Object.keys(LANGUAGES))("says in %s what the server writes on the picture a link is shown with, and next to it, and what it answers a shortcut", async (code) => {
    await setLanguage(code);
    const { card, share, access } = wordsFor(code);
    // In the app it stands in the quotes of the language.
    expect(a.api.any.says("5").replace(/[“”„«»]\u00a0?|\u00a0(?=»)/g, "")).toBe(`${access.spentWhen(access.periods.today)}${access.colon}5`);
    const { general, ...kinds } = t.categories;
    expect(card.kinds, `for "${general}" there is none`).toEqual(kinds);
    expect(share.split("Taxi")).toBe(t.split.sendText("Taxi"));
    expect(share.debts).toBe(t.friend.linkText);
    expect(share.group("Flat")).toBe(f.groupInviteText("Flat"));
  });
});

describe("the app in Russian", () => {
  /** Noon of a day, in the time of the machine the tests run on, as the app counts days. */
  const noon = (year: number, month: number, day: number) => Math.floor(new Date(year, month - 1, day, 12).getTime() / 1000);
  const page = { documentElement: { lang: "en" } };
  beforeAll(async () => {
    vi.stubGlobal("document", page);
    expect(await setLanguage("ru-RU")).toBe(true);
  });
  afterAll(async () => {
    await setLanguage("en");
    vi.unstubAllGlobals();
  });
  beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 25, 9), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  it("says everything in it at once: the first script's words and those of the parts that came later", () => {
    expect(spoken()).toBe("ru");
    expect(page.documentElement.lang).toBe("ru");
    expect([t.today, t.settings.language, f.copy, more.wallets, w.refresh, x.samples]).toEqual(["Сегодня", "Язык", "Скопировать", "Криптокошельки", "Обновить", "Попробуйте:"]);
  });

  it("writes money and numbers the Russian way", () => {
    expect([money(2250, "EUR"), money(-125_000, "RSD"), money(1250, "USDT")]).toEqual(["22,50\u00a0€", "−1\u00a0250\u00a0RSD", "12,50\u00a0USDT"]);
    expect(pointOf("ru")).toBe(",");
    expect(pointOf("en")).toBe(".");
    // As far as it is typed: the comma comes with the key that types it, and the sign stands where the language puts it.
    expect(typedParts("12.5", "EUR", "ru")).toEqual({ before: "", typed: "12,5", ghost: "0", after: "\u00a0€" });
    expect(typedParts("12.5", "EUR", "en")).toEqual({ before: "€", typed: "12.5", ghost: "0", after: "" });
    expect(typedParts("1234.", "EUR", "ru")).toEqual({ before: "", typed: "1\u00a0234,", ghost: "00", after: "\u00a0€" });
    expect([typedPercent("12.5", "ru"), typedPercent("12.5", "en")]).toEqual(["12,5\u00a0%", "12.5%"]);
    expect(percentParts("7.", "ru")).toEqual({ before: "", typed: "7,", ghost: "", after: "\u00a0%" });
  });

  it("names days and months as a Russian calendar does", () => {
    expect(leaf(noon(2026, 12, 25))).toEqual({ month: "дек", day: "25", under: "Сегодня" });
    expect(leaf(noon(2026, 12, 24)).under).toBe("Вчера");
    expect(leaf(noon(2026, 12, 22))).toEqual({ month: "дек", day: "22", under: "вт" });
    // May is whole in short, and has no full stop to lose.
    expect(leaf(noon(2026, 5, 9)).month).toBe("май");
    expect(monthAndYear(new Date(2026, 11, 1))).toBe("Декабрь 2026");
    expect([0, 1, 2, 3, 4, 5, 6].map(weekdayHead)).toEqual(["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]);
    expect([titled("евро"), titled("сербский динар"), titled("Евро"), titled("")]).toEqual(["Евро", "Сербский динар", "Евро", ""]);
  });

  it("goes back to English with everything it says", async () => {
    expect(await setLanguage("pl")).toBe(true);
    expect([spoken(), page.documentElement.lang, t.today, f.copy, more.wallets, w.refresh, x.samples]).toEqual(["en", "en", "Today", "Copy", "Crypto wallets", "Refresh", "Try one:"]);
    expect(monthAndYear(new Date(2026, 11, 1))).toBe("December 2026");
    expect([0, 1, 2, 3, 4, 5, 6].map(weekdayHead)).toEqual(["M", "T", "W", "T", "F", "S", "S"]);
    expect(await setLanguage("ru")).toBe(true);
  });

  it("keeps the last language asked for when two are asked for at once", async () => {
    const [first, second] = await Promise.all([setLanguage("ru"), setLanguage("en")]);
    expect([first, second, spoken()]).toEqual([false, true, "en"]);
    expect(await setLanguage("ru")).toBe(true);
  });
});

describe("the language picked on this device", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("is remembered before anything else is known, and forgotten when it follows Telegram again", () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key),
    });
    expect(remembered()).toBe("");
    remember("ru");
    expect(remembered()).toBe("ru");
    remember("");
    expect(remembered()).toBe("");
    expect(kept.size).toBe(0);
  });

  it("is simply not known where nothing can be kept", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); }, removeItem: () => { throw new Error("denied"); } });
    expect(remembered()).toBe("");
    expect(() => remember("ru")).not.toThrow();
  });
});
