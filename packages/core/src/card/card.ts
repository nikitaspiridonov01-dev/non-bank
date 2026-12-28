// The picture a link has in a chat: what was paid for, how much it was and
// who shares it, as the card of a split shows them in the app. The server
// draws it by itself (it has no browser and no picture library), and the app
// in its demo.
//
// A chat shows it at about a quarter of its size: what is written on it has
// to be large.

import { pixelCat } from "../cat.ts";
import { minorDigits, moneyParts } from "../money.ts";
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
const LAVENDER = { sky: ink("#cfbdf5"), foot: ink("#bda7ee"), pale: ink("#e1d5fb"), ink: ink("#2f1b56"), quiet: ink("#57417f") };
const MINT = { sky: ink("#bfe9dc"), foot: ink("#a3dccb"), pale: ink("#d9f3ea"), ink: ink("#0f3d35"), quiet: ink("#2f6157") };
const GRASS = { blade: ink("#7ccf4e"), edge: ink("#4f9e3a") };
const WHITE = ink("#ffffff");
const INK = ink("#241c15");
const GOLD = { plate: ink("#ffb547"), edge: ink("#c9652b"), ink: ink("#4a2208") };

export interface CardPerson {
  /** Theirs is the cat of this id: grey while they are only a name. */
  id: string;
  name: string;
  paid: number;
  owed: number;
}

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
  people: readonly CardPerson[];
  /** `untitled`: in place of a title that isn't there, or is in letters the card can't write. */
  words: { paid: string; untitled: string };
}

/** What a split is called, what it came to, and those who share it on blocks as high as their shares. */
export function splitCard(card: SplitCard): Uint8Array {
  const sheet = new Sheet(CARD_WIDE, CARD_HIGH, LAVENDER.sky);
  sheet.sky(0, CARD_HIGH, LAVENDER.sky, LAVENDER.foot);
  const sum = fit(card.total, card, CARD_WIDE - 2 * EDGE, 144);
  const free = Math.floor((CARD_WIDE - sum.wide) / 2) - 24;
  // Nothing is written over a cloud.
  if (free > 200) clouds(sheet, [[free - 176, 204, 14], [CARD_WIDE - free + 20, 174, 12]]);
  const end = head(sheet, card);
  if (end < 930) clouds(sheet, [[1000, 52, 12]]);
  drawn(sheet, sum, CARD_WIDE / 2, 277, LAVENDER.ink);
  podium(sheet, card);
  return png(sheet);
}

/** The picture on its tile, what it is called, of what kind it is and when. Gives where the title ends. */
function head(sheet: Sheet, { title, emoji, kind, day, words }: SplitCard): number {
  const side = 22 * PX;
  const top = 26;
  sheet.plate(EDGE, top, side, side, LAVENDER.pale, PX, [4, 2, 1, 1]);
  picture(sheet, emoji, EDGE + 3 * PX, top + 3 * PX, PX);
  const left = EDGE + side + 26;
  const line = fitted(written(title) || words.untitled, CARD_WIDE - EDGE - left, 66, 54);
  const wide = write(sheet, line.text, left, top + 56, line.size, LAVENDER.ink);
  const x = kind ? left + tag(sheet, kind.title, kind.hue, left, top + 78) + 20 : left;
  write(sheet, day, x, top + 117, 40, LAVENDER.quiet);
  return left + wide;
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

/** The most blocks there are: of more people the rest are a number on the last one. */
const BLOCKS = 6;
/** How high a block is for the smallest share, and for the largest. */
const LOW = 126;
const TALL = 186;
const CAT = 9;

function podium(sheet: Sheet, card: SplitCard): void {
  // Who paid first, then by what is theirs: of many people those are seen who matter most.
  const all = card.people.filter(({ paid, owed }) => paid > 0 || owed > 0).sort((a, b) => b.paid - a.paid || b.owed - a.owed);
  const shown = all.length > BLOCKS ? all.slice(0, BLOCKS - 1) : all;
  const count = shown.length + (all.length > shown.length ? 1 : 0);
  const gap = 12;
  const wide = Math.min(264, Math.floor((CARD_WIDE - 72 - gap * (count - 1)) / count / 2) * 2);
  const most = Math.max(1, ...all.map(({ owed }) => owed));
  const several = all.filter(({ paid }) => paid > 0).length > 1;
  // All the shares are written alike: at one size, and with their decimals or without.
  const shares = alike(shown.map(({ owed }) => owed), card, wide - 24, 50, 34);
  let x = Math.round((CARD_WIDE - wide * count - gap * (count - 1)) / 2);
  shown.forEach(({ id, name, paid, owed }, i) => {
    const tall = LOW + Math.round(((TALL - LOW) * owed) / most / PX) * PX;
    const top = CARD_HIGH - tall;
    const middle = x + wide / 2;
    sheet.plate(x, top, wide, tall + PX, LAVENDER.pale, PX, [1]);
    drawn(sheet, shares[i]!, middle, top + 56, LAVENDER.ink);
    const line = fitted(written(name), wide - 20, 40, 32);
    write(sheet, line.text, middle, CARD_HIGH - 24, line.size, LAVENDER.quiet, { at: "middle" });
    cat(sheet, id, middle - 5 * CAT, top - 9 * CAT, CAT);
    if (paid > 0) paidPlate(sheet, card, several ? paid : null, middle, top - 9 * CAT - 8, wide);
    x += wide + gap;
  });
  if (count > shown.length) {
    sheet.plate(x, CARD_HIGH - LOW, wide, LOW + PX, LAVENDER.pale, PX, [1]);
    write(sheet, `+${all.length - shown.length}`, x + wide / 2, CARD_HIGH - LOW / 2 + 20, 58, LAVENDER.ink, { at: "middle" });
  }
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
  clouds(sheet, [[70, 64, 16], [930, 40, 14]]);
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

/** Over the cat of who paid: that they did, and how much when they aren't the only one. */
function paidPlate(sheet: Sheet, card: SplitCard, paid: number | null, middle: number, foot: number, room: number): void {
  const size = 36;
  const word = width(card.words.paid, size);
  const sum = paid === null ? null : fit(paid, card, 1000, size);
  const wide = Math.round((word + (sum ? 10 + sum.wide : 0) + 36) / PX) * PX;
  if (sum && wide > room + 12) return paidPlate(sheet, card, null, middle, foot, room);
  const [left, top, high] = [Math.round(middle - wide / 2), foot - 60, 54];
  sheet.plate(left, top, wide, high, GOLD.edge, PX);
  sheet.plate(left, top, wide, high - PX, GOLD.plate, PX);
  sheet.box(middle - PX, top + high, PX * 2, PX, GOLD.edge);
  write(sheet, card.words.paid, left + 18, top + 36, size, GOLD.ink);
  if (sum) drawn(sheet, sum, left + 28 + word, top + 36, GOLD.ink, "left");
}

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
function clouds(sheet: Sheet, places: readonly (readonly [x: number, y: number, size: number])[]): void {
  for (const [x, y, size] of places) {
    CLOUD.forEach((row, i) => sheet.veil(x + row.indexOf("#") * size, y + i * size, (row.lastIndexOf("#") - row.indexOf("#") + 1) * size, size, WHITE, 0.4));
  }
}

// ---- Amounts -------------------------------------------------------------------

interface Money { currency: string; locale: string }
interface Part { text: string; small: boolean; sign: boolean }

/** An amount as the app writes it: with the sign of its currency if the letters have it, otherwise with its code, and its decimals smaller. */
function parts(minor: number, { currency, locale }: Money): Part[] {
  return moneyParts(minor, currency, { locale, drawn: (sign) => writable(sign, "sum") }).map(({ type, value }) => ({
    text: [...value.replace(/[\u00a0\u202f\u2009]/g, " ")].filter((char) => writable(char, "sum")).join(""),
    small: type === "fraction",
    // What is between the two goes with the currency.
    sign: type === "currency" || type === "literal",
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

/**
 * Amounts side by side, all of one size. Where they would get too small to
 * read, they are written without what is known anyway: first without their
 * decimals, then without the currency, which the total over them has.
 */
function alike(minors: readonly number[], money: Money, room: number, most: number, least: number): Sum[] {
  const whole = 10 ** minorDigits(money.currency);
  let found: Sum[] = [];
  for (const way of [0, 1, 2]) {
    const all = minors.map((minor) => parts(way === 0 ? minor : Math.round(minor / whole) * whole, money).filter(({ sign }) => way < 2 || !sign));
    const size = Math.min(most, ...all.map((each) => Math.floor((most * room) / Math.max(1, wideOf(each, most)))));
    found = all.map((each) => ({ all: each, size, wide: wideOf(each, size) }));
    if (size >= least) break;
  }
  return found;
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
