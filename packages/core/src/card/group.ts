// The picture of a group in a chat, with the button that lets whoever sees
// it join: what it is called, and its people around their fire, as on its
// page in the app. One place at the fire is free: for whoever is asked.

import { pixelCat } from "../cat.ts";
import { FIRE_COLORS, FIRE_SIZE, FLAMES, LOGS, LOGS_AT } from "../fire.ts";
import { CARD_HIGH, CARD_WIDE, EDGE, PX, cat } from "./card.ts";
import { fitted, width, write, written } from "./letters.ts";
import { png } from "./png.ts";
import { type Ink, Sheet, blend, ink } from "./sheet.ts";

/** The page of a group in the evening, when a fire is seen: `.camp` in the dark (miniapp's base.css). */
const CAMP = {
  sky: ink("#3b2230"), foot: ink("#6b3a37"), wood: ink("#2c1823"), grass: ink("#3f7a63"), edge: ink("#2a5746"),
  pale: ink("#ffece0"), quiet: ink("#e0b6a1"), light: ink("#ffb052"), plate: ink("#5a3a44"),
};

export interface GroupCard {
  name: string;
  /** Those who are to be seen first come first. */
  people: readonly { id: string; name: string }[];
  /** `untitled`: in place of a name that is in letters the card can't write. */
  words: { untitled: string };
}

/** So many of its people are seen; of more of them the rest are a number. */
const SEEN = 6;
const FIRE = 11;
/** Where the clearing begins, and the strip of it the names are on. */
const GROUND = CARD_HIGH - 96;
const STRIP = CARD_HIGH - 66;

export function groupCard({ name, people, words }: GroupCard): Uint8Array {
  const sheet = new Sheet(CARD_WIDE, CARD_HIGH, CAMP.sky);
  // In bands and not smoothly: the light of the fire makes other colors of each of them, and a picture can't have that many.
  const bands = 12;
  for (let i = 0; i < bands; i += 1) sheet.box(0, Math.floor((i * GROUND) / bands), CARD_WIDE, Math.ceil(GROUND / bands), blend(CAMP.sky, CAMP.foot, i / (bands - 1)));
  const title = fitted(written(name) || words.untitled, CARD_WIDE - 2 * EDGE, 124, 64);
  const free = (CARD_WIDE - width(title.text, title.size)) / 2;
  night(sheet, free);
  FIRS.forEach(([x, tiers]) => fir(sheet, x, tiers));
  sheet.box(0, GROUND, CARD_WIDE, STRIP - GROUND, CAMP.grass);
  for (let x = 0; x < CARD_WIDE; x += 16 * PX) {
    for (const [at, tall] of [[1, 1], [4, 2], [5, 1], [9, 1], [12, 1], [13, 2]] as const) sheet.box(x + at * PX, GROUND - tall * PX, PX, tall * PX, CAMP.grass);
  }
  sheet.box(0, STRIP, CARD_WIDE, CARD_HIGH - STRIP, CAMP.edge);
  write(sheet, title.text, CARD_WIDE / 2, 150, title.size, CAMP.pale, { at: "middle" });

  const more = people.length > SEEN ? people.length - SEEN + 1 : 0;
  const seen = people.slice(0, more > 0 ? SEEN - 1 : SEEN);
  // Around the fire: those who are seen, how many more there are, and the free place.
  const places = seen.length + (more > 0 ? 1 : 0) + 1;
  const half = (FIRE_SIZE * FIRE) / 2 + 16;
  const room = Math.min(224, Math.floor((CARD_WIDE - 40 - 2 * half) / places));
  const size = Math.min(19, Math.floor(room / 10));
  const left = Math.ceil(places / 2);
  const middle = CARD_WIDE / 2 + ((2 * left - places) * room) / 2;
  const placeOf = (i: number) => (i < left ? middle - half - (left - i - 0.5) * room : middle + half + (i - left + 0.5) * room);

  glow(sheet, middle);
  sheet.squares(LOGS_INK, middle - (FIRE_SIZE * FIRE) / 2, GROUND + PX - (FIRE_SIZE - LOGS_AT) * FIRE, FIRE);
  sheet.squares(FLAME_INK, middle - (FIRE_SIZE * FIRE) / 2, GROUND + PX - FIRE_SIZE * FIRE, FIRE);
  seen.forEach((person, i) => {
    cat(sheet, person.id, placeOf(i) - 5 * size, GROUND + PX - 9 * size, size, i >= left);
    const whole = written(person.name);
    // Where all of a name has no room, the first word of it may have.
    const label = [whole, whole.split(" ")[0]!].map((text) => fitted(text, room - 10, 40, 32)).find(({ text }, at) => at === 1 || text === whole)!;
    write(sheet, label.text, placeOf(i), CARD_HIGH - 21, label.size, CAMP.pale, { at: "middle" });
  });
  if (more > 0) {
    const [x, wide, high] = [placeOf(seen.length), 16 * PX, 11 * PX];
    sheet.plate(x - wide / 2, GROUND - high - 3 * PX, wide, high, CAMP.plate, PX, [2, 1]);
    write(sheet, `+${more}`, x, GROUND - 3 * PX - high / 2 + 16, 46, CAMP.pale, { at: "middle" });
  }
  freePlace(sheet, placeOf(places - 1), size);
  return png(sheet);
}

const squares = (rows: readonly string[]): (Ink | null)[][] => rows.map((row) => [...row].map((char) => (char === "." ? null : ink(FIRE_COLORS[char]!))));
const [LOGS_INK, FLAME_INK] = [squares(LOGS), squares(FLAMES[0])];

/** Stars, and the moon where the name leaves room for it. */
function night(sheet: Sheet, free: number): void {
  for (const [x, y] of [[66, 214], [150, 60], [214, 262], [352, 204], [470, 252], [742, 196], [860, 246], [984, 204], [1130, 236], [600, 22], [1086, 30], [36, 44]] as const) sheet.box(x, y, PX, PX, CAMP.pale);
  if (free < 200) return;
  const [size, x, y] = [9, CARD_WIDE - 148, 62];
  sheet.plate(x, y, 8 * size, 8 * size, CAMP.quiet, size, [2, 1]);
  for (const [at, down, wide] of [[5, 2, 1], [2, 4, 2], [5, 5, 1]] as const) sheet.box(x + at * size, y + down * size, wide * size, size, blend(CAMP.quiet, CAMP.sky, 0.3));
}

/** The wood behind them, lower towards the fire: where each fir is, and of how many tiers. */
const FIRS = [
  [-10, 7], [70, 9], [150, 6], [226, 8], [310, 5], [386, 6], [470, 4], [724, 4], [800, 6], [880, 5], [960, 8], [1040, 6], [1118, 9], [1190, 7],
] as const;
/** A tip, and under it tiers of three rows, each wider than the one before. */
function fir(sheet: Sheet, x: number, tiers: number): void {
  const size = 9;
  const rows = [0, ...Array.from({ length: tiers }, (_, tier) => [tier, tier + 1, tier + 2]).flat(), 0];
  rows.forEach((wide, i) => sheet.box(x - wide * size, GROUND - (rows.length - i) * size, (2 * wide + 1) * size, size, CAMP.wood));
}

/** The light of the fire, on the wood and on the grass: rings of it, the brighter the nearer. */
function glow(sheet: Sheet, x: number): void {
  const step = 2 * PX;
  for (const [far, part] of [[26, 0.07], [20, 0.08], [14, 0.1], [9, 0.12]] as const) {
    for (let row = -far; row < far; row += 1) {
      const y = GROUND - 60 + row * step;
      if (y >= STRIP) break;
      const wide = Math.round(Math.sqrt(far * far - (row + 0.5) ** 2) * 1.35) * step;
      sheet.veil(x - wide, y, 2 * wide, Math.min(step, STRIP - y), CAMP.light, part);
    }
  }
}

/** Somebody could sit here: the shape of a cat with nobody in it. */
function freePlace(sheet: Sheet, x: number, size: number): void {
  const { grid } = pixelCat("p");
  grid.forEach((row, down) => {
    const line = [...row].reverse();
    for (let from = 0; from < line.length;) {
      let to = from + 1;
      while (to < line.length && (line[to] === null) === (line[from] === null)) to += 1;
      if (line[from]) sheet.veil(x + (from - 5) * size, GROUND + PX - (9 - down) * size, (to - from) * size, size, CAMP.pale, 0.32);
      from = to;
    }
  });
  write(sheet, "?", x, GROUND + PX - 2.4 * size, 5.2 * size, CAMP.pale, { at: "middle" });
}
