// Pictures drawn by hand, for the few emoji that don't survive being made
// into squares: where every phone draws thin lines, fourteen squares
// across leave a smudge.

import { type PixelArt, type Squares, handDrawn, handSquares } from "./pixelart.ts";

type Drawing = readonly [rows: readonly string[], colors: Readonly<Record<string, string>>];

/** A shopping cart is wire and air. Drawn as what it is known by: a handle, a basket of bars, two wheels. */
const CART: Drawing = [[
  "..............",
  "RRR...........",
  "..R...........",
  "..RBBBBBBBBBBB",
  "..RBLBLBLBLBLB",
  "...BBBBBBBBBBB",
  "...BLBLBLBLBB.",
  "...BBBBBBBBBB.",
  "....BBBBBBBB..",
  "....R.........",
  "....RRRRRRRRR.",
  "..............",
  "....WW...WW...",
  "....WW...WW...",
], { R: "#e8574c", B: "#8fb2e8", L: "#e6eefc", W: "#a9afc4" }];

const OWN: Readonly<Record<string, Drawing>> = { "🛒": CART };
const own = (emoji: string): Drawing | undefined => OWN[emoji.replaceAll("\uFE0F", "")];

/** The picture drawn by hand for this emoji, if it has one. */
export function ownPicture(emoji: string): PixelArt | null {
  const drawing = own(emoji);
  return drawing ? handDrawn(...drawing) : null;
}

/** The squares of it, without the rim. */
export function ownSquares(emoji: string): Squares | null {
  const drawing = own(emoji);
  return drawing ? handSquares(...drawing) : null;
}
