import { DEFAULT_CATEGORIES } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { PICTURES, freePicture } from "../src/lib/pictures.ts";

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
