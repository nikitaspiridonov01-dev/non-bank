import { type Category, DEFAULT_CATEGORIES, categoryHue, ownCategoryId } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { categoryTitle, nameTaken, namedCategory, unnamedTitle } from "../src/lib/categories.ts";

const all = [...DEFAULT_CATEGORIES];
const builtIn = (id: string) => all.find((category) => category.id === id)!;
const fishing: Category = { id: ownCategoryId("Fishing"), emoji: "🎣", title: "Fishing" };

describe("the name of a category", () => {
  it("is shown in the user's language while it is the built-in one", () => {
    // "entertainment" is "Fun" on the screen.
    expect(categoryTitle(builtIn("entertainment"))).toBe("Fun");
    expect(categoryTitle({ ...builtIn("entertainment"), title: "Going out" })).toBe("Going out");
    expect(categoryTitle(fishing)).toBe("Fishing");
  });

  it("can be used once, whatever the case, by the names on the screen", () => {
    expect(nameTaken(all, null, " fun ")).toBe(true);
    expect(nameTaken(all, null, "FOOD")).toBe(true);
    // What a built-in one is called inside is nobody's name on the screen.
    expect(nameTaken(all, null, "Entertainment")).toBe(false);
    expect(nameTaken(all, null, "")).toBe(false);
    expect(nameTaken([...all, fishing], null, "fishing")).toBe(true);
    // A category doesn't stand in its own way.
    expect(nameTaken([...all, fishing], fishing, "Fishing")).toBe(false);
    expect(nameTaken(all, builtIn("food"), "Food")).toBe(false);
  });
});

describe("an expense with no name of its own", () => {
  it("is called after what it is filed under", () => {
    expect(unnamedTitle(builtIn("food"), false)).toBe("My Food");
    // By the name on the screen, not the one inside.
    expect(unnamedTitle(builtIn("entertainment"), false)).toBe("My Fun");
    expect(unnamedTitle({ ...builtIn("entertainment"), title: "Going out" }, false)).toBe("My Going out");
    expect(unnamedTitle(fishing, false)).toBe("My Fishing");
    // What comes in is filed too: it is the kind that names it, not the direction.
    expect(unnamedTitle(builtIn("salary"), true)).toBe("My Salary");
  });

  it("is an expense or an income where it is filed under nothing in particular", () => {
    expect(unnamedTitle(builtIn("general"), false)).toBe("My expense");
    expect(unnamedTitle(builtIn("general"), true)).toBe("My income");
    // Renamed, that one is still the one for whatever fits nowhere else.
    expect(unnamedTitle({ ...builtIn("general"), title: "Misc" }, false)).toBe("My expense");
  });
});

describe("a category the user names", () => {
  it("gets its id from the name when it is new", () => {
    expect(namedCategory(all, null, "  Fishing ", "🎣")).toEqual(fishing);
    expect(namedCategory(all, null, "fishing", "🐟").id).toBe(fishing.id);
  });

  it("keeps its id when it is renamed", () => {
    expect(namedCategory([...all, fishing], fishing, "Angling", "🎣")).toEqual({ ...fishing, title: "Angling" });
    expect(namedCategory(all, builtIn("food"), "Eating out", "🍕")).toEqual({ id: "food", emoji: "🍕", title: "Eating out" });
  });

  it("stays a built-in one in every language while only its picture changes", () => {
    // The screen says "Fun"; what is kept is the name the translations know.
    expect(namedCategory(all, builtIn("entertainment"), "Fun", "🎬")).toEqual({ id: "entertainment", emoji: "🎬", title: "Entertainment" });
    // Renamed and then called by its first name again: built-in as before.
    const renamed = { ...builtIn("entertainment"), title: "Going out" };
    expect(namedCategory(all.map((c) => (c.id === renamed.id ? renamed : c)), renamed, "fun", "🍿").title).toBe("Entertainment");
  });

  it("comes back as itself when a removed built-in one is named again", () => {
    const withoutPets = all.filter(({ id }) => id !== "pet");
    expect(nameTaken(withoutPets, null, "Pets")).toBe(false);
    expect(namedCategory(withoutPets, null, "pets", "🐱")).toEqual({ id: "pet", emoji: "🐱", title: "Pet" });
    expect(namedCategory(withoutPets, null, "Pet", "🐶")).toEqual({ id: "pet", emoji: "🐶", title: "Pet" });
    // While it is there, the same word is somebody else's name, and anything else is a new category.
    expect(namedCategory(all, null, "Petrol", "⛽").id).toBe(ownCategoryId("petrol"));
  });
});

describe("the field of bubbles to pick a category from", () => {
  it("colors them from red at the first to violet at the last, whatever their number", () => {
    expect([categoryHue(0, 21), categoryHue(20, 21)]).toEqual([12, 330]);
    expect([categoryHue(0, 5), categoryHue(4, 5)]).toEqual([12, 330]);
    const hues = Array.from({ length: 21 }, (_, i) => categoryHue(i, 21));
    expect(hues.every((hue, i) => i === 0 || hue > hues[i - 1]!)).toBe(true);
    // One alone is still a color.
    expect(categoryHue(0, 1)).toBe(12);
  });
});
