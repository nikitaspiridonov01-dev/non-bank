import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_CATEGORIES } from "@nonbank/core";
import { LANGUAGES, kinds, setLanguage } from "../src/i18n/index.ts";
import { emojiNames, grouped, lookUp, named, picturesFor } from "../src/lib/emoji.ts";
import { NAMES } from "../src/lib/emoji-names.en.ts";
import { plain } from "../src/lib/find.ts";
import { BESIDE, type Kind, SMALL, guess, pastOf, told } from "../src/lib/guess.ts";
import { PICTURES } from "../src/lib/pictures.ts";

const bare = (emoji: string) => emoji.replaceAll("\uFE0F", "");
const categories = new Set(DEFAULT_CATEGORIES.map(({ id }) => id));

/** What expenses are called in each language, and what they are: with the ends words take, and what shouldn't be taken for something else. */
const CALLED: Readonly<Record<string, readonly [title: string, category: string | null, emoji?: string][]>> = {
  ru: [
    ["Ужин с Милой", "food", "🍽️"], ["обедали в кафе", "food"], ["В аптеке", "healthcare", "💊"], ["Такси до дома", "transport", "🚕"], ["За квартиру, декабрь", "rent", "🏠"],
    ["Продукты 24.12", "groceries", "🛒"], ["ПЯТЁРОЧКА", "groceries"], ["пятерочка", "groceries"], ["Билеты в кино", "entertainment", "🍿"], ["Подарок Боре", "gift", "🎁"],
    ["Цветы маме", "gift"], ["Чай с тортом", "food", "☕️"], ["Метро", "transport", "🚌"], ["Самолёт в Рим", "transport", "✈️"], ["самолеты", "transport", "✈️"],
    ["Стиральная машина", "electronics", "🔌"], ["Аренда машины", "transport", "🚗"], ["Аренда лыж", "entertainment"], ["Аренда", "rent"], ["Йога", "healthcare", "🏋️"],
    ["Подписка на кинопоиск", "subscription"], ["Uber", "transport", "🚕"], ["Netflix", "subscription"], ["Корм для кошки", "pet"], ["Зарплата", "salary", "💰"],
    // Begin like one of the words, and mean something else.
    ["Йогурт", null], ["Поездка на море", null], ["Премьера", null], ["Операция", null], ["Катеринг", null], ["Котлеты", null], ["Съёмка", null], ["Кедровые орехи", null],
    ["Разное", null], ["Боря", null],
  ],
  es: [
    ["Cena con Mila", "food", "🍽️"], ["Cenas", "food"], ["Café con leche", "food", "☕️"], ["cafes", "food"], ["Farmacia", "healthcare", "💊"], ["Taxi a casa", "transport", "🚕"],
    ["Alquiler de diciembre", "rent", "🏠"], ["Alquiler de coche", "transport", "🚗"], ["La compra", "groceries", "🛒"], ["Entradas de cine", "entertainment", "🍿"],
    ["Regalo para Boris", "gift", "🎁"], ["Gasolina", "transport", "⛽️"], ["Gas", "utilities"], ["Luz", "utilities", "💡"], ["Nómina", "salary"], ["Pienso del gato", "pet"],
    ["Vuelos a Roma", "transport", "✈️"], ["Uber", "transport"], ["Varios", null], ["Bolsa", null],
  ],
  de: [
    ["Abendessen mit Mila", "food", "🍽️"], ["Kaffee", "food", "☕️"], ["Apotheke", "healthcare", "💊"], ["Taxi nach Hause", "transport", "🚕"], ["Miete Dezember", "rent", "🏠"],
    ["Mietwagen", "transport", "🚗"], ["Einkauf bei Rewe", "groceries", "🛒"], ["Kinokarten", "entertainment", "🍿"], ["Geburtstagsgeschenk", "gift", "🎁"], ["Tanken", "transport", "⛽️"],
    ["Stromrechnung", "utilities", "💡"], ["Zugticket", "transport", "🚆"], ["Straßenbahn", "transport", "🚌"], ["Hundefutter", "pet"], ["Bücher", "education", "📚"], ["Gehalt", "salary"],
    ["Hundert Euro", null], ["Buchung", null], ["Kaffeemaschine", "electronics"], ["Handyvertrag", "utilities"], ["Verschiedenes", null],
  ],
  fr: [
    ["Dîner avec Mila", "food", "🍽️"], ["diner", "food"], ["Pharmacie", "healthcare", "💊"], ["Taxi", "transport", "🚕"], ["Loyer de décembre", "rent", "🏠"],
    ["Courses", "groceries", "🛒"], ["Places de cinéma", "entertainment", "🍿"], ["Cadeaux", "gift", "🎁"], ["Gâteaux", "food", "🍰"], ["Essence", "transport", "⛽️"],
    ["Électricité", "utilities", "💡"], ["Croquettes du chat", "pet"], ["Livres", "education", "📚"], ["Livraison", null], ["Salaire", "salary"], ["Lave-linge", "electronics"],
    ["Divers", null],
  ],
};

/** What a name is after another one was filed by the user, somewhere everyone else wouldn't. */
const AFTER: Readonly<Record<string, readonly [before: string, title: string, there: boolean][]>> = {
  ru: [
    ["Лидл", "LIDL SRBIJA KD", true], ["Maxi", "МАКСИ, Београд", true], ["Кофе с Даней", "Кофе с Катей", true], ["Сауна", "Сауна в отеле", true], ["Садик за январь", "Садик, февраль", true],
    ["Билеты", "Билет", false], ["Парикмахерская", "В парикмахерской у Лены", true], ["Химчистка", "За химчистку", true], ["Прачечная у дома", "Прачечной", true], ["Марина", "Мария", false], ["Уборка", "Оплата уборки", true], ["Такси в Сочи", "Такси домой", false], ["Кино с Милой", "Ужин с Милой", false],
  ],
  es: [["Mercadona", "Mercadona Sol", true], ["Café con Ana", "Cafés", true], ["Guardería de enero", "Guardería, febrero", true], ["Peluquería", "Pago de la peluquería", true], ["Cine con Mila", "Cena con Mila", false]],
  de: [["Billa", "BILLA Wien", true], ["Kaffee mit Dan", "Kaffee", true], ["Kita Januar", "Kita für Februar", true], ["Friseur", "Beim Friseur", true], ["Kita", "Kittel", false], ["Kino mit Mila", "Abendessen mit Mila", false]],
  fr: [["Boulangerie Paul", "Paul", true], ["Café avec Dan", "Cafés", true], ["Crèche de janvier", "Crèche, février", true], ["Coiffeur", "Chez le coiffeur", true], ["Cinéma avec Mila", "Dîner avec Mila", false]],
};

/** Words that emoji are looked up by, and one that has to be among the first found. */
const LOOKED: Readonly<Record<string, readonly [typed: string, emoji: string][]>> = {
  ru: [
    ["пицца", "🍕"], ["пиццы", "🍕"], ["пиц", "🍕"], ["собака", "🐶"], ["собаки", "🐶"], ["кофе", "☕"], ["дом", "🏠"], ["рыбалка", "🎣"], ["аптека", "💊"], ["апт", "💊"],
    ["чай", "☕"], ["ёлка", "🎄"], ["италия", "🇮🇹"], ["красное сердце", "❤️"], ["путешествия", "🧳"], ["uber", "🚕"],
  ],
  es: [["pizza", "🍕"], ["perro", "🐶"], ["café", "☕"], ["cafe", "☕"], ["casa", "🏠"], ["viaje", "🧳"], ["italia", "🇮🇹"], ["farmacia", "💊"], ["corazones", "❤️"]],
  de: [["pizza", "🍕"], ["hund", "🐶"], ["hunde", "🐶"], ["kaffee", "☕"], ["haus", "🏠"], ["reise", "🧳"], ["italien", "🇮🇹"], ["apotheke", "💊"], ["blume", "🌸"]],
  fr: [["pizza", "🍕"], ["chien", "🐶"], ["chiens", "🐶"], ["café", "☕"], ["maison", "🏠"], ["voyage", "🧳"], ["italie", "🇮🇹"], ["pharmacie", "💊"], ["cadeaux", "🎁"], ["dés", "🎲"]],
};

/** A new category by its name, and the picture it gets. */
const NAMED: Readonly<Record<string, readonly [name: string, emoji: string | null][]>> = {
  ru: [["Кофейни", "☕"], ["Мои собаки", "🐶"], ["Рыбалки", "🎣"], ["Путешествия", "🧳"], ["Дети", "🧸"], ["Страховка", "🛡️"], ["Йцукен", null], ["Коф", null]],
  es: [["Cafés", "☕"], ["Viajes", "🧳"], ["Mis perros", "🐶"], ["Seguros", "🛡️"], ["Qwerty", null]],
  de: [["Kaffee", "☕"], ["Reisen", "🧳"], ["Unsere Hunde", "🐾"], ["Versicherungen", "🛡️"], ["Qwerty", null]],
  fr: [["Cafés", "☕"], ["Voyages", "🧳"], ["Nos chiens", "🐶"], ["Assurances", "🛡️"], ["Qwerty", null]],
};

beforeAll(() => { vi.stubGlobal("document", { documentElement: { lang: "" } }); });
afterAll(async () => {
  await setLanguage("en");
  vi.unstubAllGlobals();
});

describe.each(Object.keys(LANGUAGES).filter((code) => code !== "en"))("the words of money in %s", (code) => {
  let table: readonly Kind[] = [];
  beforeAll(async () => {
    expect(await setLanguage(code)).toBe(true);
    table = kinds;
  });

  it("are there, each once, and none is taken for another by how it begins", () => {
    expect(table.length).toBeGreaterThan(40);
    const words = table.flatMap(([line], at) => line.split(" ").map((word) => ({ word: plain(word), at })));
    expect(words.filter(({ word }) => !/^\p{L}+\*?$/u.test(word))).toEqual([]);
    expect(words.filter(({ word }, i) => words.findIndex((other) => other.word === word) !== i)).toEqual([]);
    const begun = words.filter(({ word }) => word.endsWith("*")).map(({ word, at }) => ({ beginning: word.slice(0, -1), at }));
    // Within a line it would be there for nothing; a word of another line is one that has to be written out, or that line has to stand first.
    const covered = words.flatMap(({ word, at }) => begun
      .filter(({ beginning, at: by }) => word.replace("*", "").startsWith(beginning) && word !== `${beginning}*` && by <= at)
      .map(({ beginning }) => `${beginning}* has ${word}`));
    expect(covered).toEqual([]);
  });

  it("name a picture there is, and a category there is or none", () => {
    const known = new Set(named(NAMES).map(({ emoji }) => bare(emoji)));
    expect(table.filter(([, emoji]) => !known.has(bare(emoji)))).toEqual([]);
    expect(table.filter(([, , category]) => category !== undefined && !categories.has(category))).toEqual([]);
    // All that everyone starts with, except for what is nothing in particular.
    const covered = new Set(table.map(([, , category]) => category));
    expect([...categories].filter((id) => id !== "general" && !covered.has(id))).toEqual([]);
  });

  it.each(CALLED[code] ?? [])("%s: %s", (title, category, emoji) => {
    const found = guess(title);
    expect(found?.category ?? null).toBe(category);
    if (emoji) expect(bare(found?.emoji ?? "")).toBe(bare(emoji));
  });

  it("have none that is passed over as one that says nothing", () => {
    const words = table.flatMap(([line]) => line.split(" ").map((word) => plain(word)));
    expect([...SMALL, ...BESIDE].filter((small) => words.some((word) => word === small || (word.endsWith("*") && small.startsWith(word.slice(0, -1)))))).toEqual([]);
  });

  it.each(AFTER[code] ?? [])("after %s: %s", (before, title, there) => {
    const pictures = new Map([...DEFAULT_CATEGORIES.map(({ id, emoji }) => [id, emoji] as const), ["mine", "🧩"]]);
    const kind = told(title, pastOf([{ title: before, category: "mine", date: 0 }], pictures));
    expect(kind?.category === "mine").toBe(there);
  });

  it("don't hide the English ones", () => {
    expect(guess("Pizza")?.category).toBe("food");
    expect(guess("Spotify")?.category).toBe("subscription");
  });

  it("are what pictures are looked up by, with what every emoji is called", async () => {
    const all = await emojiNames.load();
    expect(emojiNames.now()).toBe(all);
    expect(all.map(({ emoji }) => emoji)).toEqual(named(NAMES).map(({ emoji }) => emoji));
    expect(all.filter(({ name, words }) => plain(`${name} ${words.join(" ")}`) !== `${name} ${words.join(" ")}` || !name)).toEqual([]);
    expect(grouped(all)).toEqual(grouped(named(NAMES)));
    const missed = (LOOKED[code] ?? []).filter(([typed, emoji]) => !lookUp(all, typed, PICTURES).slice(0, 5).map(bare).includes(bare(emoji)));
    expect(missed.map(([typed, emoji]) => `${typed} is not ${emoji} but ${lookUp(all, typed, PICTURES).slice(0, 5).join(" ")}`)).toEqual([]);
    const pictures = (NAMED[code] ?? []).map(([name]) => [name, picturesFor(all, name, PICTURES)[0] ?? null] as const);
    expect(pictures.map(([name, emoji]) => `${name} ${emoji && bare(emoji)}`)).toEqual((NAMED[code] ?? []).map(([name, emoji]) => `${name} ${emoji && bare(emoji)}`));
  });
});

describe("the words of money when the language changes", () => {
  it("are those of the new one, and none of the old", async () => {
    await setLanguage("ru");
    expect(guess("Ужин")?.category).toBe("food");
    const russian = await emojiNames.load();
    await setLanguage("en");
    expect(guess("Ужин")).toBeNull();
    expect(guess("Dinner")?.category).toBe("food");
    expect(emojiNames.now()).toBeNull();
    const english = await emojiNames.load();
    expect(english).not.toBe(russian);
    expect(lookUp(english, "pizza", PICTURES)[0]).toBe("🍕");
    expect(lookUp(english, "пицца", PICTURES)).toEqual([]);
  });
});
