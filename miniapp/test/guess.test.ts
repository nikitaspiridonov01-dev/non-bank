import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "@nonbank/core";
import { BESIDE, type Past, SMALL, WORDS, filedAs, guess, nearest, pastOf, told } from "../src/lib/guess.ts";
import { filedBefore, titleKey } from "../src/lib/names.ts";

const pictures = new Map(DEFAULT_CATEGORIES.map(({ id, emoji }) => [id, emoji]));
const day = (n: number) => Date.UTC(2026, 11, n) / 1000;
/** A past in short: "Lidl*3>groceries" is three of them, and each line is of a day after the one before. */
const filed = (...lines: string[]) => pastOf(lines.flatMap((line, i) => {
  const [, title = "", times = "1", category = ""] = /^(.*?)(?:\*(\d+))?>(.+)$/.exec(line) ?? [];
  return Array.from({ length: Number(times) }, () => ({ title, category, date: day(1 + i) }));
}), pictures);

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

  it("takes what is named before what goes with it, whatever line that is in", () => {
    expect(guess("Taxi from the bar")?.emoji).toBe("🚕");
    expect(guess("Parking at the restaurant")?.emoji).toBe("🚗");
    // Something nobody knows is told by what goes with it.
    expect(guess("An evening with pizza")?.emoji).toBe("🍕");
    expect(guess("For the cat")?.category).toBe("pet");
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
    // Nor is one of them passed over as a word that says nothing.
    expect(words.filter((word) => SMALL.has(word) || BESIDE.has(word))).toEqual([]);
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
  const past = pastOf([
    { title: "Maxi", category: "groceries", date: day(1) },
    { title: "maxi 14.12", category: "food", date: day(14) },
    { title: "Maxi!", category: "general", date: day(20) },
    { title: "Maxi market", category: "pet", date: day(21) },
    { title: "Квартира", category: "rent", date: day(3) },
    { title: "Pivo", category: "food", date: day(5), emoji: "🍺" },
    { title: "Old thing", category: "x-gone", date: day(22) },
  ], pictures);

  it("is where they filed the same name the last time, numbers and capitals aside", () => {
    expect(filedAs("Maxi", past)).toEqual({ category: "food", emoji: "🍽️" });
    expect(filedAs("MAXI 21/12", past)).toEqual({ category: "food", emoji: "🍽️" });
    expect(filedAs("квартира", past)).toEqual({ category: "rent", emoji: "🏠" });
  });

  it("comes with the picture a split had, which is its own, or else with the one the words have for it", () => {
    expect(filedAs("pivo", past)).toEqual({ category: "food", emoji: "🍺" });
    expect(filedAs("Pizza", filed("Pizza>food"))).toEqual({ category: "food", emoji: "🍕" });
    expect(filedAs("Pizza", filed("Pizza>gift"))).toEqual({ category: "gift", emoji: "🎁" });
  });

  it("is not what was left under nothing in particular, or under a kind that is gone", () => {
    expect(filedAs("Maxi market", past)).toEqual({ category: "pet", emoji: "🐶" });
    expect(filedAs("Old thing", past)).toBeNull();
    expect(filedAs("", past)).toBeNull();
    expect(filedAs("2026", past)).toBeNull();
    // Only "general" was ever chosen for it: that says nothing.
    expect(filedAs("Thing", filed("Thing>general"))).toBeNull();
  });

  it("is asked before the words, and the words only know a kind there is", () => {
    expect(told("Pizza", filed("pizza>gift"))).toEqual({ category: "gift", emoji: "🎁" });
    expect(told("Pizza", filed())).toEqual({ category: "food", emoji: "🍕" });
    expect(told("Pizza", pastOf([], new Map([["groceries", "🛒"]])))).toBeNull();
    expect(told("Qwerty", past)).toBeNull();
  });
});

describe("the kind of an expense by what the user called nearly so before", () => {
  /** What is made of each of these names after such a past. */
  const kinds = (past: Past, ...titles: string[]) => titles.map((title) => told(title, past)?.category ?? null);

  it("is that of a name it has in it, however that is printed, bent or mistyped", () => {
    expect(kinds(filed("Maxi>gift"), "Maxi Beograd", "МАКСИ", "At Maxi", "Shop Maxi 12")).toEqual(["gift", "gift", "gift", "gift"]);
    expect(kinds(filed("Scarf>fashion"), "Scarf for Vera", "Scarfs", "New scarf", "Skarf")).toEqual(["fashion", "fashion", "fashion", "fashion"]);
    expect(kinds(filed("Barbershop>gift"), "Barbershpo", "Barberhop", "Barbarshop", "Barber", "Bar shop")).toEqual(["gift", "gift", "gift", null, "food"]);
    expect(kinds(filed("H&M>fashion"), "H&M socks", "HM", "H and M")).toEqual(["fashion", "fashion", "fashion"]);
    // A name that only begins the same, or is only a little like it, is another one.
    expect(kinds(filed("Maxi>gift"), "Maximilian", "Mari", "Moxi")).toEqual([null, null, null]);
    expect(kinds(filed("Scarf>fashion"), "Scary", "Scar tissue")).toEqual([null, null]);
  });

  it("is that of the same thing with somebody else, at another time or somewhere else", () => {
    const sauna = filed("Sauna with Mila, January>gift");
    expect(kinds(sauna, "Sauna", "Sauna with Dan", "Sauna in February", "Sauna at the lake", "Payment for the sauna")).toEqual(["gift", "gift", "gift", "gift", "gift"]);
    // Who came along says nothing of what else was done with them, and neither does the month.
    expect(kinds(sauna, "Tasting with Mila", "Mila", "January")).toEqual([null, null, null]);
    // Tickets are to something: that is what it is.
    expect(kinds(filed("Tickets to Berlin>transport"), "Tickets to Muse", "Berlin")).toEqual([null, "transport"]);
  });

  it("is said by the word that was the reason, and not by the others next to it", () => {
    // The bill is why, and everyone knows it: that says nothing of a phone.
    expect(kinds(filed("Phone bill>utilities"), "Phone case", "Bill for November")).toEqual(["electronics", "utilities"]);
    // Everyone knows a car, and it isn't under the cars: the other word is why.
    expect(kinds(filed("Car insurance>gift"), "Car wash", "Insurance", "Health insurance")).toEqual(["transport", "gift", "gift"]);
    // No other word: this one is, and the user has it somewhere of their own.
    expect(kinds(filed("Coffee with Dan>gift"), "Coffee", "Coffee to go", "Two coffees")).toEqual(["gift", "gift", "gift"]);
  });

  it("goes by the thing before what goes with it, and by what everyone knows before a word next to it", () => {
    expect(kinds(filed("Sauna>healthcare"), "Sauna at the hotel", "Dinner after the sauna")).toEqual(["healthcare", "food"]);
    // Everyone knows both words, and what they make.
    expect(kinds(filed("Hotel*5>hotel"), "Hotel breakfast", "Breakfast at the hotel", "Hotel in Rome")).toEqual(["food", "food", "hotel"]);
  });

  it("is left open where the user's own word and one that everyone knows are at odds, until it is what they always do", () => {
    const once = filed("Yandex>transport");
    expect(told("Yandex food", once)).toBeNull();
    expect(nearest("Yandex food", once)?.category).toBe("food");
    // No odds: both say the same.
    expect(told("Yandex taxi", once)).toEqual({ category: "transport", emoji: "🚕" });
    expect(kinds(filed("Insurance*3>gift"), "Car insurance", "Insurance for the flat")).toEqual(["gift", "gift"]);
  });

  it("is not said by a word that is in different places, unless nearly all of it is in one", () => {
    expect(kinds(filed("Sauna Luna>gift", "Sauna Sol>healthcare"), "Sauna Mare")).toEqual([null]);
    expect(kinds(filed("Sauna Luna>gift", "Sauna Sol>gift"), "Sauna Mare")).toEqual(["gift"]);
    expect(kinds(filed("Sauna*9>gift", "Sauna Sol>healthcare"), "Sauna Mare", "Sauna Sol")).toEqual(["gift", "healthcare"]);
    // What it was years ago counts for little.
    const ago = (years: number) => ({ title: "Sauna Luna", category: "gift", date: day(1) - years * 365 * 86400 });
    const now = { title: "Sauna", category: "healthcare", date: day(1) };
    expect([0, 3].map((years) => told("Sauna Mare", pastOf([ago(years), now], pictures))?.category ?? null)).toEqual([null, "healthcare"]);
  });

  it("is that of a trip once different things went there for it, and not after one of them", () => {
    expect(kinds(filed("Taxi in Rome>hotel"), "Dinner in Rome", "Taxi home", "Taxi")).toEqual(["food", "transport", "transport"]);
    expect(kinds(filed("Taxi in Rome>hotel", "Dinner in Rome>hotel", "Museum in Rome>hotel"), "Coffee in Rome", "Coffee in Berlin", "Rome")).toEqual(["hotel", "food", "hotel"]);
    // A shop is a name by itself, and what was brought from there is told by it when nothing else tells.
    expect(kinds(filed("Maxi>gift"), "Snacks from Maxi")).toEqual([null]);
    expect(kinds(filed("Maxi*4>gift"), "Snacks from Maxi", "Dinner from Maxi")).toEqual(["gift", "food"]);
  });

  it("comes nearest, when nobody can tell, and is nothing when nothing is near", () => {
    const past = filed("Wolt pizza>food", "Museum of Tea>gift");
    expect([told("Wolt", past), nearest("Wolt", past)?.category]).toEqual([null, "food"]);
    // The pizza was the reason, not where it came from. So when things from there went elsewhere too, or were left where nobody files anything, it says nothing.
    expect(nearest("Wolt", filed("Wolt pizza>food", "Wolt flowers>gift"))).toBeNull();
    expect(nearest("Wolt", filed("Wolt pizza>food", "Wolt order>general"))).toBeNull();
    // What the user did file is what counts, however often it was left before.
    expect(told("Sauna with Ann", filed("Sauna with Mila*5>general", "Sauna with Dan>healthcare"))?.category).toBe("healthcare");
    expect(nearest("Qwerty", past)).toBeNull();
    expect(nearest("Tickets with Mila", past)).toBeNull();
  });

  it("has the picture that says more where the words say the same, and else the one it had", () => {
    const past = pastOf([{ title: "Dinner with Mila", category: "food", date: day(1), emoji: "🥂" }, { title: "Sauna", category: "gift", date: day(2), emoji: "🧖" }], pictures);
    expect(told("Dinner with Dan", past)).toEqual({ category: "food", emoji: "🍽️" });
    expect(told("Sauna with Dan", past)).toEqual({ category: "gift", emoji: "🧖" });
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
