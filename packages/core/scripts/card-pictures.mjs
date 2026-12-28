// Writes src/card/pictures.data.ts: every emoji as the pixel picture of it, for the pictures the server draws by itself.
//
//   CHROMIUM=<path> node scripts/card-pictures.mjs > src/card/pictures.data.ts
//
// A phone draws an emoji in its own way, and the app makes the pixel picture out of that (ui/Pic.tsx). The server has no
// emoji to draw: it gets the pictures ready made, by the same rule, from the emoji of Noto (© Google, SIL Open Font
// License 1.1, https://github.com/googlefonts/noto-emoji), which is what Chromium has on Linux. The list of emoji is
// the app's own (miniapp/src/lib/emoji-names.en.ts).
//
// The data is text, a line for each, so that nothing has to be unpacked before a picture is looked up: the emoji without
// the mark that asks for a picture (U+FE0F), a tab, six colors of four characters each, and the squares row by row, two
// in a character: the first times seven and the second, nought for none and one to six for a color.

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { CELLS, ownSquares, pixelSquares } from "../src/index.ts";

const { chromium } = createRequire(new URL("../../../miniapp/", import.meta.url))("playwright-core");
const SIDE = 96;
const COLORS = 6;
const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const names = readFileSync(new URL("../../../miniapp/src/lib/emoji-names.en.ts", import.meta.url), "utf8");
const list = names.slice(names.indexOf("`") + 1, names.lastIndexOf("`")).split("\n").map((line) => line.split("\t")[0]).filter(Boolean);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const page = await browser.newPage();
const draw = (emojis) => page.evaluate(([emojis, side]) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: side, height: side });
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.font = `${Math.round(side * 0.72)}px "Noto Color Emoji"`;
  const usual = pen.measureText("🙂").width;
  return emojis.map((emoji) => {
    // One it hasn't comes out as two pictures side by side, or as letters.
    if (pen.measureText(emoji).width > usual * 1.4) return null;
    pen.clearRect(0, 0, side, side);
    pen.fillText(emoji, side / 2, side / 2);
    // As text: a list of numbers of this length takes the browser a minute to hand over.
    let bytes = "";
    for (const byte of pen.getImageData(0, 0, side, side).data) bytes += String.fromCharCode(byte);
    return btoa(bytes);
  });
}, [emojis, SIDE]);
const pictures = [];
for (let at = 0; at < list.length; at += 40) pictures.push(...await draw(list.slice(at, at + 40)));
await browser.close();

const color = (value) => { let out = ""; for (let i = 0; i < 4; i += 1) { out = DIGITS[value & 63] + out; value >>= 6; } return out; };
const lines = [];
const left = [];
list.forEach((emoji, at) => {
  const squares = ownSquares(emoji) ?? (pictures[at] && pixelSquares(Buffer.from(pictures[at], "base64"), SIDE));
  if (!squares) { left.push(emoji); return; }
  const palette = [];
  const cells = squares.flatMap((row) => row.map((part) => {
    if (!part) return 0;
    const [red, green, blue] = part.map(Math.round);
    const value = red << 16 | green << 8 | blue;
    if (!palette.includes(value)) palette.push(value);
    return palette.indexOf(value) + 1;
  }));
  if (palette.length > COLORS || cells.length !== CELLS * CELLS) throw new Error(`${emoji}: ${palette.length} colors, ${cells.length} squares`);
  let data = "";
  for (let i = 0; i < cells.length; i += 2) data += DIGITS[cells[i] * 7 + (cells[i + 1] ?? 0)];
  lines.push(`${emoji.replaceAll("\uFE0F", "")}\t${Array.from({ length: COLORS }, (_, i) => color(palette[i] ?? 0)).join("")}${data}`);
});
if (left.length > 0) console.error(`${left.length} without a picture: ${left.join(" ")}`);
console.error(`${lines.length} pictures`);

console.log(`// Written by scripts/card-pictures.mjs from the emoji of Noto (© Google, SIL Open Font License 1.1, https://github.com/googlefonts/noto-emoji).
// What stands in it is told there.
/* eslint-disable */
export const PICTURES =
  ${JSON.stringify(`\n${lines.join("\n")}\n`)};`);
