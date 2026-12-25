import { describe, expect, it } from "vitest";
import { lookUp, named } from "../src/lib/emoji.ts";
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
