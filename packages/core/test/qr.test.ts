import { describe, expect, it } from "vitest";
import { type Qr, type QrLevel, QR_MARGIN, qrCode, qrPath, qrRoom } from "../src/qr.ts";
import { seeded } from "./random.ts";

// A reader of its own, written from the standard and sharing nothing with
// what draws the code: where the marks are, how the squares are walked, the
// arithmetic of the correction. What it reads back has to be the text, and
// every block has to check out.

const LEVELS: readonly QrLevel[] = ["L", "M", "Q", "H"];
/** The two bits a code says its level with. */
const LEVEL_OF = ["M", "L", "H", "Q"] as const;

/** Annex E of the standard: where the small marks have their middles, by version. */
const MARKS: readonly (readonly number[])[] = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62],
  [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
  [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118],
  [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146],
  [6, 30, 54, 78, 102, 126, 150], [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170],
];
/** Table 9 of the standard: how many bytes a version carries in all, the text's and the correction's. */
const CARRIES = [
  0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346, 404, 466, 532, 581, 655, 733, 815, 901, 991, 1085, 1156, 1258, 1364, 1474, 1588, 1706, 1828, 1921, 2051, 2185,
  2323, 2465, 2611, 2761, 2876, 3034, 3196, 3362, 3532, 3706,
];
/** The same table: bytes of correction in a block and the number of blocks, by level and version. */
const EXTRA: Record<QrLevel, readonly number[]> = {
  L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
const BLOCKS: Record<QrLevel, readonly number[]> = {
  L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

// The arithmetic of the correction, by tables of powers of two.
const POWER: number[] = [];
const LOG: number[] = [];
for (let i = 0, value = 1; i < 255; i++) {
  POWER[i] = value;
  LOG[value] = i;
  value = value * 2 ^ (value >= 128 ? 0x11d : 0);
}
const product = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : POWER[(LOG[a]! + LOG[b]!) % 255]!);

const PATTERNS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x * y) % 3 + (x + y) % 2) % 2 === 0,
];

/** The fifteen bits a code says its level and pattern with. */
function formatWord(level: number, pattern: number): number {
  const word = level << 3 | pattern;
  let rest = word << 10;
  for (let bit = 14; bit >= 10; bit--) if (rest >>> bit & 1) rest ^= 0x537 << (bit - 10);
  return (word << 10 | rest) ^ 0x5412;
}

interface Read { text: string; level: QrLevel; pattern: number; padded: boolean; sound: boolean; filler: number[] }

function read({ size, dark }: Qr): Read {
  const version = (size - 17) / 4;
  const at = (x: number, y: number): number => dark[y * size + x]!;

  // What isn't the text: the corner marks with their rims and what is written around them, the dotted lines, the small marks, the version.
  const taken = new Uint8Array(size * size);
  const take = (x: number, y: number, wide: number, high: number): void => {
    for (let dy = 0; dy < high; dy++) for (let dx = 0; dx < wide; dx++) taken[(y + dy) * size + x + dx] = 1;
  };
  take(0, 0, 9, 9);
  take(size - 8, 0, 8, 9);
  take(0, size - 8, 9, 8);
  take(6, 0, 1, size);
  take(0, 6, size, 1);
  const marks = MARKS[version]!;
  for (const cx of marks) {
    for (const cy of marks) {
      const corner = (cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6);
      if (!corner) take(cx - 2, cy - 2, 5, 5);
    }
  }
  if (version >= 7) {
    take(size - 11, 0, 3, 6);
    take(0, size - 11, 6, 3);
  }

  // The level and the pattern, as written by the first corner mark.
  const spots: [number, number][] = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const said = spots.reduce((word, [x, y], i) => word | at(x, y) << i, 0);
  let level = -1;
  let pattern = -1;
  for (let one = 0; one < 4; one++) for (let other = 0; other < 8; other++) if (formatWord(one, other) === said) [level, pattern] = [one, other];
  if (level < 0) throw new Error("The code doesn't say its level");
  // The second copy says the same.
  const again: [number, number][] = [];
  for (let i = 0; i < 8; i++) again.push([size - 1 - i, 8]);
  for (let i = 8; i < 15; i++) again.push([8, size - 15 + i]);
  if (again.reduce((word, [x, y], i) => word | at(x, y) << i, 0) !== said) throw new Error("The two copies of the level differ");
  if (at(8, size - 8) !== 1) throw new Error("The square that is always dark isn't");

  // The squares of the text, in the order they are read in, each turned back.
  const bits: number[] = [];
  const turned = PATTERNS[pattern]!;
  let up = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let i = 0; i < size; i++) {
      const y = up ? size - 1 - i : i;
      for (const x of [right, right - 1]) if (!taken[y * size + x]) bits.push(at(x, y) ^ (turned(x, y) ? 1 : 0));
    }
    up = !up;
  }
  const all = CARRIES[version]!;
  const bytes: number[] = [];
  for (let i = 0; i < all; i++) bytes.push(bits.slice(i * 8, i * 8 + 8).reduce((byte, bit) => byte << 1 | bit, 0));
  // What is left over of the squares is light.
  const padded = bits.slice(all * 8).every((bit) => bit === 0) && bits.length - all * 8 < 8;

  // The blocks, dealt out a byte at a time: the text's bytes first, the longer blocks last, then the correction's.
  const name = LEVEL_OF[level]!;
  const count = BLOCKS[name][version]!;
  const extra = EXTRA[name][version]!;
  const own = all - extra * count;
  const short = Math.floor(own / count);
  const longer = own % count;
  const blocks: number[][] = Array.from({ length: count }, () => []);
  let next = 0;
  for (let i = 0; i <= short; i++) for (let block = 0; block < count; block++) if (i < short || block >= count - longer) blocks[block]!.push(bytes[next++]!);
  const lengths = blocks.map((block) => block.length);
  for (let i = 0; i < extra; i++) for (let block = 0; block < count; block++) blocks[block]!.push(bytes[next++]!);
  // A block checks out when it is zero at the first powers of two, as many as it has bytes of correction.
  const sound = blocks.every((block) => {
    for (let power = 0; power < extra; power++) {
      if (block.reduce((sum, byte) => product(sum, POWER[power]!) ^ byte, 0) !== 0) return false;
    }
    return true;
  });

  const data = blocks.flatMap((block, i) => block.slice(0, lengths[i]));
  const stream = data.flatMap((byte) => Array.from({ length: 8 }, (_, i) => byte >>> (7 - i) & 1));
  let cursor = 0;
  const take8 = (length: number): number => {
    let value = 0;
    for (let i = 0; i < length; i++) value = value << 1 | stream[cursor++]!;
    return value;
  };
  if (take8(4) !== 4) throw new Error("Not bytes");
  const length = take8(version < 10 ? 8 : 16);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from({ length }, () => take8(8)));
  // An end of up to four zeros, zeros to the next whole byte, then the two fillers in turn.
  const end = Math.min(4, stream.length - cursor);
  if (take8(end) !== 0) throw new Error("No end after the text");
  if (take8((8 - cursor % 8) % 8) !== 0) throw new Error("No zeros up to a whole byte");
  const filler: number[] = [];
  while (cursor < stream.length) filler.push(take8(8));
  return { text, level: name, pattern, padded, sound, filler };
}

const SIGNS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~:/?#[]@!$&'()*+,;=%";
const lettersOf = (random: () => number, length: number): string => Array.from({ length }, () => SIGNS[Math.floor(random() * SIGNS.length)]).join("");
/** Rows of a code as hexadecimal numbers, to write one down in a test. */
const rows = ({ size, dark }: Qr): string[] => Array.from({ length: size }, (_, y) => {
  let row = 0n;
  for (let x = 0; x < size; x++) row = row << 1n | BigInt(dark[y * size + x]!);
  return row.toString(16).padStart(Math.ceil(size / 4), "0");
});

describe("qrCode", () => {
  it("is the smallest code that holds the text: 21 squares a side, and 4 more with each version", () => {
    expect(qrCode("", "M")).toMatchObject({ version: 1, size: 21 });
    expect(qrCode("a".repeat(14), "M")).toMatchObject({ version: 1, size: 21 });
    expect(qrCode("a".repeat(15), "M")).toMatchObject({ version: 2, size: 25 });
    // Table 7 of the standard, bytes at the second level: versions one to ten.
    const holds = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];
    holds.forEach((bytes, i) => {
      expect(qrCode("a".repeat(bytes), "M").version).toBe(i + 1);
      expect(qrCode("a".repeat(bytes + 1), "M").version).toBe(i + 2);
    });
    // A sign outside of Latin takes as many bytes as it has in UTF-8.
    expect(qrCode("я".repeat(7), "M").version).toBe(1);
    expect(qrCode("я".repeat(8), "M").version).toBe(2);
  });

  it("holds as much as the standard says, and says so of a text that is too long", () => {
    expect(LEVELS.map((level) => qrRoom(level))).toEqual([2953, 2331, 1663, 1273]);
    for (const level of LEVELS) {
      expect(qrCode("a".repeat(qrRoom(level)), level).version).toBe(40);
      expect(() => qrCode("a".repeat(qrRoom(level) + 1), level)).toThrow(RangeError);
    }
    expect(() => qrCode("a", "M", 8)).toThrow(RangeError);
  });

  it("is read back as the text it was made for, at every version and level, and every block of it checks out", () => {
    const random = seeded(5);
    for (const level of LEVELS) {
      for (let version = 1; version <= 40; version++) {
        // As long as the version holds by the standard's tables: its own bytes less the kind of the text and its length.
        const own = CARRIES[version]! - EXTRA[level][version]! * BLOCKS[level][version]!;
        const length = (own * 8 - 4 - (version < 10 ? 8 : 16)) >> 3;
        const text = lettersOf(random, length);
        const code = qrCode(text, level);
        expect(code.version, `${level}${version}`).toBe(version);
        // One byte more takes the next version.
        if (version < 40) expect(qrCode(`${text}a`, level, 0).version, `${level}${version} and a byte`).toBe(version + 1);
        expect(code.size).toBe(17 + 4 * version);
        const got = read(code);
        expect({ ...got, filler: got.filler.length }, `${level}${version}`).toEqual({ text, level, pattern: code.mask, padded: true, sound: true, filler: got.filler.length });
      }
    }
  });

  it("fills what the text leaves free with the two bytes the standard names, in turn", () => {
    const got = read(qrCode("a", "L"));
    // A first version carries 19 bytes of text at the lowest level: the kind and the length, one letter, the end, and 16 to fill.
    expect(got.filler).toEqual([0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11]);
    expect(read(qrCode("a".repeat(17), "L")).filler).toEqual([]);
    // Nothing but the text: there is no room for an end either.
    expect(read(qrCode("a".repeat(qrRoom("H")), "H")).text).toHaveLength(qrRoom("H"));
  });

  it("reads back other alphabets, signs of four bytes and what isn't a sign at all", () => {
    for (const text of ["Привет, мир! Счёт на троих", "日本語のテキスト", "котик 🐱 и монетка 🪙", "https://non-bank.app/s/0123456789abcdefghijkl"]) {
      for (const level of LEVELS) expect(read(qrCode(text, level)).text).toBe(text);
    }
    // Half of a pair: the sign for what can't be read, as everywhere.
    expect(read(qrCode("a\ud83db")).text).toBe("a\ufffdb");
  });

  it("can be turned over with any of the eight patterns, and picks one by itself", () => {
    const text = "https://non-bank.app/s/0123456789abcdefghijkl";
    const seen = new Set<string>();
    for (let mask = 0; mask < 8; mask++) {
      const code = qrCode(text, "M", mask);
      expect(code.mask).toBe(mask);
      expect(read(code)).toMatchObject({ text, pattern: mask, sound: true });
      seen.add(rows(code).join(""));
    }
    expect(seen.size).toBe(8);
    const own = qrCode(text);
    expect(rows(own)).toEqual(rows(qrCode(text, "M", own.mask)));
  });

  it("draws the three corner marks, the dotted lines between them and, from the second version on, a small mark", () => {
    for (const text of ["a", "a".repeat(40), "a".repeat(200)]) {
      const { size, dark } = qrCode(text);
      const at = (x: number, y: number): number => dark[y * size + x]!;
      for (const [left, top] of [[0, 0], [size - 7, 0], [0, size - 7]] as const) {
        for (let y = 0; y < 7; y++) {
          for (let x = 0; x < 7; x++) {
            const far = Math.max(Math.abs(x - 3), Math.abs(y - 3));
            expect(at(left + x, top + y)).toBe(far === 2 ? 0 : 1);
          }
        }
      }
      for (let i = 8; i < size - 8; i++) {
        expect(at(i, 6)).toBe(i % 2 === 0 ? 1 : 0);
        expect(at(6, i)).toBe(i % 2 === 0 ? 1 : 0);
      }
      if (size > 21) expect([at(size - 7, size - 7), at(size - 8, size - 7), at(size - 9, size - 7)]).toEqual([1, 0, 1]);
    }
  });

  it("is the same code every time: three written down, checked once against another maker of them and a reader", () => {
    expect(rows(qrCode("a", "L"))).toEqual(GOLDEN.one);
    expect(rows(qrCode("https://non-bank.app/s/0123456789abcdefghijkl"))).toEqual(GOLDEN.link);
    expect(rows(qrCode("https://non-bank.app/s/0123456789abcdefghijkl?x=".padEnd(130, "z"), "Q"))).toEqual(GOLDEN.long);
  });
});

describe("qrPath", () => {
  it("is a stroke for every run of dark squares in a row, moved in by the margin", () => {
    const dark = Uint8Array.from([
      1, 1, 0,
      0, 0, 0,
      1, 0, 1,
    ]);
    expect(qrPath({ size: 3, dark }, 0)).toBe("M0 0h2v1h-2zM0 2h1v1h-1zM2 2h1v1h-1z");
    expect(qrPath({ size: 3, dark })).toBe(`M${QR_MARGIN} ${QR_MARGIN}h2v1h-2zM${QR_MARGIN} ${QR_MARGIN + 2}h1v1h-1zM${QR_MARGIN + 2} ${QR_MARGIN + 2}h1v1h-1z`);
    expect(qrPath({ size: 2, dark: new Uint8Array(4) })).toBe("");
  });

  it("covers every dark square of a code once and nothing else", () => {
    const code = qrCode("https://non-bank.app/s/0123456789abcdefghijkl");
    const covered = new Uint8Array(code.size * code.size);
    for (const [, x, y, run] of qrPath(code, 0).matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      for (let i = 0; i < Number(run); i++) covered[Number(y) * code.size + Number(x) + i]! += 1;
    }
    expect([...covered]).toEqual([...code.dark]);
  });
});

const GOLDEN = {
  one: [
    "1fd77f", "104641", "175a5d", "17595d", "17525d", "104f41", "1fd57f", "000300", "1e5f9d", "1d07c8", "10fa0d",
    "19027c", "1efd24", "001248", "1fc328", "104c36", "1741f1", "175a7e", "175560", "1050a5", "1fd890",
  ],
  link: [
    "1fc44327f", "104635d41", "175a73b5d", "17542695d", "175171a5d", "105cce841", "1fd55557f", "001a13f00", "17c09e77c",
    "1081ce26d", "15cde8496", "0c20bc05e", "1cef71fb9", "01b8ac247", "07d8795ce", "18bca0bcc", "094fbd7b1", "0b9003b6f",
    "02c9749b4", "142700efc", "1cc424bb9", "1d00b1645", "1147860e2", "122317d4e", "156e9f3f3", "0016cb117", "1fc569754",
    "105c4c31f", "175fb1dfa", "175b24295", "1755f5668", "1045e085c", "1fdffc722",
  ],
  long: [
    "1fcb780e66447f", "10485f1edd6e41", "174cfcb4888a5d", "175cc8fd664d5d", "1744531f66745d", "10584231ddcc41", "1fd5555555557f",
    "00110bd1755b00", "0c40871f999c68", "1d386cc799b89f", "1776a959220827", "19b2ef62777478", "19d21fd99b9892", "032b0c139b9a95",
    "0bc3adac23222b", "0421dbee7d75bb", "11da168d9798d2", "131c0ca3b99a95", "1262a1b8082229", "04a1d5827b7539", "08531ea9bd98d3",
    "0b9c0553119a97", "1aef6018d22229", "052f178257f519", "1ffbde9f1199f2", "0b1827d1a99b17", "135bf2d5faa159", "091387b1b73519",
    "0ffbfe5fd95bf2", "01248666191a67", "12efa9fd62205d", "0c17a496f75749", "0ac9635fd9db82", "070e9f4759926f", "10cb9dc0a29959",
    "0c1a02937773c9", "0ec22e5a99b28a", "0707bb4059b267", "04eacbcd620b77", "06295a5cb55ae8", "15f0d6dad9b78a", "14a5034c5ab867",
    "1bca174ba20a6b", "0c3a8e58b777db", "0243be9fdb9bf1", "0014a731599915", "1fc21f35a32359", "104fba11b17519", "1744b25ff99bf0",
    "1747af764b9b74", "1759139288219a", "1057b9527b7598", "1fc1b795b59a21",
  ],
};
