// Words on a picture, in the app's own letters (letters.data.ts tells what
// they are kept as). A letter is looked up when it is needed, laid out next
// to the one before it, and filled in by how much of each pixel it covers.

import { SUM_LETTERS, TEXT_LETTERS } from "./letters.data.ts";
import type { Ink, Sheet } from "./sheet.ts";

/** The letters of names and titles, and the bolder ones of amounts: figures, signs of currencies and the capitals of their codes. */
export type Face = "text" | "sum";

interface Letter {
  /** How far the next one is. */
  wide: number;
  /** Outlines: x, y and whether the line passes through the point or only bends towards it, three numbers for each. */
  outlines: number[][];
  /** The room they take. */
  box: { left: number; right: number; top: number; bottom: number };
}

/** So many of the units the letters are kept in are as high as the letters are said to be. */
const UNITS = 500;
const DATA: Record<Face, string> = { text: TEXT_LETTERS, sum: SUM_LETTERS };
const known: Record<Face, Map<string, Letter | null>> = { text: new Map(), sum: new Map() };

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VALUES = new Uint8Array(128);
[...DIGITS].forEach((digit, value) => { VALUES[digit.charCodeAt(0)] = value; });

/** Numbers one after another, as source maps write them. */
class Reader {
  at: number;
  readonly text: string;
  constructor(text: string, at: number) { this.text = text; this.at = at; }
  number(): number {
    let [value, shift] = [0, 0];
    for (;;) {
      const digit = VALUES[this.text.charCodeAt(this.at++)]!;
      value |= (digit & 31) << shift;
      shift += 5;
      if (digit < 32) return value & 1 ? -(value >> 1) : value >> 1;
    }
  }
}

function letter(face: Face, char: string): Letter | null {
  const before = known[face].get(char);
  if (before !== undefined) return before;
  const start = DATA[face].indexOf(`\n${char}`);
  let made: Letter | null = null;
  if (start >= 0) {
    const from = new Reader(DATA[face], start + 1 + char.length);
    made = { wide: from.number(), outlines: [], box: { left: 0, right: 0, top: 0, bottom: 0 } };
    let count = from.number();
    if (count === 0) {
      // Made of others: an accent and the letter it is on.
      for (count = from.number(); count > 0; count -= 1) {
        const part = letter(face, from.text[from.at++]!);
        const [right, up] = [from.number(), from.number()];
        for (const outline of part?.outlines ?? []) made.outlines.push(outline.map((value, i) => (i % 3 === 0 ? value + right : i % 3 === 1 ? value + up : value)));
      }
    } else {
      let [x, y] = [0, 0];
      for (; count > 0; count -= 1) {
        const outline: number[] = [];
        for (let points = from.number(); points > 0; points -= 1) {
          const across = from.number();
          x += across >> 1;
          y += from.number();
          outline.push(x, y, across & 1);
        }
        made.outlines.push(outline);
      }
    }
    const [across, up] = [0, 1].map((side) => made!.outlines.flatMap((outline) => outline.filter((_, i) => i % 3 === side)));
    if (across!.length > 0) made.box = { left: Math.min(...across!), right: Math.max(...across!), top: Math.max(...up!), bottom: Math.min(...up!) };
  }
  known[face].set(char, made);
  return made;
}

const pairs: Record<Face, Map<string, { value: number; before: string }[]>> = { text: new Map(), sum: new Map() };

/** How much closer or further apart two letters stand than others do. */
function kern(face: Face, first: string, second: string): number {
  let rows = pairs[face].get(first);
  if (!rows) {
    const data = DATA[face];
    const start = data.indexOf(`\n\t${first}`);
    const line = start < 0 ? "" : data.slice(start + 2 + first.length, data.indexOf("\n", start + 1));
    rows = line.split("\t").filter(Boolean).map((row) => {
      const from = new Reader(row, 0);
      return { value: from.number(), before: row.slice(from.at) };
    });
    pairs[face].set(first, rows);
  }
  return rows.find(({ before }) => before.includes(second))?.value ?? 0;
}

/** Whether every letter of a text can be written. */
export const writable = (text: string, face: Face = "text"): boolean => [...text].every((char) => letter(face, char) !== null);

/** What can be written of a text a person has typed: without emoji and without letters the app's font doesn't have. */
export function written(text: string): string {
  return [...text.normalize("NFC").replace(/\s+/g, " ")].filter((char) => letter("text", char) !== null).join("").replace(/ {2,}/g, " ").trim();
}

export function width(text: string, size: number, face: Face = "text"): number {
  let sum = 0;
  let last = "";
  for (const char of text) {
    sum += (letter(face, char)?.wide ?? 0) + (last === "" ? 0 : kern(face, last, char));
    last = char;
  }
  return (sum * size) / UNITS;
}

/** The text as it fits into `room`: at the largest size it can have, and at the smallest without its end. */
export function fitted(text: string, room: number, most: number, least: number, face: Face = "text"): { text: string; size: number } {
  const size = Math.min(most, Math.floor((most * room) / Math.max(1, width(text, most, face))));
  if (size >= least) return { text, size };
  const chars = [...text];
  // As long as it may be, or a little longer: letters differ in width.
  let end = Math.min(chars.length, Math.ceil((chars.length * room) / width(text, least, face)) + 4);
  while (end > 1 && width(`${chars.slice(0, end).join("").trimEnd()}…`, least, face) > room) end -= 1;
  return { text: `${chars.slice(0, end).join("").trimEnd()}…`, size: least };
}

/*
 * What follows runs a million times for a picture, and mostly in a server that has only just started, where nothing is
 * compiled yet and a pair of values taken apart costs as much as twenty additions. So it is written out plainly.
 */

/** Writes a text with its line at `y`, from `x` on, around it or up to it. Gives its width. */
export function write(
  sheet: Sheet, text: string, x: number, y: number, size: number, ink: Ink, { face = "text", at = "left" }: { face?: Face; at?: "left" | "middle" | "right" } = {},
): number {
  const wide = width(text, size, face);
  const scale = size / UNITS;
  let pen = at === "left" ? x : at === "middle" ? x - wide / 2 : x - wide;
  let last = "";
  for (const char of text) {
    const one = letter(face, char);
    if (last !== "") pen += kern(face, last, char) * scale;
    last = char;
    if (!one) continue;
    if (one.outlines.length > 0) fill(sheet, one, pen, y, scale, ink);
    pen += one.wide * scale;
  }
  return wide;
}

/** A letter in ink: how much of each pixel its outlines take, row by row. */
function fill(sheet: Sheet, { outlines, box }: Letter, x: number, y: number, scale: number, ink: Ink): void {
  const left = Math.floor(x + box.left * scale);
  const top = Math.floor(y - box.top * scale);
  const wide = Math.ceil(x + box.right * scale) - left + 2;
  const high = Math.ceil(y - box.bottom * scale) - top + 1;
  if (cover.length < wide * high) cover = new Float32Array(wide * high * 2);
  else cover.fill(0, 0, wide * high);
  for (const outline of outlines) trace(wide, high, outline, x - left, y - top, scale);
  sheet.stain(cover, left, top, wide, high, ink);
}

/**
 * The letter being filled: for each pixel, by how much the ink to the right
 * of it changes there. Added up from the left of a row, it is how much of
 * a pixel is covered.
 */
let cover = new Float32Array(24_000);

/** One closed line of a letter. Between two points it only bends towards there is one in the middle that it passes through. */
function trace(wide: number, high: number, outline: readonly number[], x: number, y: number, scale: number): void {
  const count = outline.length / 3;
  let first = 0;
  while (first < count && outline[first * 3 + 2] === 0) first += 1;
  // None of them is on the line: it begins between two.
  const loose = first === count;
  if (loose) first = 0;
  let fromX = x + outline[first * 3]! * scale;
  let fromY = y - outline[first * 3 + 1]! * scale;
  if (loose) {
    fromX = (fromX + x + outline[(count - 1) * 3]! * scale) / 2;
    fromY = (fromY + y - outline[(count - 1) * 3 + 1]! * scale) / 2;
  }
  const startX = fromX;
  const startY = fromY;
  let bending = false;
  let bendX = 0;
  let bendY = 0;
  for (let i = loose ? 0 : 1; i <= count; i += 1) {
    const at = i === count ? -1 : ((first + i) % count) * 3;
    const nextX = at < 0 ? startX : x + outline[at]! * scale;
    const nextY = at < 0 ? startY : y - outline[at + 1]! * scale;
    const through = at < 0 || outline[at + 2] === 1;
    if (bending) {
      const toX = through ? nextX : (bendX + nextX) / 2;
      const toY = through ? nextY : (bendY + nextY) / 2;
      curve(wide, high, fromX, fromY, bendX, bendY, toX, toY);
      fromX = toX;
      fromY = toY;
    } else if (through) {
      edge(wide, high, fromX, fromY, nextX, nextY);
      fromX = nextX;
      fromY = nextY;
    }
    bending = !through;
    bendX = nextX;
    bendY = nextY;
  }
}

/** A curve as a few straight lines: the more it bends, the more of them. */
function curve(wide: number, high: number, fromX: number, fromY: number, bendX: number, bendY: number, toX: number, toY: number): void {
  const bend = Math.abs(fromX - 2 * bendX + toX) + Math.abs(fromY - 2 * bendY + toY);
  const steps = bend < 1.2 ? 1 : bend < 5 ? 2 : bend < 12 ? 3 : bend < 24 ? 4 : 6;
  let lastX = fromX;
  let lastY = fromY;
  for (let step = 1; step < steps; step += 1) {
    const t = step / steps;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    const nextX = a * fromX + b * bendX + c * toX;
    const nextY = a * fromY + b * bendY + c * toY;
    edge(wide, high, lastX, lastY, nextX, nextY);
    lastX = nextX;
    lastY = nextY;
  }
  edge(wide, high, lastX, lastY, toX, toY);
}

/** A straight piece of a line. For each row it goes through, how much of what is to the right of it changes hands there. */
function edge(wide: number, high: number, x0: number, y0: number, x1: number, y1: number): void {
  if (y0 === y1) return;
  const down = y0 < y1;
  const topX = down ? x0 : x1;
  const topY = down ? y0 : y1;
  const footX = down ? x1 : x0;
  const footY = down ? y1 : y0;
  const slope = (footX - topX) / (footY - topY);
  const end = Math.min(high, Math.ceil(footY));
  let x = topX;
  for (let row = Math.floor(topY); row < end; row += 1) {
    const part = (row + 1 < footY ? row + 1 : footY) - (row > topY ? row : topY);
    const next = x + slope * part;
    const amount = down ? part : -part;
    const left = x < next ? x : next;
    const right = x < next ? next : x;
    const from = Math.floor(left);
    const to = Math.ceil(right);
    const at = row * wide + from;
    if (to <= from + 1) {
      const middle = (left + right) / 2 - from;
      cover[at]! += amount * (1 - middle);
      cover[at + 1]! += amount * middle;
    } else {
      const each = 1 / (right - left);
      const head = 1 - (left - from);
      const tail = right - to + 1;
      const first = 0.5 * each * head * head;
      const last = 0.5 * each * tail * tail;
      cover[at]! += amount * first;
      if (to === from + 2) cover[at + 1]! += amount * (1 - first - last);
      else {
        const second = each * (head + 0.5);
        cover[at + 1]! += amount * (second - first);
        const each1 = amount * each;
        const stop = row * wide + to - 1;
        for (let i = at + 2; i < stop; i += 1) cover[i]! += each1;
        cover[stop]! += amount * (1 - (second + (to - from - 3) * each) - last);
      }
      cover[row * wide + to]! += amount * last;
    }
    x = next;
  }
}
