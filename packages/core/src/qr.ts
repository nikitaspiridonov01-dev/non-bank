// A QR code, made here: which of its squares are dark for a text, as
// ISO/IEC 18004 has them. The text goes in as bytes, which is what a link
// is, and the code is the smallest that holds them at the level of error
// correction asked for. What it is drawn with, and in which colours, is up
// to whoever asks: `qrPath` gives the dark squares as one path for an SVG.

/** How much of the code may be hidden or spoiled and still be read: about 7, 15, 25 and 30 percent. */
export type QrLevel = "L" | "M" | "Q" | "H";

export interface Qr {
  /** The version: 1 to 40. A side has 17 squares and four more with each version. */
  version: number;
  /** How many squares a side has, without the empty margin a reader needs around it. */
  size: number;
  /** Which of the eight patterns the squares of the text were turned over with. */
  mask: number;
  /** One for a dark square, row by row: the square in column `x` of row `y` is at `y * size + x`. */
  dark: Uint8Array;
}

/** How many squares of margin a reader is promised on every side. */
export const QR_MARGIN = 4;

// What the standard gives as tables, by version (nothing stands for version 0): how many bytes of correction a block has, and how many blocks there are.
const CORRECTION: Record<QrLevel, readonly number[]> = {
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
/** What the code says its level is, in two bits. */
const LEVEL_BITS: Record<QrLevel, number> = { L: 1, M: 0, Q: 3, H: 2 };
const LAST_VERSION = 40;

/** Where the small squares that keep a large code straight have their middles, on either axis. */
function alignments(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const places = [6];
  for (let at = version * 4 + 10; places.length < count; at -= step) places.splice(1, 0, at);
  return places;
}

/** How many squares are left for the text and its correction, once everything a reader finds its way by is drawn. */
function freeSquares(version: number): number {
  let free = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const count = Math.floor(version / 7) + 2;
    free -= (25 * count - 10) * count - 55;
    if (version >= 7) free -= 36;
  }
  return free;
}

/** How many bytes of a code are the text's own. */
const ownBytes = (version: number, level: QrLevel): number => (freeSquares(version) >> 3) - CORRECTION[level][version]! * BLOCKS[level][version]!;

/** How many bits the length of the text is written in. */
const lengthBits = (version: number): number => (version < 10 ? 8 : 16);

/** The most bytes of text a code can hold at a level, which is what its largest version holds. */
export const qrRoom = (level: QrLevel = "M"): number => (ownBytes(LAST_VERSION, level) * 8 - 4 - lengthBits(LAST_VERSION)) >> 3;

/** The text as UTF-8. Half of a pair of surrogates becomes the sign for what can't be read, as everywhere. */
function bytesOf(text: string): number[] {
  const bytes: number[] = [];
  for (const sign of text) {
    const point = sign.codePointAt(0)!;
    const code = point >= 0xd800 && point <= 0xdfff ? 0xfffd : point;
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return bytes;
}

/** One number of the code's arithmetic times another: polynomials over two numbers, modulo x^8 + x^4 + x^3 + x^2 + 1. */
function times(a: number, b: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> bit) & 1) * a;
  }
  return product;
}

/** What the bytes of a block are divided by to get so many bytes of correction: the product of (x - 2^i), without its first one. */
function divisor(degree: number): number[] {
  const factors = new Array<number>(degree).fill(0);
  factors[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      factors[j] = times(factors[j]!, root) ^ (factors[j + 1] ?? 0);
    }
    root = times(root, 2);
  }
  return factors;
}

/** The bytes of correction for a block: what is left of it divided by that. */
function correction(block: readonly number[], by: readonly number[]): number[] {
  const left = by.map(() => 0);
  for (const byte of block) {
    const factor = byte ^ left.shift()!;
    left.push(0);
    by.forEach((one, i) => { left[i]! ^= times(one, factor); });
  }
  return left;
}

/**
 * Everything the code carries, in the order it is laid out in: the text's
 * bytes cut into blocks, each with its correction, and the blocks dealt out
 * a byte at a time, so that a stain spoils a little of each of them.
 */
function carried(own: readonly number[], version: number, level: QrLevel): number[] {
  const blocks = BLOCKS[level][version]!;
  const extra = CORRECTION[level][version]!;
  const all = freeSquares(version) >> 3;
  // The first blocks are a byte shorter than the rest where it doesn't divide evenly.
  const short = blocks - (all % blocks);
  const length = Math.floor(all / blocks) - extra;
  const by = divisor(extra);
  const parts: { own: number[]; extra: number[] }[] = [];
  for (let i = 0, at = 0; i < blocks; i++) {
    const part = own.slice(at, at + length + (i < short ? 0 : 1));
    at += part.length;
    parts.push({ own: part, extra: correction(part, by) });
  }
  const out: number[] = [];
  for (let i = 0; i <= length; i++) for (const part of parts) if (i < part.own.length) out.push(part.own[i]!);
  for (let i = 0; i < extra; i++) for (const part of parts) out.push(part.extra[i]!);
  return out;
}

/** Whether a pattern turns the square over. */
const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/**
 * How hard a drawing is on a reader, as the standard counts it: long runs
 * of one colour, blocks of it, what looks like the corner marks without
 * being one, and being far from half dark.
 */
function trouble(size: number, dark: Uint8Array): number {
  let points = 0;
  let count = 0;
  for (let a = 0; a < size; a++) {
    for (const across of [true, false]) {
      const at = (b: number): number => dark[across ? a * size + b : b * size + a]!;
      let run = 1;
      // The last eleven of the line, as bits: dark, light, three dark, light, dark with four light ones before or after it.
      let seen = at(0);
      for (let b = 1; b <= size; b++) {
        if (b < size && at(b) === at(b - 1)) run++;
        else {
          if (run >= 5) points += run - 2;
          run = 1;
        }
        if (b < size) {
          seen = ((seen << 1) & 0x7ff) | at(b);
          if (b >= 10 && (seen === 0x5d0 || seen === 0x05d)) points += 40;
        }
      }
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const one = dark[y * size + x]!;
      count += one;
      if (x + 1 < size && y + 1 < size && one === dark[y * size + x + 1] && one === dark[(y + 1) * size + x] && one === dark[(y + 1) * size + x + 1]) points += 3;
    }
  }
  // Ten for every five percent it is away from half, counted from five.
  const all = size * size;
  return points + (Math.ceil(Math.abs(count * 20 - all * 10) / all) - 1) * 10;
}

/**
 * The code for a text. Throws a RangeError for one that no code holds at
 * that level: `qrRoom` says how many bytes fit. `mask` is for checks: left
 * out, it is the pattern that reads best.
 */
export function qrCode(text: string, level: QrLevel = "M", mask?: number): Qr {
  const bytes = bytesOf(text);
  let version = 1;
  while (4 + lengthBits(version) + bytes.length * 8 > ownBytes(version, level) * 8) {
    if (++version > LAST_VERSION) throw new RangeError("Too long for a QR code");
  }

  // The text: that it is bytes, how many, the bytes, an end, and the filler the standard names up to what the code holds.
  const room = ownBytes(version, level) * 8;
  const bits: number[] = [];
  const put = (value: number, length: number): void => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(bytes.length, lengthBits(version));
  for (const byte of bytes) put(byte, 8);
  put(0, Math.min(4, room - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let filler = 0xec; bits.length < room; filler ^= 0xec ^ 0x11) put(filler, 8);
  const own: number[] = [];
  for (let i = 0; i < bits.length; i += 8) own.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  const all = carried(own, version, level);

  const size = version * 4 + 17;
  const dark = new Uint8Array(size * size);
  /** What a reader finds its way by: the text doesn't go there, and no pattern turns it over. */
  const fixed = new Uint8Array(size * size);
  const set = (x: number, y: number, on: boolean | number): void => {
    dark[y * size + x] = on ? 1 : 0;
    fixed[y * size + x] = 1;
  };

  // The two dotted lines that every square is counted from.
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // The three corner marks, each with a light rim that sets it apart.
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const far = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, far !== 2 && far !== 4);
      }
    }
  }
  // The small marks of a larger code, wherever a corner mark isn't.
  const places = alignments(version);
  const last = places.length - 1;
  places.forEach((cx, i) => places.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  // Which version it is, twice, from the seventh on: the number and what mends it.
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const said = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, (said >>> i) & 1);
      set(b, a, (said >>> i) & 1);
    }
  }
  /** The level and the pattern, twice, around the corner marks: five bits and ten that mend them. */
  const sayFormat = (pattern: number, into: Uint8Array): void => {
    const word = (LEVEL_BITS[level] << 3) | pattern;
    let rest = word;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const said = ((word << 10) | rest) ^ 0x5412;
    const bit = (i: number): number => (said >>> i) & 1;
    const mark = (x: number, y: number, on: number): void => {
      into[y * size + x] = on;
      fixed[y * size + x] = 1;
    };
    for (let i = 0; i <= 5; i++) mark(8, i, bit(i));
    mark(8, 7, bit(6));
    mark(8, 8, bit(7));
    mark(7, 8, bit(8));
    for (let i = 9; i < 15; i++) mark(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) mark(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) mark(8, size - 15 + i, bit(i));
    // One square next to them is dark in every code.
    mark(8, size - 8, 1);
  };
  sayFormat(0, dark);

  // The text with its correction: up and down in columns of two from the right, around everything drawn so far.
  let next = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        if (fixed[y * size + x] || next >= all.length * 8) continue;
        dark[y * size + x] = (all[next >>> 3]! >>> (7 - (next & 7))) & 1;
        next++;
      }
    }
  }

  const drawn = (pattern: number): Uint8Array => {
    const turned = MASKS[pattern]!;
    const out = dark.slice();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y * size + x] && turned(x, y)) out[y * size + x]! ^= 1;
    sayFormat(pattern, out);
    return out;
  };
  if (mask !== undefined) {
    if (!Number.isInteger(mask) || mask < 0 || mask > 7) throw new RangeError("No such pattern");
    return { version, size, mask, dark: drawn(mask) };
  }
  let best: Qr | null = null;
  let least = Infinity;
  for (let pattern = 0; pattern < 8; pattern++) {
    const one = drawn(pattern);
    const points = trouble(size, one);
    if (points < least) {
      least = points;
      best = { version, size, mask: pattern, dark: one };
    }
  }
  return best!;
}

/**
 * The dark squares as the `d` of an SVG path, a unit a square, with
 * `margin` empty ones around: the picture is `size + 2 * margin` wide and
 * high. Squares that stand in a row are one stroke of it.
 */
export function qrPath({ size, dark }: Pick<Qr, "size" | "dark">, margin: number = QR_MARGIN): string {
  let d = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!dark[y * size + x]) continue;
      let end = x;
      while (end + 1 < size && dark[y * size + end + 1]) end++;
      d += `M${x + margin} ${y + margin}h${end - x + 1}v1h${x - end - 1}z`;
      x = end;
    }
  }
  return d;
}
