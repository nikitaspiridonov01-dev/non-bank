// A cat as stickers need it: not squares of colors, but which part of the
// cat each square is, and what color that part has with this one.

import { type Cat, CAT_SIZE } from "../cat.ts";

/** The parts of a cat that have a color of their own. `side`: next to an eye, where wide eyes are. */
export type CatPartName = "fur" | "dark" | "nose" | "belly" | "collar" | "spot" | "ear" | "eye" | "side";

export const CAT_PARTS: readonly CatPartName[] = ["fur", "dark", "nose", "belly", "collar", "spot", "ear", "eye", "side"];

/** What one cat differs by from another: the colors of its parts ("#rrggbb"), and how long its whiskers are. */
export interface CatLook extends Record<CatPartName, string> {
  longWhiskers: boolean;
}

/** One sticker before it is anybody's: see stickers.mjs, which writes them. */
export interface StickerData {
  name: string;
  /** What it is found by among stickers, and sent instead of. */
  emoji: readonly string[];
  /**
   * The colors its pixels are numbered with: "rrggbb", "rrggbbaa", nothing
   * for what is seen through, or the name of what the cat has its own
   * color for. Two of them with a stroke between: one for each kind of
   * cat, see `catKind`.
   */
  colors: readonly string[];
  /** The rows of pixels as a PNG file keeps them, packed, in base64; and how many bytes of that are theirs. */
  rows: string;
  size: number;
}

/**
 * Which part of a cat each of its squares is: the squares `pixelCat` draws
 * (cat.ts), in the same order, so that what is put last is what stays.
 */
export function catParts(tailRight: boolean, longWhiskers: boolean): (CatPartName | null)[][] {
  const grid = Array.from({ length: CAT_SIZE }, () => new Array<CatPartName | null>(CAT_SIZE).fill(null));
  const put = (row: number, columns: readonly number[], part: CatPartName) => {
    for (const column of columns) grid[row]![column] = part;
  };
  const torso = [2, 3, 4, 5, 6, 7];
  put(0, [2, 3, 6, 7], "fur");
  put(1, [3, 6], "fur");
  put(1, [2, 7], "ear");
  for (const row of [2, 3, 4, 6, 7]) put(row, torso, "fur");
  put(3, [3, 6], "eye");
  put(3, [2, 7], "side");
  put(2, [4], "spot");
  put(4, [4, 5], "nose");
  put(6, [4, 5], "belly");
  put(7, [3, 4, 5, 6], "belly");
  put(5, torso, "collar");
  put(8, [3, 4, 5, 6], "fur");
  const tail = tailRight ? [8, 8, 9, 9] : [1, 1, 0, 0];
  put(6, [tail[0]!], "fur");
  put(7, [tail[1]!, tail[2]!], "fur");
  put(8, [tail[3]!], "fur");
  put(4, longWhiskers ? [0, 1, 8, 9] : [1, 8], "dark");
  return grid;
}

/** The look of a cat, read off its squares. */
export function lookOf({ grid, fur }: Cat): CatLook {
  const at = (row: number, column: number) => grid[row]![column]?.color ?? fur;
  return {
    fur,
    dark: at(4, 1),
    nose: at(4, 4),
    belly: at(6, 4),
    collar: at(5, 2),
    spot: at(2, 4),
    ear: at(1, 2),
    eye: at(3, 3),
    side: at(3, 2),
    longWhiskers: grid[4]![0] !== null,
  };
}

/**
 * Cats differ in outline by their whiskers, so there are two kinds of them:
 * a sticker has its pixels numbered for both at once.
 *
 * A tail can be on either side as well, but not with anyone from Telegram:
 * where it is comes out of the letters of an id, and in one that isn't three
 * words ("u123", and a friend added by hand as well) each letter counts
 * twice, which leaves nothing to tell two ids apart by. Such a cat has its
 * tail on the left, and so has every cat on a sticker: those of the iPhone
 * app, which may have it on the right, get no stickers.
 */
export const catKind = ({ longWhiskers }: Pick<CatLook, "longWhiskers">): number => (longWhiskers ? 1 : 0);

/** One color on the way to another: "#rrggbb", and how far from the first, 0 to 1. */
export function mixed(from: string, to: string, far: number): string {
  const [a, b] = [from, to].map((color) => [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)));
  return `#${a!.map((value, at) => Math.round(value + (b![at]! - value) * far).toString(16).padStart(2, "0")).join("")}`;
}

/** What a sticker paints on a cat that the cat hasn't got by itself: the line of an eye that is shut, and a blush. */
export const catPaints = ({ fur }: Pick<CatLook, "fur">): { shut: string; blush: string } => ({ shut: mixed(fur, "#1b1030", 0.6), blush: mixed(fur, "#ff7fa5", 0.75) });
