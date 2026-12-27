import { describe, expect, it } from "vitest";
import { grouped, lookUp, named, picturesFor } from "../src/lib/emoji.ts";
import { NAMES } from "../src/lib/emoji-names.en.ts";
import { PICTURES } from "../src/lib/pictures.ts";

const all = named(NAMES);
const find = (typed: string, most = 5) => lookUp(all, typed, PICTURES).slice(0, most);

describe("the list of what emoji are called", () => {
  it("has a name for every emoji, and no emoji twice", () => {
    expect(all.length).toBeGreaterThan(1500);
    expect(all.every(({ emoji, name }) => emoji !== "" && /^[a-z0-9 ]+$/.test(name))).toBe(true);
    expect(new Set(all.map(({ emoji }) => emoji)).size).toBe(all.length);
  });

  it("holds nothing longer than the picture of a category may be", () => {
    expect(all.filter(({ emoji }) => emoji.length > 16)).toEqual([]);
  });

  it("knows every picture the app offers by itself", () => {
    const known = new Set(all.map(({ emoji }) => emoji.replaceAll("\uFE0F", "")));
    expect(PICTURES.filter((picture) => !known.has(picture.replaceAll("\uFE0F", "")))).toEqual([]);
  });

  it("has every picture that our own words of money mean", () => {
    // A word of ours for a picture the list doesn't have would find nothing, and nobody would notice.
    for (const word of ["rent", "uber", "insurance", "crypto", "salary", "charity", "taxes", "kids", "loan", "savings", "laundry", "haircut", "cosmetics", "shoes", "furniture", "mobile", "education", "karaoke", "bowling", "bbq", "cocktail"]) {
      expect(lookUp(all, word), word).not.toEqual([]);
    }
  });
});

describe("an emoji looked up by a word", () => {
  it("is the one called that, first", () => {
    expect(find("pizza")[0]).toBe("🍕");
    expect(find("taxi")[0]).toBe("🚕");
    expect(find("Pizza ")[0]).toBe("🍕");
  });

  it("is found by another word it is known by, and the offered pictures come before the rest", () => {
    expect(find("car")[0]).toBe("🚗");
    expect(find("coffee")[0]).toBe("☕");
    expect(find("dog")).toContain("🐶");
    expect(find("dog")).toContain("🐕");
  });

  it("is found by the beginning of a word, as it is typed", () => {
    expect(find("piz")[0]).toBe("🍕");
    expect(find("airpl")).toContain("✈️");
  });

  it("has to fit every typed word", () => {
    expect(find("shopping cart")).toEqual(["🛒"]);
    expect(find("red heart")[0]).toBe("❤️");
    expect(find("pizza taxi")).toEqual([]);
  });

  it("is found by a plural the list doesn't have", () => {
    expect(find("giraffes")).toEqual(find("giraffe"));
    expect(find("puppies")).toEqual(find("puppy"));
    expect(find("puppy")).toContain("🐶");
    expect(find("giraffe")).not.toEqual([]);
  });

  it("is found by the words money has: what an expense called that would get", () => {
    expect(find("rent")[0]).toBe("🏠");
    expect(find("groceries")[0]).toBe("🛒");
    expect(find("uber")[0]).toBe("🚕");
    expect(find("groc")[0]).toBe("🛒");
    expect(find("insurance")[0]).toBe("🛡️");
    expect(find("trip")).toContain("🧳");
    expect(find("clothes")[0]).toBe("👕");
    // They come after what is called so itself: a cat is a cat before it is the paws of a pet.
    expect(find("cat").indexOf("🐱")).toBeLessThan(find("cat", 99).indexOf("🐾"));
    expect(find("cat", 99)).toContain("🐾");
  });

  it("is a flag by the name of its country", () => {
    expect(find("italy")).toContain("🇮🇹");
    expect(find("france")[0]).toBe("🇫🇷");
  });

  it("is nothing for nothing typed, and for what no emoji is called", () => {
    expect(find("")).toEqual([]);
    expect(find("  ")).toEqual([]);
    expect(find("qwertyuiop")).toEqual([]);
  });
});

describe("the picture a name asks for", () => {
  const first = (name: string) => picturesFor(all, name, PICTURES)[0];

  it("is the one the name says, whatever else is in it", () => {
    expect(first("Coffee")).toBe("☕");
    expect(first("Fishing trips")).toBe("🎣");
    expect(first("My dog")).toBe("🐶");
    expect(first("Pizza")).toBe("🍕");
  });

  it("is that of the one thing where the name has several", () => {
    // The list has hardly any plurals: "Books" are a book.
    expect(["Books", "Planes", "Horses", "Trees", "Cakes", "Movies", "Cookies", "Pies", "Peaches", "Potatoes", "Wolves", "Leaves", "Cherries"]
      .map((name) => first(name))).toEqual(["📚", "✈️", "🐎", "🌳", "🎂", "🍿", "🍪", "🥧", "🍑", "🥔", "🐺", "🍂", "🍒"]);
    expect(picturesFor(all, "Knives", PICTURES)).toContain("🔪");
    // Not every word with an "s" is a plural of what begins the same: "Rates" are no rat, a "Bus" is no "bu".
    expect(picturesFor(all, "Rates", PICTURES)).toEqual([]);
    expect(first("Bus")).toBe("🚌");
  });

  it("is told by our own words of money as well", () => {
    expect(first("Rent")).toBe("🏠");
    expect(first("Kids")).toBe("🧸");
  });

  it("takes whole words only: a name being typed doesn't flicker through pictures on its way", () => {
    // "car" finds a car, and "carpet" has none in it.
    expect(first("Car")).toBe("🚗");
    expect(picturesFor(all, "Carp", PICTURES).includes("🚗")).toBe(false);
    expect(picturesFor(all, "Carpet", PICTURES).includes("🚗")).toBe(false);
    expect(picturesFor(all, "Cof", PICTURES)).toEqual([]);
  });

  it("says nothing of a name that says nothing", () => {
    expect(picturesFor(all, "", PICTURES)).toEqual([]);
    expect(picturesFor(all, "Qwertyuiop", PICTURES)).toEqual([]);
    // Two letters are no word to go by.
    expect(picturesFor(all, "TV", PICTURES)).toEqual([]);
  });
});

describe("every emoji by its group", () => {
  const groups = grouped(all);

  it("has them all, each once, things before faces and flags last", () => {
    expect(groups.map(({ group }) => group)).toEqual(["food", "travel", "activities", "objects", "nature", "smileys", "people", "symbols", "flags"]);
    expect(groups.flatMap(({ emojis }) => emojis).length).toBe(all.length);
    expect(new Set(groups.flatMap(({ emojis }) => emojis)).size).toBe(all.length);
  });

  it("puts each where the emoji chart has it", () => {
    const of = (emoji: string) => groups.find(({ emojis }) => emojis.includes(emoji))?.group;
    expect([of("🍕"), of("✈️"), of("⚽"), of("💡"), of("🐶"), of("😀"), of("👶"), of("❤️"), of("🏁")])
      .toEqual(["food", "travel", "activities", "objects", "nature", "smileys", "people", "smileys", "flags"]);
    expect(groups.every(({ emojis }) => emojis.length > 50)).toBe(true);
  });
});
