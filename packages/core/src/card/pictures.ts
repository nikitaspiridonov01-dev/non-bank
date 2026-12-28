// Emoji as pixel pictures, ready made (pictures.data.ts tells how), for
// where there is no phone to draw them.

import { CELLS, type Color, type Squares, withRim } from "../pixelart.ts";
import { PICTURES } from "./pictures.data.ts";
import type { Ink } from "./sheet.ts";

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const COLORS = 6;
/** The tones a hand or a face can have. */
const TONES = /[\u{1F3FB}-\u{1F3FF}]/gu;

/** The squares of an emoji with the rim around them, or null for what is no emoji, or newer than the pictures. */
export function pictureOf(emoji: string): (Ink | null)[][] | null {
  const plain = emoji.replaceAll("\uFE0F", "");
  const squares = find(plain) ?? find(plain.replace(TONES, ""));
  return squares && rimmed(squares);
}

/** The squares of a picture with its rim, as the colors a picture is drawn with. */
export function rimmed(squares: Squares): (Ink | null)[][] {
  return withRim(squares).map((row) => row.map((color) => color && color.reduce((sum, part) => sum * 256 + Math.round(part), 0)));
}

function find(emoji: string): Squares | null {
  const start = emoji === "" ? -1 : PICTURES.indexOf(`\n${emoji}\t`);
  if (start < 0) return null;
  let at = start + emoji.length + 2;
  const digit = () => DIGITS.indexOf(PICTURES[at++]!);
  const colors = Array.from({ length: COLORS }, (): Color => {
    let value = 0;
    for (let i = 0; i < 4; i += 1) value = value * 64 + digit();
    return [value >> 16, (value >> 8) & 255, value & 255];
  });
  const cells: (Color | null)[] = [];
  while (cells.length < CELLS * CELLS) {
    const two = digit();
    for (const one of [Math.floor(two / 7), two % 7]) cells.push(one === 0 ? null : colors[one - 1]!);
  }
  return Array.from({ length: CELLS }, (_, row) => cells.slice(row * CELLS, (row + 1) * CELLS));
}
