import { afterAll, describe, expect, it, vi } from "vitest";
import { type Category, DEFAULT_CATEGORIES } from "@nonbank/core";
import { setLanguage } from "../src/i18n/index.ts";
import { categoryTitle } from "../src/lib/categories.ts";
import { type Past, pastOf } from "../src/lib/guess.ts";
import { kindsFor } from "../src/lib/lookup.ts";

vi.stubGlobal("document", { documentElement: {} });
afterAll(async () => { await setLanguage("en"); });

const own = (title: string, emoji = "🎸"): Category => ({ id: `x${title}`, emoji, title });
const NOTHING: Past = pastOf([], new Map());
/** What is found for what was typed, by its names. */
const found = (typed: string, kinds: readonly Category[] = DEFAULT_CATEGORIES, past = NOTHING) => kindsFor(typed, kinds, past).map((i) => categoryTitle(kinds[i]!));

describe("a category that is looked up", () => {
  it("is every one of them while nothing is typed, in the order they came in", () => {
    expect(kindsFor("", DEFAULT_CATEGORIES, NOTHING)).toEqual(DEFAULT_CATEGORIES.map((_, i) => i));
    expect(kindsFor("  ", DEFAULT_CATEGORIES, NOTHING)).toHaveLength(DEFAULT_CATEGORIES.length);
  });

  it("is found by how its name begins, from the first letter on, whatever its case", () => {
    expect(found("g")).toEqual(["Groceries", "Gifts"]);
    expect(found("GR")).toEqual(["Groceries"]);
    expect(found("re")).toEqual(["Rent", "Repairs"]);
    expect(found("rent")).toEqual(["Rent"]);
  });

  it("is found by any word of its name, and by a part of one once three letters say what it is", () => {
    const kinds = [own("Bike and scooter"), own("Books"), own("Music lessons"), own("Motorbikes")];
    expect(found("sc", kinds)).toEqual(["Bike and scooter"]);
    expect(found("les", kinds)).toEqual(["Music lessons"]);
    // What begins so goes before what only has it inside.
    expect(found("bik", kinds)).toEqual(["Bike and scooter", "Motorbikes"]);
    expect(found("ke", kinds)).toEqual([]);
  });

  it("is found by what the word is for, also before it is typed to its end", () => {
    expect(found("taxi")).toEqual(["Transport"]);
    expect(found("tax")).toContain("Transport");
    expect(found("pizza")).toEqual(["Food"]);
    expect(found("netfl")).toEqual(["Subscriptions"]);
    // Two letters are no word yet.
    expect(found("ta")).toEqual([]);
    expect(found("qwerty")).toEqual([]);
  });

  it("is found by what the user files such a thing under, before what everyone would say", () => {
    const pictures = new Map(DEFAULT_CATEGORIES.map(({ id, emoji }) => [id, emoji]));
    const date = Date.UTC(2026, 11, 1) / 1000;
    expect(found("zaffran")).toEqual([]);
    expect(found("zaffran", DEFAULT_CATEGORIES, pastOf([{ title: "Zaffran", category: "food", date }], pictures))).toEqual(["Food"]);
    const gifts = pastOf([1, 2, 3].map((day) => ({ title: "Pizza", category: "gift", date: date + day * 86_400 })), pictures);
    expect(found("pizza", DEFAULT_CATEGORIES, gifts)).toEqual(["Gifts", "Food"]);
  });

  it("gives the one that is called so before the one that is meant", () => {
    const kinds = [...DEFAULT_CATEGORIES, own("Taxi to work")];
    expect(found("taxi", kinds)).toEqual(["Taxi to work", "Transport"]);
  });

  it("doesn't offer one the user has removed", () => {
    expect(found("taxi", DEFAULT_CATEGORIES.filter(({ id }) => id !== "transport"))).toEqual([]);
  });

  it("knows the names and the words of the language in use, with or without their accents", async () => {
    await setLanguage("ru");
    expect(found("п")[0]).toBe("Продукты");
    expect(found("такси")).toEqual(["Транспорт"]);
    expect(found("так")).toContain("Транспорт");
    expect(found("taxi")).toEqual(["Транспорт"]);
    await setLanguage("es");
    const kinds = [own("Educación física"), own("Café")];
    expect([found("fisica", kinds), found("CAFE", kinds), found("café", kinds)]).toEqual([["Educación física"], ["Café"], ["Café"]]);
    await setLanguage("en");
  });
});
