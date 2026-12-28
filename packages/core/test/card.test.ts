import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { CARD_HIGH, CARD_WIDE, type GroupCard, type SplitCard, debtsCard, groupCard, splitCard } from "../src/card/index.ts";
import { fitted, width, writable, written } from "../src/card/letters.ts";
import { pictureOf } from "../src/card/pictures.ts";
import { png } from "../src/card/png.ts";
import { Sheet, blend, ink } from "../src/card/sheet.ts";
import { pixelCat } from "../src/cat.ts";
import { DEFAULT_CATEGORIES } from "../src/categories.ts";
import { CURRENCIES } from "../src/currency.ts";
import { formatMoney } from "../src/money.ts";
import { seeded } from "./random.ts";

/** A PNG read back: its size, its colors, and the number of a color for each pixel. */
function read(file: Uint8Array): { wide: number; high: number; colors: number[]; pixels: Uint8Array } {
  expect([...file.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(file.buffer, file.byteOffset, file.length);
  const parts = new Map<string, Uint8Array>();
  for (let at = 8; at < file.length;) {
    const length = view.getUint32(at);
    parts.set(String.fromCharCode(...file.subarray(at + 4, at + 8)), file.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const head = parts.get("IHDR")!;
  const size = new DataView(head.buffer, head.byteOffset, head.length);
  const [wide, high] = [size.getUint32(0), size.getUint32(4)];
  const palette = parts.get("PLTE")!;
  const colors = Array.from({ length: palette.length / 3 }, (_, i) => palette[i * 3]! * 65536 + palette[i * 3 + 1]! * 256 + palette[i * 3 + 2]!);
  // It is checked by the sum at its end as well: a wrong one doesn't inflate.
  const rows = inflateSync(parts.get("IDAT")!);
  expect(rows.length).toBe((wide + 1) * high);
  const pixels = new Uint8Array(wide * high);
  for (let y = 0; y < high; y += 1) {
    expect(rows[y * (wide + 1)]).toBe(0);
    pixels.set(rows.subarray(y * (wide + 1) + 1, (y + 1) * (wide + 1)), y * wide);
  }
  return { wide, high, colors, pixels };
}
/** How many pixels are of a color. */
const count = (file: Uint8Array, hex: string): number => {
  const { colors, pixels } = read(file);
  const number = colors.indexOf(ink(hex));
  return pixels.reduce((sum, pixel) => sum + (pixel === number ? 1 : 0), 0);
};

const card: SplitCard = {
  title: "Trattoria Gatto", emoji: "🍕", kind: { title: "Food", hue: 30 }, day: "December 25", total: 8415, currency: "EUR", locale: "en",
  words: { untitled: "Split" },
};

describe("a picture as a file", () => {
  it("is what was drawn, whatever that was", () => {
    const next = seeded(7);
    const upTo = (n: number) => Math.floor(next() * n);
    for (let round = 0; round < 400; round += 1) {
      const [wide, high] = [1 + upTo(round % 3 === 0 ? 8 : 300), 1 + upTo(12)];
      const sheet = new Sheet(wide, high, upTo(4));
      for (let i = upTo(12); i > 0; i -= 1) {
        const [x, y] = [upTo(wide + 6) - 6 + next(), upTo(high + 4) - 4 + next()];
        if (upTo(3) === 0) {
          const [w, h] = [1 + upTo(12), 1 + upTo(6)];
          sheet.stain(Float32Array.from({ length: w * h }, () => (upTo(9) - 4) / 8), Math.round(x), Math.round(y), w, h, upTo(4) * 5000);
        } else if (upTo(4) === 0) sheet.veil(x, y, upTo(40), upTo(6), 0xffffff, 0.5);
        else sheet.box(x, y, 1 + upTo(upTo(2) === 0 ? wide : 4) + next(), 1 + upTo(high), upTo(300) * 999);
      }
      const back = read(png(sheet));
      expect([back.wide, back.high, back.colors]).toEqual([wide, high, sheet.colors]);
      expect(Buffer.compare(back.pixels, sheet.pixels), `round ${round}`).toBe(0);
    }
  });

  it("has no more colors than it can hold: the nearest there is stands in for another", () => {
    const sheet = new Sheet(258, 1, 0);
    for (let x = 0; x < 256; x += 1) sheet.box(x, 0, 1, 1, x * 0x010101);
    sheet.box(256, 0, 1, 1, 0xfffffe);
    sheet.box(257, 0, 1, 1, 0x010002);
    const { colors, pixels } = read(png(sheet));
    expect(colors).toHaveLength(256);
    expect([...pixels.subarray(256)]).toEqual([255, 1]);
  });

  it("mixes a color with another", () => {
    expect(blend(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(blend(ink("#cfbdf5"), ink("#bda7ee"), 0)).toBe(ink("#cfbdf5"));
  });
});

describe("letters", () => {
  it("has those of every language the app speaks", () => {
    for (const text of ["Größe, Übung: „Straße“", "¿Qué? ¡Año, niño!", "Œuvre, garçon, où l’été", "Ёжик ещё съел объявление №5", "Łódź, Đorđe, Ćevapi, Žižka", "Їжак, Ґанок, Ћирилица"]) {
      expect(written(text)).toBe(text);
    }
  });

  it("leaves out what it can't write", () => {
    expect(written("Ужин 🍣 у Веры")).toBe("Ужин у Веры");
    expect(written("寿司 lunch\n at  noon")).toBe("lunch at noon");
    expect(written("寿司 🍣")).toBe("");
    // A letter with its accent apart is the same letter.
    expect(written("Ëlla")).toBe("Ëlla");
  });

  it("writes every currency, by its sign or by its code", () => {
    for (const locale of ["en", "de", "es", "fr", "ru"]) {
      for (const currency of [...CURRENCIES, "USDT", "TON"]) {
        const text = formatMoney(-123_456_789, currency, { locale, sign: "never", drawn: (sign) => writable(sign, "sum") }).replace(/[\u00a0\u202f]/g, " ");
        expect(writable(text, "sum"), text).toBe(true);
      }
    }
  });

  it("sets a text as large as its room lets it, and cuts its end when it would get too small", () => {
    expect(fitted("Taxi", 500, 60, 40)).toEqual({ text: "Taxi", size: 60 });
    const smaller = fitted("Groceries for the party", 600, 60, 40);
    expect(smaller.text).toBe("Groceries for the party");
    expect(smaller.size).toBeLessThan(60);
    expect(width(smaller.text, smaller.size)).toBeLessThanOrEqual(600);
    const cut = fitted("Groceries for the party at Vera’s on Saturday night", 600, 60, 40);
    expect(cut.size).toBe(40);
    expect(cut.text).toMatch(/^Groceries for .*\S…$/);
    expect(width(cut.text, 40)).toBeLessThanOrEqual(600);
    // Pairs that lean to each other stand closer.
    expect(width("AV", 100)).toBeLessThan(width("A", 100) + width("V", 100));
  });
});

describe("pictures", () => {
  it("has one for every kind, and for an emoji however it is written", () => {
    for (const { emoji, id } of DEFAULT_CATEGORIES) expect(pictureOf(emoji), id).toHaveLength(16);
    expect(pictureOf("❤")).toEqual(pictureOf("❤️"));
    expect(pictureOf("👍🏽")).not.toBeNull();
    expect(pictureOf("abc")).toBeNull();
    expect(pictureOf("")).toBeNull();
  });
});

describe("the card of a split", () => {
  it("is as large as links are shown, and light enough to be sent around", () => {
    const file = splitCard(card);
    const { wide, high, colors } = read(file);
    expect([wide, high]).toEqual([CARD_WIDE, CARD_HIGH]);
    expect(colors.length).toBeLessThan(256);
    expect(file.length).toBeLessThan(60_000);
  });

  it("stands however much there is to say, or little, and has air around it", () => {
    for (const change of [
      {},
      { total: 9_999_999_999, currency: "RSD", locale: "ru", title: "Очень длинное название ".repeat(4), kind: { title: "Коммунальные услуги", hue: 30 }, day: "30 сентября 2025" },
      { kind: null, title: "", day: "" },
      { title: "🍣🍣", emoji: "?", currency: "VND" },
      { title: "Ш".repeat(60), currency: "XYZ", total: 1 },
      { title: `W ${"Ш".repeat(58)}`, currency: "BTC", total: 21_000 },
    ] satisfies Partial<SplitCard>[]) {
      const { wide, high, pixels, colors } = read(splitCard({ ...card, ...change }));
      expect([wide, high]).toEqual([CARD_WIDE, CARD_HIGH]);
      // The ink of what is written keeps off the edges, on every side.
      const dark = colors.indexOf(ink("#2f1b56"));
      const [across, down]: [number[], number[]] = [[], []];
      pixels.forEach((color, i) => { if (color === dark) { across.push(i % wide); down.push(Math.floor(i / wide)); } });
      const edges = [across.reduce((a, b) => Math.min(a, b)), wide - across.reduce((a, b) => Math.max(a, b)), down.reduce((a, b) => Math.min(a, b)), high - down.reduce((a, b) => Math.max(a, b))];
      expect(Math.min(...edges), JSON.stringify([change, edges])).toBeGreaterThan(56);
    }
  });

  it("gives a long title a second line before it cuts its end", () => {
    // How far down the first letters of the lines reach: a title is above the tag, which is lower under two of them.
    const tag = (title: string) => {
      const { pixels, colors, wide } = read(splitCard({ ...card, title, kind: { title: "Food", hue: 30 } }));
      const white = colors.indexOf(ink("#ffffff"));
      return Math.floor(pixels.indexOf(white) / wide);
    };
    expect(tag("Groceries for the party at Vera’s")).toBeGreaterThan(tag("Groceries") + 40);
    expect(tag("Ш".repeat(60))).toBe(tag("Groceries"));
  });

  it("is another picture when something in it is another", () => {
    const same = splitCard(card);
    expect(Buffer.compare(same, splitCard({ ...card }))).toBe(0);
    for (const change of [{ total: 8416 }, { title: "Trattoria Gatta" }, { emoji: "🍔" }, { day: "December 26" }, { kind: null }] satisfies Partial<SplitCard>[]) {
      expect(Buffer.compare(same, splitCard({ ...card, ...change })), JSON.stringify(change)).not.toBe(0);
    }
  });
});

describe("the card of what stands between two people", () => {
  const pair = { person: { id: "pMila123456", name: "Mila" }, owner: { id: "u1", name: "Alex" }, locale: "en", words: { even: "You and Alex are even" } };

  it("has a coin for each way money has to go", () => {
    const coin = (sums: { currency: string; amount: number }[]) => count(debtsCard({ ...pair, sums }), "#ffb547");
    const one = coin([{ currency: "EUR", amount: 7577 }]);
    expect(one).toBeGreaterThan(500);
    expect(coin([{ currency: "EUR", amount: 7577 }, { currency: "RSD", amount: 120_000 }])).toBe(one);
    expect(coin([{ currency: "EUR", amount: 7577 }, { currency: "RSD", amount: -120_000 }])).toBe(2 * one);
    expect(coin([])).toBe(0);
    expect(coin([{ currency: "EUR", amount: 0 }])).toBe(0);
  });

  it("stands with many currencies and long names", () => {
    const sums = ["EUR", "RSD", "CHF", "RON", "USD", "GBP", "PLN"].map((currency, i) => ({ currency, amount: (i % 2 === 0 ? 1 : -1) * 123_456_789 }));
    const { wide, high } = read(debtsCard({ ...pair, sums, person: { id: "p1", name: "Константин Константинопольский" }, locale: "ru" }));
    expect([wide, high]).toEqual([CARD_WIDE, CARD_HIGH]);
  });
});

describe("the card of a group", () => {
  const people = [{ id: "u1", name: "Alex" }, { id: "u2", name: "Mila" }, { id: "u3", name: "Boris" }, { id: "pDan1234567", name: "Dan" }];
  const group: GroupCard = { name: "Weekend crew", people: people.slice(0, 3), words: { untitled: "Group" } };
  /** Whether a cat is on it, by the colors of its fur. */
  const seen = (file: Uint8Array, id: string) => {
    const { colors } = read(file);
    return pixelCat(id).grid.flat().every((pixel) => pixel === null || colors.includes(ink(pixel.color)));
  };
  /** The plate that says how many more there are. */
  const more = (file: Uint8Array) => count(file, "#5a3a44") > 0;

  it("is as large as links are shown, light enough to be sent around, and has everyone at the fire", () => {
    const file = groupCard(group);
    const { wide, high, colors } = read(file);
    expect([wide, high]).toEqual([CARD_WIDE, CARD_HIGH]);
    expect(colors.length).toBeLessThan(256);
    expect(file.length).toBeLessThan(60_000);
    expect(["u1", "u2", "u3", "u4"].map((id) => seen(file, id))).toEqual([true, true, true, false]);
    expect(more(file)).toBe(false);
  });

  it("has them the larger the fewer they are, and nobody who isn't in it", () => {
    // The fur of the first of them: it grows with the square of the size.
    const fur = pixelCat("u1").grid.flat().find((pixel) => pixel !== null)!.color;
    const large = (n: number) => count(groupCard({ ...group, people: Array.from({ length: n }, (_, i) => ({ id: i === 0 ? "u1" : `pX${i}2345678`, name: "N" })) }), fur);
    expect([large(1), large(2)]).toEqual([large(3), large(3)]);
    expect(large(3)).toBeGreaterThan(1.1 * large(4));
    expect(large(4)).toBeGreaterThan(1.3 * large(5));
    expect(large(6)).toBeGreaterThan(0);
  });

  it("counts those there is no place for", () => {
    const many = (n: number) => groupCard({ ...group, people: Array.from({ length: n }, (_, i) => ({ id: `u${i + 1}`, name: `N${i + 1}` })) });
    const [six, seven] = [many(6), many(7)];
    expect([more(six), seen(six, "u6")]).toEqual([false, true]);
    // The number has a place of its own: the sixth is among those it counts.
    expect([more(seven), seen(seven, "u5"), seen(seven, "u6")]).toEqual([true, true, false]);
  });

  it("stands however many they are and whatever they are called", () => {
    for (const change of [
      { people: Array.from({ length: 50 }, (_, i) => ({ id: `u${i + 1}`, name: "Константин Константинопольский" })), name: "ШШШШШШШШШШШШШШШШШШШШШШШШ" },
      { people: people.slice(0, 1), name: "W" },
      { people: [], name: "🏕" },
      { people: [{ id: "p1", name: "名前" }], name: "寿司" },
    ] satisfies Partial<GroupCard>[]) {
      const { wide, high, colors } = read(groupCard({ ...group, ...change }));
      expect([wide, high, colors.length < 256]).toEqual([CARD_WIDE, CARD_HIGH, true]);
    }
    // What it can't write of the name is said in a word.
    expect(Buffer.compare(groupCard({ ...group, name: "🏕" }), groupCard({ ...group, name: "Group" }))).toBe(0);
  });

  it("is another picture when something in it is another", () => {
    const same = groupCard(group);
    expect(Buffer.compare(same, groupCard({ ...group }))).toBe(0);
    for (const change of [{ name: "Weekend crews" }, { people }, { people: [...group.people].reverse() }] satisfies Partial<GroupCard>[]) {
      expect(Buffer.compare(same, groupCard({ ...group, ...change })), JSON.stringify(change)).not.toBe(0);
    }
  });
});
