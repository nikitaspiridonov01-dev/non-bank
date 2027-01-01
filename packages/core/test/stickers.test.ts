import { crc32, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { CAT_SIZE, pixelCat } from "../src/index.ts";
import { STICKER_NAMES, STICKER_PARTS, STICKER_SIDE, catKind, catPaints, catParts, catStickers, lookOf, mixed } from "../src/stickers/index.ts";
import { STICKERS } from "../src/stickers/data.ts";

/** Whoever has come from Telegram. */
const USERS = Array.from({ length: 400 }, (_, at) => `u${at * 7919 + 1}`);
/** Friends added by hand, and cats of the iPhone app: any text is an id. */
const OTHERS = ["amber-lynx-7K2D", "p_8fK2mQx1", "p_Zz09aB", "Mila", "solo", "x", "cat-42", "a7", "friend-of-a-friend", "tail", "q9", ...Array.from({ length: 60 }, (_, at) => `misty-otter-${at}`)];

/** A PNG file as its parts: what each is called, and what is in it. Every sum is checked on the way. */
function parts(png: Uint8Array): { name: string; data: Uint8Array }[] {
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const found = [];
  for (let at = 8; at < png.length;) {
    const size = view.getUint32(at);
    const named = png.subarray(at + 4, at + 8 + size);
    expect(view.getUint32(at + 8 + size)).toBe(crc32(named));
    found.push({ name: String.fromCharCode(...named.subarray(0, 4)), data: named.subarray(4) });
    at += 12 + size;
  }
  return found;
}

/** A sticker as colors: "rrggbbaa" for every pixel, row by row. */
function pixels(png: Uint8Array): string[][] {
  const [head, palette, seen, rows, end] = parts(png);
  expect([head!.name, palette!.name, seen!.name, rows!.name, end!.name]).toEqual(["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
  // 512 by 512, eight bits a pixel, each the number of a color; nothing else is set.
  expect([...head!.data]).toEqual([0, 0, 2, 0, 0, 0, 2, 0, 8, 3, 0, 0, 0]);
  expect(palette!.data.length).toBe(seen!.data.length * 3);
  expect(seen!.data.length).toBeLessThanOrEqual(256);
  const raw = inflateSync(rows!.data);
  expect(raw.length).toBe(STICKER_SIDE * (STICKER_SIDE + 1));
  const hex = (value: number) => value.toString(16).padStart(2, "0");
  const colors = Array.from(seen!.data, (alpha, at) => [...palette!.data.subarray(at * 3, at * 3 + 3), alpha].map(hex).join(""));
  /** Rows that aren't written as they are, and numbers that no color has. */
  let wrong = 0;
  const picture = Array.from({ length: STICKER_SIDE }, (_, y) => {
    const row = raw.subarray(y * (STICKER_SIDE + 1), (y + 1) * (STICKER_SIDE + 1));
    if (row[0] !== 0) wrong += 1;
    return Array.from(row.subarray(1), (number) => {
      if (number >= colors.length) wrong += 1;
      return colors[number]!;
    });
  });
  expect(wrong).toBe(0);
  return picture;
}

describe("what a cat looks like, part by part", () => {
  it("is the cat everybody sees next to that name", () => {
    for (const id of [...USERS, ...OTHERS]) {
      const cat = pixelCat(id);
      const look = lookOf(cat);
      const named = catParts(cat.grid[7]![9] !== null, look.longWhiskers);
      const drawn = named.map((row) => row.map((part) => (part === null ? null : look[part])));
      expect(drawn, id).toEqual(cat.grid.map((row) => row.map((pixel) => pixel?.color ?? null)));
    }
  });

  it("has the tail on the left with everyone who came from Telegram, and either way with a cat of the iPhone app", () => {
    // The stickers are drawn for a tail on the left only (miniapp/scripts/stickers.mjs).
    for (const id of [...USERS, "p_8fK2mQx1", "Mila", "friend-7"]) {
      const { grid } = pixelCat(id);
      expect([grid[7]![0] !== null, grid[7]![9] !== null], id).toEqual([true, false]);
    }
    // An id of three words has a word for the tail to go by.
    const sides = new Set(Array.from({ length: 200 }, (_, at) => pixelCat(`amber-lynx-${at}`).grid[7]![9] !== null));
    expect(sides.size).toBe(2);
  });

  it("comes in two outlines, by how long the whiskers are", () => {
    const kinds = USERS.map((id) => catKind(lookOf(pixelCat(id))));
    expect(new Set(kinds)).toEqual(new Set([0, 1]));
    for (const id of USERS.slice(0, 40)) {
      const cat = pixelCat(id);
      expect(catKind(lookOf(cat))).toBe(cat.grid[4]![0] === null ? 0 : 1);
    }
  });

  it("mixes two colors, and paints closed eyes and cheeks from the fur", () => {
    expect(mixed("#000000", "#ffffff", 0)).toBe("#000000");
    expect(mixed("#000000", "#ffffff", 1)).toBe("#ffffff");
    expect(mixed("#102030", "#304050", 0.5)).toBe("#203040");
    const look = lookOf(pixelCat("u39"));
    const { shut, blush } = catPaints(look);
    expect(shut).toMatch(/^#[0-9a-f]{6}$/);
    expect(blush).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set([shut, blush, look.fur]).size).toBe(3);
  });
});

describe("the stickers of one cat", () => {
  it("are fourteen, each with a name and the emoji it is found by", () => {
    expect(STICKER_NAMES).toEqual(["paid", "half", "owe", "sent", "square", "receipt", "count", "waiting", "later", "broke", "treat", "thanks", "rich", "ok"]);
    const stickers = catStickers("u39");
    expect(stickers.map(({ name }) => name)).toEqual(STICKER_NAMES);
    for (const { name, emoji } of stickers) {
      // Telegram takes from one to twenty, and each has to be an emoji: here one sign each, with nothing joined on.
      expect(emoji.length, name).toBeGreaterThanOrEqual(1);
      expect(emoji.length, name).toBeLessThanOrEqual(20);
      for (const sign of emoji) {
        expect([...sign].length, `${name} ${sign}`).toBe(1);
        expect(sign, name).toMatch(/^\p{Extended_Pictographic}$/u);
      }
    }
  });

  it("are pictures Telegram takes: PNG files of 512 by 512, with nothing at the edges", () => {
    for (const id of ["u39", "u2"]) {
      for (const { name, png } of catStickers(id)) {
        const picture = pixels(png);
        // Far below what Telegram lets a sticker weigh.
        expect(png.length, name).toBeLessThan(8_000);
        const edge = [...picture[0]!, ...picture[STICKER_SIDE - 1]!, ...picture.map((row) => row[0]!), ...picture.map((row) => row[STICKER_SIDE - 1]!)];
        expect(new Set(edge.map((color) => color.slice(6))), `${id} ${name}`).toEqual(new Set(["00"]));
        // Something is drawn, and it has a white rim and a shadow under it.
        const all = new Set(picture.flat());
        expect(all.has("ffffffff"), name).toBe(true);
        expect(all.has("1b103047"), name).toBe(true);
        expect(all.size, name).toBeGreaterThan(8);
      }
    }
  });

  it("are in the colors of that cat, and of no other", () => {
    const [one, other] = [lookOf(pixelCat("u39")), lookOf(pixelCat("u114"))];
    expect(one.fur).not.toBe(other.fur);
    const mine = catStickers("u39");
    const theirs = catStickers("u114");
    mine.forEach(({ name, png }, at) => {
      const [my, their] = [new Set(pixels(png).flat()), new Set(pixels(theirs[at]!.png).flat())];
      expect(my.has(`${one.fur.slice(1)}ff`), name).toBe(true);
      expect(my.has(`${other.fur.slice(1)}ff`), name).toBe(false);
      expect(their.has(`${other.fur.slice(1)}ff`), name).toBe(true);
    });
  });

  it("are the same pixels for every cat of one outline: only what the numbers mean differs", () => {
    const rowsOf = (png: Uint8Array) => Buffer.from(parts(png)[3]!.data).toString("base64");
    const [a, b] = [catStickers("u39"), catStickers("u114")];
    a.forEach(({ png }, at) => {
      expect(rowsOf(png)).toBe(rowsOf(b[at]!.png));
      expect(Buffer.from(png).equals(Buffer.from(b[at]!.png))).toBe(false);
    });
    // And the same file whenever it is asked for.
    catStickers("u39").forEach(({ png }, at) => expect(Buffer.from(png).equals(Buffer.from(a[at]!.png))).toBe(true));
  });

  it("follow the whiskers: a cat with long ones has them on its stickers", () => {
    const short = USERS.find((id) => catKind(lookOf(pixelCat(id))) === 0)!;
    const long = USERS.find((id) => catKind(lookOf(pixelCat(id))) === 1)!;
    // Where the arms are down, that is: raised, they are where long whiskers end.
    const at = STICKER_NAMES.indexOf("owe");
    expect(STICKERS[at]!.colors.some((color) => color.includes("|"))).toBe(true);
    const covered = (id: string) => pixels(catStickers(id)[at]!.png).flat().filter((color) => !color.endsWith("00")).length;
    // More squares of whiskers, and the rim around them.
    expect(covered(long)).toBeGreaterThan(covered(short));
  });

  it("show the cat itself: square by square, in the middle of the first one", () => {
    // "paid": the cat stands alone, thirty pixels a square, with its arms up and its eyes shut.
    for (const id of ["u39", "u2", "u114"]) {
      const cat = pixelCat(id);
      const picture = pixels(catStickers(id)[0]!.png);
      const [left, top, cell] = [106, 214, 30];
      // The ears, the forehead, the collar and the paws are where they are on the cat.
      for (const [row, column] of [[0, 2], [0, 7], [1, 3], [2, 5], [5, 4], [8, 3], [8, 6]] as const) {
        const color = cat.grid[row]![column]!.color.slice(1);
        expect(picture[top + row * cell + cell / 2]![left + column * cell + cell / 2], `${id} ${row}:${column}`).toBe(`${color}ff`);
      }
      expect(CAT_SIZE).toBe(10);
    }
  });

  it("name only colors, or parts a cat has a color for", () => {
    for (const { name, colors, rows, size } of STICKERS) {
      expect(colors[0], name).toBe("");
      expect(new Set(colors).size, name).toBe(colors.length);
      for (const entry of colors) {
        for (const color of entry.split("|")) {
          expect(color === "" || /^[0-9a-f]{6}([0-9a-f]{2})?$/.test(color) || STICKER_PARTS.includes(color), `${name}: ${color}`).toBe(true);
        }
        expect(entry.split("|").length, name).toBeLessThanOrEqual(2);
      }
      // Base64 in whole groups, as core reads it, with the length of what is packed next to it.
      expect(rows.length % 4, name).toBe(0);
      expect(rows, name).not.toContain("=");
      expect(size, name).toBeLessThanOrEqual((rows.length / 4) * 3);
      expect(size, name).toBeGreaterThan((rows.length / 4) * 3 - 3);
    }
  });
});
