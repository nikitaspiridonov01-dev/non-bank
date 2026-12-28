// The picture a link has in a chat: what was paid for and how much it was,
// or what stands between two people. The server draws it by itself (it has
// no browser and no picture library), and the app in its demo.
//
// A chat shows it at about a quarter of its size: what is written on it has
// to be large, and there may be only little of it.

import { pixelCat } from "../cat.ts";
import { moneyParts } from "../money.ts";
import { ownSquares } from "../drawn.ts";
import { type Face, fitted, width, writable, write, written } from "./letters.ts";
import { pictureOf, rimmed } from "./pictures.ts";
import { png } from "./png.ts";
import { type Ink, Sheet, ink } from "./sheet.ts";

export const CARD_WIDE = 1200;
export const CARD_HIGH = 630;

/** A square of what is pixelled. */
export const PX = 6;
export const EDGE = 48;

/** The lavender everything about splits stands on, and the mint of people. */
const LAVENDER = { sky: ink("#cfbdf5"), foot: ink("#bda7ee"), ink: ink("#2f1b56"), quiet: ink("#57417f") };
const MINT = { sky: ink("#bfe9dc"), foot: ink("#a3dccb"), pale: ink("#d9f3ea"), ink: ink("#0f3d35"), quiet: ink("#2f6157") };
const GRASS = { blade: ink("#7ccf4e"), edge: ink("#4f9e3a") };
const WHITE = ink("#ffffff");
const INK = ink("#241c15");
const GOLD = { plate: ink("#ffb547"), edge: ink("#c9652b") };

export interface SplitCard {
  title: string;
  emoji: string;
  /** Of what kind it is: what that is called, and its place on the color wheel. */
  kind: { title: string; hue: number } | null;
  /** The day, as it is read. */
  day: string;
  total: number;
  currency: string;
  /** Of the numbers. */
  locale: string;
  /** `untitled`: in place of a title that isn't there, or is in letters the card can't write. */
  words: { untitled: string };
}

/** The air around all there is on the picture of a split, and a square of what was paid for. */
const AIR = 76;
const BIG = 16;
/** What was paid for stands on a cloud, whose squares are as large as this. */
const STAND = ["....######....", ".############.", "##############"];
const STEP = 22;

/**
 * What a split is called, of what kind it is and when it was, what it came
 * to, and next to that a large picture of it. Nobody's share is there:
 * that is what the link is opened for.
 */
export function splitCard({ title, emoji, kind, day, words, ...money }: SplitCard): Uint8Array {
  const sheet = new Sheet(CARD_WIDE, CARD_HIGH, LAVENDER.sky);
  sheet.sky(0, CARD_HIGH, LAVENDER.sky, LAVENDER.foot);
  const left = CARD_WIDE - AIR - 16 * BIG;
  cloud(sheet, STAND, left + 8 * BIG - 7 * STEP, 298, STEP);
  picture(sheet, emoji, left, 58, BIG);

  const lines = titled(written(title) || words.untitled, left - 44 - AIR);
  let y = lines.length === 1 ? 134 : 122;
  lines.forEach(({ text, size }, i) => write(sheet, text, AIR, y += i * 72, size, LAVENDER.ink));
  const x = kind ? AIR + tag(sheet, kind.title, kind.hue, AIR, y + 36) + 22 : AIR;
  write(sheet, day, x, y + 75, 40, LAVENDER.quiet);

  const sum = fit(money.total, money, CARD_WIDE - 2 * AIR, 188);
  // Its first figure stands under the first letter of the title: large ones have more air of their own.
  drawn(sheet, sum, AIR - sum.size * 0.04, CARD_HIGH - AIR - 4, LAVENDER.ink, "left");
  return png(sheet);
}

/** A title as large as its room lets it be, or in two lines where one would lose its end. */
function titled(text: string, room: number): { text: string; size: number }[] {
  const [most, least] = [76, 60];
  const one = fitted(text, room, most, least);
  if (one.text === text) return [one];
  const words = text.split(" ");
  let first = words.shift()!;
  while (words.length > 0 && width(`${first} ${words[0]}`, least) <= room) first += ` ${words.shift()}`;
  return width(first, least) > room || words.length === 0 ? [one] : [{ text: first, size: least }, fitted(words.join(" "), room, least, least)];
}

/** What the kind is called, on a tag with a hole for the string. Gives its width. */
function tag(sheet: Sheet, title: string, hue: number, x: number, y: number): number {
  const line = fitted(title, 460, 36, 36);
  const step = 6;
  const wide = Math.round((width(line.text, line.size) + 64) / step) * step;
  const paper = pastel(hue);
  const point = [4, 3, 2, 1, 0, 1, 2, 3, 4];
  point.forEach((back, i) => {
    const end = i === 0 || i === point.length - 1 ? 1 : 0;
    sheet.box(x + back * step, y + i * step, wide - (back + end) * step, step, paper);
  });
  sheet.box(x + 3 * step, y + 4 * step, step, step, WHITE);
  write(sheet, line.text, x + 40, y + 40, line.size, INK);
  return wide;
}

export interface DebtsCard {
  /** The one the link is for, and the one who sent it. */
  person: { id: string; name: string };
  owner: { id: string; name: string };
  /** What stands between the two, by currency. Positive: the person owes the owner. */
  sums: readonly { currency: string; amount: number }[];
  locale: string;
  words: { even: string };
}

/** What stands between two people: each sum with the way it has to go. */
export function debtsCard({ person, owner, sums, locale, words }: DebtsCard): Uint8Array {
  const sheet = new Sheet(CARD_WIDE, CARD_HIGH, MINT.sky);
  sheet.sky(0, CARD_HIGH, MINT.sky, MINT.foot);
  cloud(sheet, CLOUD, 70, 64, 16);
  cloud(sheet, CLOUD, 930, 40, 14);
  const ground = CARD_HIGH - 48;
  sheet.box(0, ground, CARD_WIDE, 48, GRASS.blade);
  sheet.box(0, ground + 24, CARD_WIDE, 24, GRASS.edge);
  // Blades of grass, two squares high and one, the same few again and again.
  for (let x = 0; x < CARD_WIDE; x += 16 * PX) {
    for (const [at, tall] of [[1, 1], [4, 2], [5, 1], [9, 1], [12, 1], [13, 2]] as const) sheet.box(x + at * PX, ground - tall * PX, PX, tall * PX, GRASS.blade);
  }
  const size = 22;
  [person, owner].forEach(({ id, name }, i) => {
    const middle = i === 0 ? 190 : CARD_WIDE - 190;
    cat(sheet, id, middle - 5 * size, ground - 9 * size, size);
    const line = fitted(written(name), 300, 46, 36);
    if (line.text === "") return;
    const wide = Math.round((width(line.text, line.size) + 44) / PX) * PX;
    sheet.plate(Math.round(middle - wide / 2), ground - 9 * size - 92, wide, 72, MINT.pale, PX, [2, 1]);
    write(sheet, line.text, middle, ground - 9 * size - 40, line.size, MINT.ink, { at: "middle" });
  });

  const open = sums.filter(({ amount }) => amount !== 0);
  if (open.length === 0) {
    const line = fitted(words.even, CARD_WIDE - 2 * EDGE, 64, 44);
    write(sheet, line.text, CARD_WIDE / 2, 220, line.size, MINT.ink, { at: "middle" });
    return png(sheet);
  }
  // Those that go one way stand together, over the arrow they share.
  const ways = ([1, -1] as const).map((way) => ({ way, of: open.filter(({ amount }) => Math.sign(amount) === way) })).filter(({ of }) => of.length > 0);
  const lines = open.length;
  const most = lines === 1 ? 148 : lines === 2 ? 100 : lines === 3 ? 80 : 64;
  // Between the cats there is less room than over them.
  const room = lines === 1 ? 760 : 520;
  const tall = most * 0.98;
  const arrow = 62;
  const all = lines * tall + ways.length * arrow;
  let y = Math.max(40, (ground - 40 - all) / 2);
  for (const { way, of } of ways) {
    for (const { amount, currency } of of) {
      const sum = fit(Math.abs(amount), { currency, locale }, room, most);
      y += tall;
      drawn(sheet, sum, CARD_WIDE / 2, y - tall * 0.12, MINT.ink);
    }
    arrows(sheet, way, y + 10);
    y += arrow;
  }
  return png(sheet);
}

/** Steps to the side the money goes to, with the coin at their end. */
function arrows(sheet: Sheet, way: 1 | -1, y: number): void {
  const size = 4;
  const step = 34;
  const wide = 3 * step + 11 * size + 10;
  const left = CARD_WIDE / 2 - Math.round(wide / 2);
  for (let i = 0; i < 3; i += 1) {
    const x = way === 1 ? left + i * step : left + wide - i * step - 5 * size;
    for (let row = 0; row < 7; row += 1) {
      const out = 3 - Math.abs(3 - row);
      sheet.box(way === 1 ? x + out * size : x + (3 - out) * size, y + (row + 2) * size, 2 * size, size, MINT.quiet);
    }
  }
  sheet.squares(COIN, way === 1 ? left + wide - 11 * size : left, y, size);
}

/** The coin that pays a debt back (ui/Coin.tsx). */
const COIN = [
  "...EEEEE...", ".EELLLLGEE.", ".ELLGGGGGE.", "ELLGGGGGGGE", "ELGGEGEGGGE", "EGGGGGGGGGE", "EGGGGEGGGGE", "EGGGGGGGGGE", ".EGGGGGGGE.", ".EEGGGGGEE.", "...EEEEE...",
].map((row) => [...row].map((char) => (char === "E" ? GOLD.edge : char === "L" ? ink("#ffd98a") : char === "G" ? GOLD.plate : null)));

/** A cat, ten squares wide and nine tall. `turned`: it looks the other way. */
export function cat(sheet: Sheet, id: string, x: number, y: number, size: number, turned = false): void {
  const { grid } = pixelCat(id, !id.startsWith("u"));
  sheet.squares(grid.map((row) => (turned ? [...row].reverse() : row).map((pixel) => pixel && ink(pixel.color))), x, y, size);
}

function picture(sheet: Sheet, emoji: string, x: number, y: number, size: number): void {
  const own = ownSquares(emoji);
  const squares = own ? rimmed(own) : pictureOf(emoji) ?? pictureOf("🧾");
  if (squares) sheet.squares(squares, x, y, size);
}

const CLOUD = ["...####.....", ".#########..", "############"];
function cloud(sheet: Sheet, rows: readonly string[], x: number, y: number, size: number): void {
  rows.forEach((row, i) => sheet.veil(x + row.indexOf("#") * size, y + i * size, (row.lastIndexOf("#") - row.indexOf("#") + 1) * size, size, WHITE, 0.4));
}

// ---- Amounts -------------------------------------------------------------------

interface Money { currency: string; locale: string }
interface Part { text: string; small: boolean }

/** An amount as the app writes it: with the sign of its currency if the letters have it, otherwise with its code, and its decimals smaller. */
function parts(minor: number, { currency, locale }: Money): Part[] {
  return moneyParts(minor, currency, { locale, drawn: (sign) => writable(sign, "sum") }).map(({ type, value }) => ({
    text: [...value.replace(/[\u00a0\u202f\u2009]/g, " ")].filter((char) => writable(char, "sum")).join(""),
    small: type === "fraction",
  }));
}

/** An amount with the size it is written at, and how wide it is then. */
interface Sum { all: Part[]; size: number; wide: number }

const SMALL = 0.68;
const wideOf = (all: readonly Part[], size: number): number => all.reduce((sum, { text, small }) => sum + width(text, small ? size * SMALL : size, "sum"), 0);

/** An amount as large as its room lets it be. */
function fit(minor: number, money: Money, room: number, most: number): Sum {
  const all = parts(minor, money);
  const wide = wideOf(all, most);
  const size = wide > room ? Math.floor((most * room) / wide) : most;
  return { all, size, wide: wideOf(all, size) };
}

function drawn(sheet: Sheet, { all, size, wide }: Sum, x: number, y: number, color: Ink, at: "left" | "middle" = "middle"): void {
  const face: Face = "sum";
  let pen = at === "left" ? x : x - wide / 2;
  for (const { text, small } of all) pen += write(sheet, text, pen, y, small ? size * SMALL : size, color, { face });
}

// ---- Colors --------------------------------------------------------------------

/** oklch(0.87 0.095 hue): the paper of the tag of a kind, as the app has it. */
function pastel(hue: number): Ink {
  const [a, b] = [0.095 * Math.cos((hue * Math.PI) / 180), 0.095 * Math.sin((hue * Math.PI) / 180)];
  const l = (0.87 + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (0.87 - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (0.87 - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].reduce((sum, part) => sum * 256 + Math.round(255 * Math.min(1, Math.max(0, part <= 0.0031308 ? 12.92 * part : 1.055 * part ** (1 / 2.4) - 0.055))), 0);
}
