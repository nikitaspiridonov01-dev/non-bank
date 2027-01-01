// A picture as a PNG file.
//
// It is packed here and not by what the host has for that: this way the
// same bytes come out everywhere, at once and without waiting, and faster.
// Most rows of such a picture are the same as the row above, and it is
// known where: a packer that has to find that out goes over every byte.

import { STRETCH, type Sheet } from "./sheet.ts";

export function png(sheet: Sheet): Uint8Array {
  const { wide, high, colors } = sheet;
  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, wide);
  view.setUint32(4, high);
  // Eight bits a pixel, each the number of a color.
  head.set([8, 3, 0, 0, 0], 8);
  const palette = new Uint8Array(colors.length * 3);
  colors.forEach((color, at) => palette.set([color >> 16, (color >> 8) & 255, color & 255], at * 3));
  const parts = [chunk("IHDR", head), chunk("PLTE", palette), chunk("IDAT", packed(sheet)), chunk("IEND", new Uint8Array())];
  const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, SIGNATURE.length));
  file.set(SIGNATURE);
  let at = SIGNATURE.length;
  for (const part of parts) { file.set(part, at); at += part.length; }
  return file;
}

/** What every PNG file begins with. */
export const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/** One part of a PNG file: how long it is, its name, what is in it, and the sum of that. */
export function chunk(name: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(data.length + 8, crc(out.subarray(4, data.length + 8)));
  return out;
}

let table: Uint32Array | null = null;
function crc(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let value = i;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      table[i] = value;
    }
  }
  let sum = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) sum = table[(sum ^ bytes[i]!) & 255]! ^ (sum >>> 8);
  return (sum ^ 0xffffffff) >>> 0;
}

/** As far as one copy goes, and as little as is worth one. */
const LONGEST = 258;
const SHORTEST = 3;

/**
 * The rows as "deflate" has them (RFC 1951, one block with its fixed
 * codes), in the wrapping of zlib. Each row begins with a nought: it is
 * written as it is, and not as what it differs by from the one above.
 *
 * A stretch that is the same as in the row above, or one color for a while,
 * is a copy of what was there; the rest is written out.
 *
 * All of it is one loop with plain numbers in it, for the same reason as
 * the filling of letters: see letters.ts.
 */
function packed({ pixels, wide, high, differs, stretches }: Sheet): Uint8Array {
  const row = wide + 1;
  const out = new Writer(row * 24);
  out.bits(0x0178, 16);
  out.bits(0b011, 3);
  const above = distance(row);
  const before = distance(1);
  // The two sums zlib ends with. A row adds what its pixels add up to, and that again for each pixel after it: of a row that
  // is nearly the one above it is known already.
  let low = 1;
  let up = 0;
  let sum = 0;
  let slope = 0;
  /** So many bytes are the same as in the row above, up to here. */
  let same = 0;
  /** Writes them, up to this place among all the bytes. */
  const again = (end: number) => {
    if (same >= SHORTEST) out.copy(same, above);
    // Too few for a copy.
    else for (let i = end - same; i < end; i += 1) out.literal(i % row === 0 ? 0 : pixels[Math.floor(i / row) * wide + (i % row) - 1]!);
    same = 0;
  };
  for (let y = 0; y < high; y += 1) {
    const line = y * wide;
    const marks = y * stretches;
    if (y === 0) out.literal(0);
    else same += 1;
    for (let x = 0; x < wide;) {
      if (differs[marks + (x >> STRETCH)] === 0) {
        const next = Math.min(wide, ((x >> STRETCH) + 1) << STRETCH);
        same += next - x;
        x = next;
        continue;
      }
      const value = pixels[line + x]!;
      if (y > 0 && value === pixels[line + x - wide]) { same += 1; x += 1; continue; }
      if (same > 0) again(y * row + 1 + x);
      const first = x;
      while (x < wide && pixels[line + x] === value) {
        const more = y === 0 ? value : value - pixels[line + x - wide]!;
        sum += more;
        slope += more * (wide - x);
        x += 1;
      }
      const count = x - first;
      if (count >= SHORTEST && first > 0 && pixels[line + first - 1] === value) out.copy(count, before);
      else if (count > SHORTEST) { out.literal(value); out.copy(count - 1, before); }
      else for (let i = 0; i < count; i += 1) out.literal(value);
    }
    up = (up + row * low + slope) % 65521;
    low = (low + sum) % 65521;
  }
  again(high * row);
  out.bits(0, 7);
  return out.end(up, low);
}

class Writer {
  #bytes: Uint8Array;
  #at = 0;
  #hold = 0;
  #held = 0;

  constructor(size: number) { this.#bytes = new Uint8Array(size); }

  /** Up to sixteen of them, the lowest first. */
  bits(value: number, count: number): void {
    let hold = this.#hold | (value << this.#held);
    let held = this.#held + count;
    if (held >= 8) {
      if (this.#at + 4 > this.#bytes.length) { const wider = new Uint8Array(this.#bytes.length * 2); wider.set(this.#bytes); this.#bytes = wider; }
      while (held >= 8) { this.#bytes[this.#at++] = hold & 255; hold >>>= 8; held -= 8; }
    }
    this.#hold = hold;
    this.#held = held;
  }

  literal(value: number): void { this.bits(LITERALS[value]!, value < 144 ? 8 : 9); }

  /** As many bytes as there were so far back. At least three of them. */
  copy(length: number, back: Distance): void {
    while (length > 0) {
      // What is left over has to be long enough for a copy as well.
      const now = length <= LONGEST ? length : length < LONGEST + SHORTEST ? LONGEST - SHORTEST : LONGEST;
      const { code, count, more, extra } = LENGTHS[now]!;
      this.bits(code, count);
      if (extra > 0) this.bits(more, extra);
      this.bits(back.code, 5);
      if (back.extra > 0) this.bits(back.more, back.extra);
      length -= now;
    }
  }

  end(up: number, low: number): Uint8Array {
    if (this.#held > 0) this.bits(0, 8 - this.#held);
    const all = new Uint8Array(this.#at + 4);
    all.set(this.#bytes.subarray(0, this.#at));
    all.set([up >> 8, up & 255, low >> 8, low & 255], this.#at);
    return all;
  }
}

/** Codes are read from their highest bit, and everything else from its lowest. */
function turned(value: number, count: number): number {
  let out = 0;
  for (let i = 0; i < count; i += 1) out |= ((value >> i) & 1) << (count - 1 - i);
  return out;
}

const LITERALS = Uint16Array.from({ length: 256 }, (_, value) => (value < 144 ? turned(0x30 + value, 8) : turned(0x190 + value - 144, 9)));

interface Length { code: number; count: number; more: number; extra: number }
/** By a length, how it is said: a code, and more bits for the exact one. */
const LENGTHS: Length[] = [];
{
  let from = SHORTEST;
  for (let code = 257; code <= 284; code += 1) {
    const extra = code < 265 ? 0 : Math.floor((code - 261) / 4);
    for (let more = 0; more < 1 << extra; more += 1) {
      LENGTHS[from + more] = { code: code < 280 ? turned(code - 256, 7) : turned(0xc0 + code - 280, 8), count: code < 280 ? 7 : 8, more, extra };
    }
    from += 1 << extra;
  }
  LENGTHS[LONGEST] = { code: turned(0xc0 + 285 - 280, 8), count: 8, more: 0, extra: 0 };
}

interface Distance { code: number; more: number; extra: number }
function distance(back: number): Distance {
  let from = 1;
  for (let code = 0; code < 30; code += 1) {
    const extra = code < 4 ? 0 : Math.floor(code / 2) - 1;
    if (back < from + (1 << extra)) return { code: turned(code, 5), more: back - from, extra };
    from += 1 << extra;
  }
  throw new RangeError("distance");
}
