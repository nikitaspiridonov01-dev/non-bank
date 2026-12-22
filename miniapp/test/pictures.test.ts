import { DEFAULT_CATEGORIES } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { PICTURES, freePicture, lastEmoji } from "../src/lib/pictures.ts";

describe("pictures for categories", () => {
  it("are each there once, and each one picture and not two", () => {
    expect(new Set(PICTURES).size).toBe(PICTURES.length);
    const one = new Intl.Segmenter("en", { granularity: "grapheme" });
    expect(PICTURES.filter((picture) => [...one.segment(picture)].length !== 1)).toEqual([]);
  });

  it("include those of the built-in categories exactly, so that they show as taken", () => {
    expect(DEFAULT_CATEGORIES.map(({ emoji }) => emoji).filter((emoji) => !(PICTURES as readonly string[]).includes(emoji))).toEqual([]);
  });

  it("start a new category with a plain one that nobody has", () => {
    const builtIn = new Set(DEFAULT_CATEGORIES.map(({ emoji }) => emoji));
    expect(freePicture(builtIn, () => 0)).toBe("⭐");
    expect(freePicture(new Set([...builtIn, "⭐"]), () => 0)).toBe("🎉");
    expect(freePicture(builtIn, () => 0.999)).toBe("✨");
    // With the plain ones gone, any other; with all gone, still something.
    const plain = new Set([...builtIn, "⭐", "🎉", "🌳", "🧩", "📦", "🎨", "🌙", "✨"]);
    expect(builtIn.has(freePicture(plain, () => 0))).toBe(false);
    expect(plain.has(freePicture(plain, () => 0))).toBe(false);
    expect(freePicture(new Set(PICTURES), () => 0)).toBe("✨");
  });
});

describe("an emoji typed by hand", () => {
  it("is taken whole, with what belongs to it", () => {
    expect(lastEmoji("🦄")).toBe("🦄");
    // A sign that is an emoji only with its mark, a skin tone, a family, a flag, a key.
    for (const one of ["☕️", "❤️", "👍🏽", "🧑‍🍳", "👨‍👩‍👧‍👦", "🏳️‍🌈", "🇷🇸", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", "5️⃣", "#️⃣"]) {
      expect(lastEmoji(one)).toBe(one);
    }
    // Every picture of the set is one emoji to it as well.
    expect(PICTURES.filter((picture) => lastEmoji(picture) !== picture)).toEqual([]);
  });

  it("is the last one when several were typed, and whatever else is around it is left out", () => {
    expect(lastEmoji("🦄🐙")).toBe("🐙");
    expect(lastEmoji("my 🎣 trips")).toBe("🎣");
    expect(lastEmoji("🇷🇸🇩🇪")).toBe("🇩🇪");
    expect(lastEmoji("👨‍👩‍👧 and 👍🏽")).toBe("👍🏽");
  });

  it("is nothing when no emoji was typed", () => {
    for (const text of ["", " ", "abc", "Кофе", "42", "5", "#", ":)", "\u200D", "🇷"]) expect(lastEmoji(text)).toBeNull();
  });

  it("fits where pictures are kept", () => {
    // Longer than a split or a copy can hold: not a picture for a category.
    const crowd = `👨${"‍👩".repeat(6)}`;
    expect(crowd.length).toBeGreaterThan(16);
    expect(lastEmoji(crowd)).toBeNull();
    expect(Math.max(...["👨‍👩‍👧‍👦", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", "🏳️‍🌈"].map((one) => one.length))).toBeLessThanOrEqual(16);
  });
});

