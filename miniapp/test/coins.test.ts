import { COINS } from "@nonbank/core";
import { describe, expect, it } from "vitest";
import { BOOK, coinLetter } from "../src/lib/coin-book.ts";
import { coinBook } from "../src/lib/coins.ts";

/** The squares a path of runs covers: "M5 4h2v1h-2z" is two squares of row 4. */
function squares(path: string): [x: number, y: number][] {
  return [...path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)].flatMap(([, x, y, wide]) => Array.from({ length: Number(wide) }, (_, i): [number, number] => [Number(x) + i, Number(y)]));
}

/** The face of the coin, row by row: where a mark may be. */
const face = (x: number, y: number) => {
  const [from, to] = y === 1 || y === 14 ? [5, 10] : y === 2 || y === 13 ? [3, 12] : y === 3 || y === 4 || y === 11 || y === 12 ? [2, 13] : y >= 5 && y <= 10 ? [1, 14] : [1, 0];
  return x >= from && x <= to;
};

/** What is drawn on the face of a coin: everything after its rim, its face and the light on it. */
const mark = (code: string) => BOOK.art(code).shapes.slice(3);

describe("the picture of a coin", () => {
  it("is there for every coin: a coin of sixteen squares with something on its face", () => {
    for (const code of COINS) {
      const art = BOOK.art(code);
      expect(art.size, code).toBe(16);
      expect(mark(code).length, code).toBeGreaterThan(0);
      expect(art.shapes.every(([color, path]) => color !== "" && path.startsWith("M")), code).toBe(true);
    }
  });

  it("keeps what is drawn on the coin inside its face", () => {
    for (const code of COINS) {
      for (const [, path] of mark(code)) {
        const drawn = squares(path);
        expect(drawn.length, code).toBeGreaterThan(0);
        expect(drawn.filter(([x, y]) => !face(x, y)), code).toEqual([]);
      }
    }
  });

  it("is the mark of the logo for the coins people know by sight, and a letter for the others", () => {
    // A made-up coin gets the letter its code begins with.
    const letter = (code: string) => mark(code).map(([, path]) => path).join();
    expect(letter("QQQ")).toBe(letter("QAA"));
    for (const code of ["BTC", "ETH", "USDT", "USDC", "GRAM", "SOL", "BNB", "XRP", "TRX", "DOGE", "LTC", "ADA"]) {
      expect(letter(code), code).not.toBe(letter(`${coinLetter(code)}QQ`));
    }
    // A coin wrapped in another keeps the mark of that one, in its own colours.
    expect(letter("WBTC")).toBe(letter("BTC"));
    expect(mark("WBTC")[0]![0]).not.toBe(mark("BTC")[0]![0]);
    expect(letter("XAUT")).toBe(letter("USDT"));
    // Monero is known by its M, not by the X of its code.
    expect(letter("XMR")).toBe(letter("MQQ"));
  });

  it("has more colours than one where the logo has: the bars of Solana, the two tones of the diamond", () => {
    expect(mark("SOL").map(([color]) => color)).toHaveLength(3);
    expect(mark("ETH").map(([color]) => color)).toHaveLength(2);
    expect(mark("BTC").map(([color]) => color)).toEqual(["#ffffff"]);
  });

  it("is made once", () => {
    expect(BOOK.art("BTC")).toBe(BOOK.art("BTC"));
  });
});

describe("the letter of a coin", () => {
  it("is the first of its code", () => {
    expect(["BTC", "1INCH", "ZK", "S"].map(coinLetter)).toEqual(["B", "1", "Z", "S"]);
  });
  it("is the last for the coins named after dollars and euros: that is what tells them apart", () => {
    expect(["USDT", "USDC", "USDe", "USD1", "EURC", "EURe"].map(coinLetter)).toEqual(["T", "C", "E", "1", "C", "E"]);
    // Only for those of four letters: the others begin with what they are.
    expect(["TUSD", "PYUSD", "FDUSD"].map(coinLetter)).toEqual(["T", "P", "F"]);
  });
  it("is there for every coin", () => {
    expect(COINS.filter((code) => !coinLetter(code))).toEqual([]);
  });
});

describe("the names of coins", () => {
  it("are what people call them, and the code for what has no name", () => {
    expect(["BTC", "USDT", "GRAM", "NOPE"].map(BOOK.name)).toEqual(["Bitcoin", "Tether", "Gram (TON)", "NOPE"]);
  });
});

describe("the book of coins", () => {
  it("is not there until someone asks for it, and then stays", async () => {
    expect(coinBook.now()).toBeNull();
    expect(await coinBook.load()).toBe(BOOK);
    expect(coinBook.now()).toBe(BOOK);
    expect(coinBook.load()).toBe(coinBook.load());
  });
});
