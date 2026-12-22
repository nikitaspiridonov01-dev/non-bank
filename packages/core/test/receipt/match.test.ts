import { describe, expect, it } from "vitest";
import { nameKey, prefixEditDistance, similarKeys } from "../../src/receipt/match.ts";

// Names from a real Serbian receipt of 15 lines that was read in three bands.
const same = (a: string, b: string) => similarKeys(nameKey(a), nameKey(b));

describe("the key of a name", () => {
  it("has no case, accents, spaces or punctuation", () => {
    expect(nameKey("Ćufte sa PIRE, 350 g")).toBe("cuftesapire350g");
    expect(nameKey("PREMIU M 45%")).toBe(nameKey("PREMIUM 45 %"));
  });

  it("has Latin letters for the Cyrillic ones that look like them", () => {
    // The last letter of the first name is Cyrillic, as a model wrote it.
    expect("GAUD\u0410").not.toBe("GAUDA");
    expect(nameKey("SIR GAUD\u0410")).toBe(nameKey("SIR GAUDA"));
    expect(nameKey("КОМ")).toBe("kom");
  });

  it("is the same in capitals, also where a capital is spelled differently", () => {
    expect(nameKey("Weißbrot")).toBe(nameKey("WEISSBROT"));
    expect(nameKey("Weißbrot")).toBe(nameKey("WEIẞBROT"));
    expect(nameKey("Ελιές")).toBe(nameKey("ΕΛΙΕΣ"));
    expect(nameKey("Йогурт с ёлкой")).toBe(nameKey("ЙОГУРТ С ЕЛКОЙ"));
  });

  it("keeps the marks of scripts where they are part of the word", () => {
    expect(nameKey("がぎ")).not.toBe(nameKey("かき"));
    expect(nameKey("น้ำ")).not.toBe(nameKey("นำ"));
  });
});

describe("the same line read twice", () => {
  it("is recognised across a seam", () => {
    expect(same("CIPS DORITOS SWEET CHILI 160GR M ARBO", "CIPS DORITOS SWEET CHILI 160GR ARBO")).toBe(true);
    expect(same("SIRU GAUDU MLEKOVITA SECENA 150GR", "SIRU GAUDAMLEKOVITA SECENA 150GR")).toBe(true);
    expect(same("SIR GAUDA MLEKOVITA SECENA 150GR", "SIR GAUD\u0410 MLEKOVITA SECENA 150GR")).toBe(true);
    // A misread letter in a name that was cut short as well.
    expect(same("SIR BISER SELEKIA TRAPIST PREMIUM M 45% MM 2", "SIR BISER SELEKTA TRAPIST PREMIUM 45% MM 200"))
      .toBe(true);
    expect(same("MUSLI PROTEIN 250", "MUSLI PROTEIN 250GR FUN & FIT")).toBe(true);
  });

  it("is not another product", () => {
    expect(same("JOGURT JAGODA 1L", "JOGURT BOROVNICA 1L")).toBe(false);
    expect(same("COCA COLA 0.5L", "COCA COLA 1.5L")).toBe(false);
    expect(same("SIR GAUDA 150GR", "SIR EDAMER 150GR")).toBe(false);
    expect(same("MLEKO ALPSKO 3,5%MM 1L", "MLEKO KRAV.3.5%MM 1L")).toBe(false);
    expect(same("ZVAKE ORBIT WHITE SPEARMINT PELLETS", "ZVAKE ORBIT WHITE PEPPERMINT PELLETS")).toBe(false);
    expect(same("", "MLEKO")).toBe(false);
  });

  it("needs a short name to be exact or cut short", () => {
    expect(same("VODA 0.5L", "VODA 1.5L")).toBe(false);
    expect(same("SOK 1L", "SOL 1L")).toBe(false);
    expect(same("VODA", "VODA 0.5L")).toBe(true);
  });
});

it("counts edits exactly up to the limit", () => {
  const edits = (a: string, b: string, limit: number) => prefixEditDistance([...a], [...b], limit);
  expect(edits("abc", "abc", 2)).toBe(0);
  expect(edits("abc", "abcdef", 2)).toBe(0); // the rest of the longer one is free
  expect(edits("abxc", "abcdef", 2)).toBe(1); // a letter too many
  expect(edits("axc", "abcdef", 2)).toBe(1); // a different letter
  expect(edits("xyz", "abcdef", 2)).toBeNull();
  expect(edits("", "abc", 1)).toBe(0);
});
