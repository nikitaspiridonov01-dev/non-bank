import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "@nonbank/core";
import { filedBefore } from "../src/lib/guess.ts";
import { namedBefore, namesFor } from "../src/lib/names.ts";

const pictures = new Map(DEFAULT_CATEGORIES.map(({ id, emoji }) => [id, emoji]));
const day = (n: number) => Date.UTC(2026, 11, n) / 1000;
const now = day(26);
const titles = (names: readonly { title: string }[]) => names.map((name) => name.title);

describe("the names the user gave their expenses before", () => {
  it("are one name however it was typed, written the way it was the last time", () => {
    const past = [
      { title: "LIDL", category: "groceries", date: day(3) },
      { title: "Lidl 12.12", category: "groceries", date: day(12) },
      { title: " lidl ", category: "groceries", date: day(20) },
    ];
    expect(namedBefore(past, pictures, now)).toEqual([{ title: "lidl", key: "lidl", emoji: pictures.get("groceries") }]);
  });

  it("come with the picture of what they were filed under the last time they were filed under anything", () => {
    const past = [
      { title: "Gatto", category: "food", date: day(2) },
      // Left under "general", which nobody chose: it says nothing of the name.
      { title: "Gatto", category: "general", date: day(20) },
      // A category that is no more says nothing either.
      { title: "Gatto", category: "gone", date: day(22) },
      // A split has a picture of its own.
      { title: "Ski pass", category: "entertainment", date: day(5), emoji: "⛷️" },
      { title: "Something", category: "general", date: day(6) },
    ];
    const named = Object.fromEntries(namedBefore(past, pictures, now).map((name) => [name.title, name.emoji]));
    expect(named).toEqual({ Gatto: pictures.get("food"), "Ski pass": "⛷️", Something: "" });
  });

  it("stand in the order of how often and how lately they were used", () => {
    const past = [
      // Every week.
      ...[5, 12, 19].map((n) => ({ title: "Lidl", category: "groceries", date: day(n) })),
      // Once, the other day.
      { title: "Taxi home", category: "transport", date: day(24) },
      // Twice, a year ago.
      { title: "Ski pass", category: "entertainment", date: day(1) - 365 * 86400 },
      { title: "Ski pass", category: "entertainment", date: day(2) - 365 * 86400 },
      // Once, long ago.
      { title: "Visa", category: "general", date: day(1) - 700 * 86400 },
    ];
    expect(titles(namedBefore(past, pictures, now))).toEqual(["Lidl", "Taxi home", "Ski pass", "Visa"]);
    expect(titles(namedBefore(past, pictures, now, 2))).toEqual(["Lidl", "Taxi home"]);
  });

  it("are not made of what has no letter in it, and a day ahead counts as today", () => {
    const past = [
      { title: "12.50", category: "food", date: day(3) },
      { title: "", category: "food", date: day(4) },
      { title: "Rent", category: "rent", date: day(28) },
      { title: "Gym", category: "healthcare", date: day(26) },
    ];
    // Both count for a whole use: the one that is later stands first.
    expect(titles(namedBefore(past, pictures, now))).toEqual(["Rent", "Gym"]);
  });

  it("are looked up among what went out or what came in, with what was shared among the former", () => {
    const expenses = [
      { title: "Lidl", category: "groceries", date: day(3), income: false },
      { title: "Salary", category: "salary", date: day(1), income: true },
    ];
    const splits = [
      { title: "Dinner at Gatto", category: "food", date: day(9), emoji: "🍝", kind: "expense" },
      // Money handed back is no expense.
      { title: "Paid back", category: "general", date: day(10), kind: "settlement" },
    ];
    expect(titles(namedBefore(filedBefore(expenses, splits), pictures, now))).toEqual(["Dinner at Gatto", "Lidl"]);
    expect(titles(namedBefore(filedBefore(expenses, splits, true), pictures, now))).toEqual(["Salary"]);
  });
});

describe("the names offered for what is typed so far", () => {
  const names = namedBefore([
    ...[5, 12, 19].map((n) => ({ title: "Lidl", category: "groceries", date: day(n) })),
    { title: "Lunch at Gatto", category: "food", date: day(24) },
    { title: "Dinner at Gatto", category: "food", date: day(23) },
    { title: "Café de Flore", category: "food", date: day(22) },
    { title: "Taxi home", category: "transport", date: day(21) },
  ], pictures, now);

  it("are all of them while nothing is typed, the first ones when there are many", () => {
    expect(titles(namesFor(names, ""))).toEqual(["Lidl", "Lunch at Gatto", "Dinner at Gatto", "Café de Flore", "Taxi home"]);
    expect(titles(namesFor(names, "  ", 2))).toEqual(["Lidl", "Lunch at Gatto"]);
  });

  it("are the ones a word of which begins the way the typed text does", () => {
    expect(titles(namesFor(names, "l"))).toEqual(["Lidl", "Lunch at Gatto"]);
    expect(titles(namesFor(names, "Ga"))).toEqual(["Lunch at Gatto", "Dinner at Gatto"]);
    expect(titles(namesFor(names, "at gat"))).toEqual(["Lunch at Gatto", "Dinner at Gatto"]);
    // Not from the middle of a word.
    expect(titles(namesFor(names, "inner"))).toEqual([]);
    expect(titles(namesFor(names, "idl"))).toEqual([]);
  });

  it("are found whatever the case, the accents and the signs", () => {
    expect(titles(namesFor(names, "CAFE"))).toEqual(["Café de Flore"]);
    expect(titles(namesFor(names, "café, de"))).toEqual(["Café de Flore"]);
    expect(titles(namesFor(names, "taxi 23:10"))).toEqual(["Taxi home"]);
  });

  it("are not the name that is typed in full already, and none for what has no letter", () => {
    expect(titles(namesFor(names, "Lidl"))).toEqual([]);
    expect(titles(namesFor(names, "lidl 26.12"))).toEqual([]);
    expect(titles(namesFor(names, "Taxi"))).toEqual(["Taxi home"]);
    expect(titles(namesFor(names, "12"))).toEqual([]);
  });
});
