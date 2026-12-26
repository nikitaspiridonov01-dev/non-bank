import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "@nonbank/core";
import { WORDS, filedBefore, guess, remembered, titleKey, told } from "../src/lib/guess.ts";

const pictures = new Map(DEFAULT_CATEGORIES.map(({ id, emoji }) => [id, emoji]));
const day = (n: number) => Date.UTC(2026, 11, n) / 1000;

describe("the kind of an expense by the words it is called with", () => {
  it("is known by a whole word, whatever its case and the signs around it", () => {
    expect(guess("Pizza with Mila")).toEqual({ emoji: "🍕", category: "food" });
    expect(guess("PIZZA!!")).toEqual({ emoji: "🍕", category: "food" });
    expect(guess("uber, 23:10")).toEqual({ emoji: "🚕", category: "transport" });
    expect(guess("Bar Luce")?.emoji).toBe("🍸");
    expect(guess("")).toBeNull();
    expect(guess("12.50")).toBeNull();
  });

  it("is not known by a word that only begins like one of them, or has one inside", () => {
    expect(guess("Trip to Zanzibar")).toBeNull();
    expect(guess("Barber")).toBeNull();
    expect(guess("Carpet")).toBeNull();
    expect(guess("Catering")).toBeNull();
    expect(guess("Training")).toBeNull();
    expect(guess("Billiards")).toBeNull();
  });

  it("knows more than one of a thing, and whose it is", () => {
    expect(guess("Two beers")?.emoji).toBe("🍺");
    expect(guess("Buses in Rome")?.emoji).toBe("🚌");
    expect(guess("McDonald's")?.emoji).toBe("🍔");
    expect(guess("Dresses")?.category).toBe("fashion");
    // A word that ends the same way and is no plural of anything here.
    expect(guess("Taxes")).toBeNull();
  });

  it("reads a letter with an accent as the plain one", () => {
    expect(guess("Café de Flore")).toEqual({ emoji: "☕️", category: "food" });
    expect(guess("CAFÉ")).toEqual(guess("cafe"));
  });

  it("takes the line that stands first when two fit: a dinner on the train is a dinner", () => {
    expect(guess("Dinner on the train")?.emoji).toBe("🍽️");
    expect(guess("Train, then dinner")?.emoji).toBe("🍽️");
    expect(guess("Taxi to the airport")?.emoji).toBe("🚕");
  });

  it("has words for the kinds everyone starts with, and for no kind that isn't there", () => {
    const kinds = new Set(WORDS.map(([, , category]) => category));
    expect([...kinds].filter((kind) => !pictures.has(kind))).toEqual([]);
    for (const kind of ["food", "groceries", "transport", "rent", "utilities", "subscription", "entertainment", "hotel", "fashion", "healthcare", "electronics", "maintenance", "education", "pet", "gift", "salary", "investments"]) {
      expect(kinds.has(kind), kind).toBe(true);
    }
  });

  it("has every word once, in small letters, without accents", () => {
    const words = WORDS.flatMap(([line]) => line.split(" "));
    expect(words.filter((word) => !/^[a-z]+$/.test(word))).toEqual([]);
    expect(words.filter((word, at) => words.indexOf(word) !== at)).toEqual([]);
  });
});

describe("what a title is called by", () => {
  it("is its words, without the numbers and the signs", () => {
    expect(titleKey("Lidl 12.05")).toBe("lidl");
    expect(titleKey("  LIDL — #4711 ")).toBe("lidl");
    expect(titleKey("Ужин с Милой, 2")).toBe(titleKey("ужин с милой"));
    expect(titleKey("Café Zürich")).toBe("cafe zurich");
    expect(titleKey("12.50")).toBe("");
  });
});

describe("the kind of an expense by what the user called so before", () => {
  const past = [
    { title: "Maxi", category: "groceries", date: day(1) },
    { title: "maxi 14.12", category: "food", date: day(14) },
    { title: "Maxi!", category: "general", date: day(20) },
    { title: "Maxi market", category: "pet", date: day(21) },
    { title: "Квартира", category: "rent", date: day(3) },
    { title: "Pivo", category: "food", date: day(5), emoji: "🍺" },
    { title: "Old thing", category: "x-gone", date: day(22) },
  ];

  it("is where they filed the same name the last time, numbers and capitals aside", () => {
    expect(remembered("Maxi", past, pictures)).toEqual({ category: "food", emoji: "🍽️" });
    expect(remembered("MAXI 21/12", past, pictures)).toEqual({ category: "food", emoji: "🍽️" });
    expect(remembered("квартира", past, pictures)).toEqual({ category: "rent", emoji: "🏠" });
  });

  it("comes with the picture a split had, which is its own", () => {
    expect(remembered("pivo", past, pictures)).toEqual({ category: "food", emoji: "🍺" });
  });

  it("is not taken from another name, from what was left under nothing in particular, or from a kind that is gone", () => {
    expect(remembered("Maxi market", past, pictures)).toEqual({ category: "pet", emoji: "🐶" });
    expect(remembered("Market", past, pictures)).toBeNull();
    expect(remembered("Old thing", past, pictures)).toBeNull();
    expect(remembered("", past, pictures)).toBeNull();
    expect(remembered("2026", past, pictures)).toBeNull();
    // Only "general" was ever chosen for it: that says nothing.
    expect(remembered("Thing", [{ title: "Thing", category: "general", date: day(2) }], pictures)).toBeNull();
  });

  it("is asked before the words, and the words only know a kind there is", () => {
    expect(told("Pizza", [{ title: "pizza", category: "gift", date: day(2) }], pictures)).toEqual({ category: "gift", emoji: "🎁" });
    expect(told("Pizza", [], pictures)).toEqual({ category: "food", emoji: "🍕" });
    expect(told("Pizza", [], new Map([["groceries", "🛒"]]))).toBeNull();
    expect(told("Qwerty", past, pictures)).toBeNull();
  });
});

describe("what a name is looked up in", () => {
  const expenses = [
    { title: "Rent", category: "rent", date: day(1), income: false },
    { title: "Bonus", category: "salary", date: day(2), income: true },
  ];
  const splits = [
    { title: "Dinner", category: "food", date: day(3), emoji: "🍕", kind: "expense" },
    { title: "Paid back", category: "general", date: day(4), emoji: "💸", kind: "payback" },
  ];
  it("is what was spent, alone and with others, for an expense", () => {
    expect([...filedBefore(expenses, splits)].map(({ title }) => title)).toEqual(["Rent", "Dinner"]);
  });
  it("is what came in, for money that comes in", () => {
    expect([...filedBefore(expenses, splits, true)].map(({ title }) => title)).toEqual(["Bonus"]);
  });
});
