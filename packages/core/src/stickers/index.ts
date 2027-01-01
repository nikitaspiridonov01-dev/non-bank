// Stickers with a cat of one's own on them, for Telegram.
//
// Every user of the app has a cat (cat.ts), and the stickers are about
// money between friends: "I paid", "let's split it", "pay me back". They are
// drawn once (miniapp/scripts/stickers.mjs) with a cat that has no colors
// yet: each pixel has a number, and a number means "the fur" or "the
// collar" as well as "orange". A cat's own stickers are those pictures with
// its own colors put against the numbers, which costs next to nothing: the
// pixels are not touched, and not packed again.

import { pixelCat } from "../cat.ts";
import { SIGNATURE, chunk } from "../card/png.ts";
import { fromBase64 } from "../chains/bytes.ts";
import { STICKERS } from "./data.ts";
import { CAT_PARTS, type CatLook, type CatPartName, type StickerData, catKind, catPaints, lookOf } from "./look.ts";

export { type CatLook, type CatPartName, type StickerData, catKind, catPaints, catParts, lookOf, mixed } from "./look.ts";

/** Telegram wants one side of a sticker to be exactly this (core.telegram.org/stickers). */
export const STICKER_SIDE = 512;

export interface Sticker {
  name: string;
  emoji: readonly string[];
  /** The picture as a PNG file, 512 by 512. */
  png: Uint8Array<ArrayBuffer>;
}

/** How many there are in a set, and what they are called. */
export const STICKER_NAMES: readonly string[] = STICKERS.map(({ name }) => name);

/** The stickers of the cat with this id: "u123" for a user. */
export function catStickers(id: string): Sticker[] {
  const look = lookOf(pixelCat(id));
  return STICKERS.map((sticker) => ({ name: sticker.name, emoji: sticker.emoji, png: stickerPng(sticker, look) }));
}

/** One sticker with the colors of one cat. */
export function stickerPng({ colors, rows, size }: StickerData, look: CatLook): Uint8Array<ArrayBuffer> {
  const own: Readonly<Record<string, string>> = { ...look, ...catPaints(look) } as unknown as Record<string, string>;
  const kind = catKind(look);
  const palette = new Uint8Array(colors.length * 3);
  const seen = new Uint8Array(colors.length);
  colors.forEach((entry, at) => {
    const name = entry.includes("|") ? entry.split("|")[kind]! : entry;
    // A part of the cat has its color as "#rrggbb"; anything else is written out.
    const color = Object.hasOwn(own, name) ? own[name]!.slice(1) : name;
    if (color === "") return;
    const value = Number.parseInt(color.padEnd(8, "f"), 16);
    palette.set([value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255], at * 3);
    seen[at] = value & 255;
  });
  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, STICKER_SIDE);
  view.setUint32(4, STICKER_SIDE);
  // Eight bits a pixel, each the number of a color.
  head.set([8, 3, 0, 0, 0], 8);
  const packed = fromBase64(rows);
  if (!packed) throw new Error("A sticker that can't be read");
  const parts = [chunk("IHDR", head), chunk("PLTE", palette), chunk("tRNS", seen), chunk("IDAT", packed.subarray(0, size)), chunk("IEND", new Uint8Array())];
  const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, SIGNATURE.length));
  file.set(SIGNATURE);
  let at = SIGNATURE.length;
  for (const part of parts) { file.set(part, at); at += part.length; }
  return file;
}

/** The parts a cat has a color for: what a sticker's colors may name. */
export const STICKER_PARTS: readonly string[] = [...CAT_PARTS, "shut", "blush"] satisfies readonly (CatPartName | "shut" | "blush")[];
