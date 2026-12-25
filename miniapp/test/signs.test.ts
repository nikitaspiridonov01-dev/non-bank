import { CURRENCIES } from "@nonbank/core";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { money, moneyPieces } from "../src/lib/format.ts";
import { drawn } from "../src/lib/signs.ts";

// What the app's typeface can draw is read off the very files the page loads, each within the range of letters the page gives
// it (styles/base.css). The rule in lib/signs.ts is held against that: no amount of the app has a letter the typeface lacks.

/** The tables a WOFF2 file may name by number instead of by tag: only the first, "cmap", matters here. */
const CMAP = 0;

/** The letters a WOFF2 file has a shape for: its "cmap" table, read out of the one compressed stream its tables are packed in. */
function lettersOf(file: Buffer): Set<number> {
  expect(file.toString("latin1", 0, 4)).toBe("wOF2");
  const tables = file.readUInt16BE(12);
  const packed = file.readUInt32BE(20);
  let at = 48;
  /** A length, seven bits to a byte. */
  const length = () => {
    let value = 0;
    for (;;) {
      const byte = file[at++]!;
      value = value * 128 + (byte & 0x7f);
      if (byte < 0x80) return value;
    }
  };
  let offset = 0;
  let cmap: { from: number; size: number } | null = null;
  for (let i = 0; i < tables; i += 1) {
    const flags = file[at++]!;
    const tag = flags & 0x3f;
    if (tag === 63) at += 4;
    const whole = length();
    // "glyf" (10) and "loca" (11) are stored transformed unless marked 3; any other table is unless marked 0.
    const transformed = tag === 10 || tag === 11 ? flags >> 6 !== 3 : flags >> 6 !== 0;
    const size = transformed ? length() : whole;
    if (tag === CMAP) cmap = { from: offset, size };
    offset += size;
  }
  const data = brotliDecompressSync(file.subarray(at, at + packed));
  const table = data.subarray(cmap!.from, cmap!.from + cmap!.size);
  const found = new Set<number>();
  for (let i = 0; i < table.readUInt16BE(2); i += 1) {
    const sub = table.subarray(table.readUInt32BE(4 + i * 8 + 4));
    const format = sub.readUInt16BE(0);
    if (format === 12) {
      for (let group = 0; group < sub.readUInt32BE(12); group += 1) {
        const first = sub.readUInt32BE(16 + group * 12);
        const last = sub.readUInt32BE(20 + group * 12);
        for (let code = first; code <= last; code += 1) found.add(code);
      }
    } else if (format === 4) {
      const segments = sub.readUInt16BE(6) / 2;
      const ends = 14;
      const starts = ends + segments * 2 + 2;
      const deltas = starts + segments * 2;
      const ranges = deltas + segments * 2;
      for (let segment = 0; segment < segments; segment += 1) {
        const first = sub.readUInt16BE(starts + segment * 2);
        const last = sub.readUInt16BE(ends + segment * 2);
        const delta = sub.readUInt16BE(deltas + segment * 2);
        const range = sub.readUInt16BE(ranges + segment * 2);
        for (let code = first; code <= last && code < 0xffff; code += 1) {
          const glyph = range === 0 ? (code + delta) & 0xffff : sub.readUInt16BE(ranges + segment * 2 + range + (code - first) * 2);
          if (glyph !== 0) found.add(code);
        }
      }
    }
  }
  return found;
}

/** Every letter the page's typeface draws: each file's letters, within the range the page hands that file. */
function typeface(): Set<number> {
  const css = readFileSync(new URL("../src/styles/base.css", import.meta.url), "utf8");
  const faces = [...css.matchAll(/url\("(@fontsource-variable\/rubik\/files\/[^"]+)"\)[^}]*?unicode-range: ([^;]+);/g)];
  expect(faces.length).toBe(3);
  const require = createRequire(import.meta.url);
  const all = new Set<number>();
  for (const [, path, ranges] of faces) {
    const has = lettersOf(readFileSync(require.resolve(path!)));
    for (const range of ranges!.split(",")) {
      const [first, last = first] = range.trim().replace("U+", "").split("-").map((hex) => Number.parseInt(hex, 16)) as [number, number?];
      for (let code = first; code <= last; code += 1) if (has.has(code)) all.add(code);
    }
  }
  return all;
}

describe("the signs of currencies", () => {
  const has = typeface();
  const shape = (text: string) => [...text].filter((letter) => !/\s/.test(letter)).every((letter) => has.has(letter.codePointAt(0)!));

  it("are kept only where the app's typeface has a shape for them", () => {
    // Every letter the rule lets through is in the files: up to the end of what the typeface could have at all.
    const let_through = Array.from({ length: 0x3000 - 0x21 }, (_, i) => String.fromCodePoint(0x21 + i)).filter(drawn);
    expect(let_through.filter((letter) => !shape(letter))).toEqual([]);
    // And no sign of money the typeface does have is given up for a code.
    const money_signs = Array.from({ length: 0x30 }, (_, i) => String.fromCodePoint(0x20a0 + i));
    expect(money_signs.filter(shape).join("")).toBe(money_signs.filter(drawn).join(""));
    expect(money_signs.filter(drawn).join("")).toBe("₪€₮₴₸₹₽");
  });

  it("leave no letter in any amount that the typeface lacks", () => {
    const texts = CURRENCIES.map((code) => money(123456, code));
    expect(texts.filter((text) => !shape(text))).toEqual([]);
    // Still one way to write each: no two currencies look the same.
    expect(new Set(texts).size).toBe(CURRENCIES.length);
  });

  it("give way to the code where the phone's own font would have to step in", () => {
    const sign = (code: string) => moneyPieces(100, code).find((part) => part.type === "currency")!.value;
    expect(["VND", "TRY", "KRW", "THB", "PHP", "GEL", "NGN"].map(sign)).toEqual(["VND", "TRY", "KRW", "THB", "PHP", "GEL", "NGN"]);
    expect(["EUR", "USD", "GBP", "JPY", "ILS", "INR", "UAH", "KZT", "RUB", "PLN", "CZK", "CAD"].map(sign))
      .toEqual(["€", "$", "£", "¥", "₪", "₹", "₴", "₸", "₽", "zł", "Kč", "CA$"]);
    expect(money(5000000, "VND").replace("\u00a0", " ")).toBe("VND 5,000,000");
  });
});
