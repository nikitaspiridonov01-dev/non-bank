// Pictures drawn by hand, for the few emoji that don't survive being made
// into squares: where every phone draws thin lines, fourteen squares
// across leave a smudge.

import { type PixelArt, handDrawn } from "./pixelart.ts";

/** A shopping cart is wire and air. Drawn as what it is known by: a handle, a basket of bars, two wheels. */
const CART = handDrawn([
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
], { R: "#e8574c", B: "#8fb2e8", L: "#e6eefc", W: "#a9afc4" });

const OWN: Readonly<Record<string, PixelArt>> = { "🛒": CART };

/** The picture drawn by hand for this emoji, if it has one. */
export function ownPicture(emoji: string): PixelArt | null {
  return OWN[emoji.replaceAll("\uFE0F", "")] ?? null;
}
