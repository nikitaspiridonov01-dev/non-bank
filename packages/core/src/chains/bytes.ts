// Bytes the way the chains write them: the hash and the alphabets that
// addresses are spelled in, and the sums that tell a mistyped one.

const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

/** The first primes, as many as asked for. */
function primes(count: number): number[] {
  const out: number[] = [];
  for (let n = 2; out.length < count; n++) if (out.every((p) => n % p !== 0)) out.push(n);
  return out;
}

/** The first 32 bits after the point. A double holds them exactly for numbers this small. */
const fraction = (x: number) => Math.floor((x - Math.floor(x)) * 0x1_0000_0000);
/** SHA-256 is given its constants as roots of primes: written out, sixty-four numbers would only be sixty-four places for a typo. */
const K = Uint32Array.from(primes(64), (p) => fraction(Math.cbrt(p)));
const H = Uint32Array.from(primes(8), (p) => fraction(Math.sqrt(p)));

export function sha256(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const padded = new Uint8Array((((data.length + 8) >> 6) + 1) << 6);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(data.length / 0x2000_0000));
  view.setUint32(padded.length - 4, (data.length << 3) >>> 0);
  const h = H.slice();
  const w = new Uint32Array(64);
  for (let at = 0; at < padded.length; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!;
      const b = w[i - 2]!;
      w[i] = w[i - 16]! + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7]! + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10));
    }
    let [a, b, c, d, e, f, g, last] = h as unknown as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const one = (last + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
      const two = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      last = g; g = f; f = e; e = (d + one) | 0;
      d = c; c = b; b = a; a = (one + two) | 0;
    }
    [a, b, c, d, e, f, g, last].forEach((value, i) => { h[i] = h[i]! + value; });
  }
  const out = new Uint8Array(32);
  h.forEach((value, i) => new DataView(out.buffer).setUint32(i * 4, value));
  return out;
}

const HEX = "0123456789abcdef";

export function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += HEX[byte >> 4]! + HEX[byte & 15]!;
  return out;
}

/** Null for what isn't hex, or is half a byte. */
export function fromHex(text: string): Uint8Array<ArrayBuffer> | null {
  if (text.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(text)) return null;
  const out = new Uint8Array(text.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** As many letters as together are still an exact number. */
const AT_ONCE = 9;

/**
 * Null when a character isn't of the alphabet. The letters go into the one
 * big number nine at a time, and it comes out as hex: letter by letter and
 * byte by byte this took ten times as long, and the server reads a page of
 * notes on Solana this way in one go.
 */
export function fromBase58(text: string): Uint8Array<ArrayBuffer> | null {
  let value = 0n;
  for (let i = 0; i < text.length; i += AT_ONCE) {
    const letters = text.slice(i, i + AT_ONCE);
    let some = 0;
    for (const letter of letters) {
      const digit = BASE58.indexOf(letter);
      if (digit < 0) return null;
      some = some * 58 + digit;
    }
    value = value * 58n ** BigInt(letters.length) + BigInt(some);
  }
  const hex = value === 0n ? "" : value.toString(16);
  const bytes = fromHex(hex.length % 2 === 0 ? hex : `0${hex}`)!;
  // Every leading "1" is a zero byte, which the number itself can't keep.
  let zeros = 0;
  while (text[zeros] === "1") zeros += 1;
  const out = new Uint8Array(zeros + bytes.length);
  out.set(bytes, zeros);
  return out;
}

export function toBase58(bytes: Uint8Array): string {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  let out = "";
  for (; value > 0n; value /= 58n) out = BASE58[Number(value % 58n)]! + out;
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) out = "1" + out;
  return out;
}

const checksum = (payload: Uint8Array) => sha256(sha256(payload)).subarray(0, 4);

/** What a base58check string carries, its version byte first. Null when its last four bytes don't follow from the rest. */
export function fromBase58Check(text: string): Uint8Array<ArrayBuffer> | null {
  const bytes = fromBase58(text);
  if (!bytes || bytes.length < 5) return null;
  const payload = bytes.slice(0, -4);
  return checksum(payload).every((byte, i) => byte === bytes[payload.length + i]) ? payload : null;
}

export function toBase58Check(payload: Uint8Array): string {
  const out = new Uint8Array(payload.length + 4);
  out.set(payload);
  out.set(checksum(payload), payload.length);
  return toBase58(out);
}

const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32_SPREAD = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
/** What the sum of a valid address comes to: in the first spelling (BIP 173), and in the one that followed it (BIP 350). */
const BECH32_FIRST = 1;
const BECH32_LATER = 0x2bc830a3;

/**
 * A segwit address taken apart: what stands before the "1", the version of
 * its program, and how many five-bit letters the program takes. Null when
 * the sum is off, the case is mixed, or the spelling is not the one its
 * version is written in.
 */
export function fromBech32(text: string): { prefix: string; version: number; letters: number } | null {
  if (text !== text.toLowerCase() && text !== text.toUpperCase()) return null;
  const lower = text.toLowerCase();
  const split = lower.lastIndexOf("1");
  if (split < 1 || lower.length - split < 8 || lower.length > 90) return null;
  const prefix = lower.slice(0, split);
  const data: number[] = [];
  for (const letter of lower.slice(split + 1)) {
    const value = BECH32.indexOf(letter);
    if (value < 0) return null;
    data.push(value);
  }
  let sum = 1;
  for (const value of [...[...prefix].map((c) => c.charCodeAt(0) >> 5), 0, ...[...prefix].map((c) => c.charCodeAt(0) & 31), ...data]) {
    const top = sum >>> 25;
    sum = ((sum & 0x1ffffff) << 5) ^ value;
    BECH32_SPREAD.forEach((spread, i) => { if ((top >>> i) & 1) sum ^= spread; });
  }
  const version = data[0]!;
  if (version > 16 || sum >>> 0 !== (version === 0 ? BECH32_FIRST : BECH32_LATER)) return null;
  return { prefix, version, letters: data.length - 7 };
}

/** CRC-16 as TON sums its addresses (XMODEM). */
export function crc16(bytes: Uint8Array): number {
  let sum = 0;
  for (const byte of bytes) {
    sum ^= byte << 8;
    for (let i = 0; i < 8; i++) sum = sum & 0x8000 ? ((sum << 1) ^ 0x1021) & 0xffff : (sum << 1) & 0xffff;
  }
  return sum;
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** Either spelling of base64, the one for links too. Whole groups of four letters only: null for anything else. */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  if (text.length % 4 !== 0) return null;
  const out = new Uint8Array((text.length / 4) * 3);
  for (let i = 0; i < text.length; i += 4) {
    let group = 0;
    for (const letter of text.slice(i, i + 4)) {
      const value = letter === "+" || letter === "-" ? 62 : letter === "/" || letter === "_" ? 63 : BASE64.indexOf(letter);
      if (value < 0) return null;
      group = (group << 6) | value;
    }
    out.set([group >> 16, (group >> 8) & 255, group & 255], (i / 4) * 3);
  }
  return out;
}

/** The spelling for links. For whole groups of three bytes, which is all an address is. */
export function toBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i + 2 < bytes.length; i += 3) {
    const group = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    for (const shift of [18, 12, 6, 0]) out += `${BASE64}-_`[(group >> shift) & 63]!;
  }
  return out;
}
