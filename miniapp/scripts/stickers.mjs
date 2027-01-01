// The stickers with a cat of one's own (packages/core/src/stickers), drawn
// here once for all cats:
//
//   node scripts/stickers.mjs [a folder to look at them in] [ids of cats to look at…]
//   node scripts/stickers.mjs --check
//
// It writes ../../packages/core/src/stickers/data.ts, which is kept in the
// repository: run it again when a picture changes. With --check it writes
// nothing and says whether that file is what is drawn here: the tests ask.
//
// A sticker is 512 pixels by 512 (core.telegram.org/stickers), drawn in
// squares like everything of ours. The cat on it has no colors yet: its
// squares are named "fur", "collar", "eye". Cats differ in outline by how
// long the whiskers are, and the white rim around a sticker follows the
// outline; so every sticker is drawn twice, and a pixel gets one number for
// both: "white for a cat with long whiskers, nothing for the other" is a
// color like any other. Whoever makes the set of one cat only has to say
// which colors the numbers are.
//
// The tail is on the left with every cat here: it is with everyone who has
// come from Telegram (look.ts tells why).

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateSync, inflateSync } from "node:zlib";
import { pixelCat } from "../../packages/core/src/cat.ts";
import { catPaints, catParts, lookOf } from "../../packages/core/src/stickers/look.ts";

const file = (path) => fileURLToPath(new URL(path, import.meta.url));

const SIDE = 512;
/** The white around a picture, how much of its corners is cut off, and how far below the shadow is. */
const [RIM, CUT, DROP] = [8, 4, 6];
const [WHITE, SHADOW] = ["ffffff", "1b103047"];
/** The sizes of a cat's square: alone, next to something, and two of them. All divide by three: an eye has nine parts. */
const [SOLO, BIG, PAIR] = [30, 24, 21];

// ————— colors by number —————

const NAMES = [""];
const NUMBERS = new Map([["", 0]]);
function number(color) {
  const name = color.startsWith("#") ? color.slice(1).toLowerCase() : color;
  if (!NUMBERS.has(name)) { NUMBERS.set(name, NAMES.length); NAMES.push(name); }
  return NUMBERS.get(name);
}

// ————— what is drawn with —————

/** Rows of signs: a sign is a square of its color, a dot is nothing. */
const sprite = (rows, colors) => ({ rows, colors, wide: Math.max(...rows.map((row) => row.length)), high: rows.length });

const GOLD = { R: "#c9652b", G: "#ffb547", L: "#ffd98a" };
/** The coin of the bot's pictures (bot-pictures.mjs), eleven squares across. */
const COIN = sprite([
  "...RRRRR...",
  ".RRLLLLGRR.",
  ".RLLGGGGGR.",
  "RGLGGGGGGGR",
  "RGGGRGRGGGR",
  "RGGGGGGGGGR",
  "RGGGGRGGGGR",
  "RGGGGGGGGGR",
  ".RGGGGGGGR.",
  ".RRGGGGGRR.",
  "...RRRRR...",
], GOLD);
/** The same coin broken in two along a crooked line. */
const halves = () => {
  const edge = (y) => (y % 2 === 0 ? 5 : 6);
  return [
    sprite(COIN.rows.map((row, y) => row.slice(0, edge(y))), GOLD),
    sprite(COIN.rows.map((row, y) => ".".repeat(edge(y) - 5) + row.slice(edge(y))), GOLD),
  ];
};
/** A coin lying flat: for a pile. */
const FLAT = sprite([
  ".RRRRRRRRR.",
  "RGLLLGGGGGR",
  "RGGGGGGGGGR",
  ".RRRRRRRRR.",
], GOLD);
const SPARK = sprite([
  "..W..",
  "..W..",
  "WWYWW",
  "..W..",
  "..W..",
], { W: "#fff3c4", Y: "#ffd34d" });
const HEART = sprite([
  ".RR...RR.",
  "RPPR.RRRR",
  "RPRRRRRRR",
  "RRRRRRRRR",
  ".RRRRRRR.",
  "..RRRRR..",
  "...RRR...",
  "....R....",
], { R: "#ff4f86", P: "#ffb3cb" });
const TICK = sprite([
  ".........GG",
  "........GGG",
  ".......GGG.",
  "GG....GGG..",
  "GGG..GGG...",
  ".GGGGGG....",
  "..GGGG.....",
  "...GG......",
], { G: "#3ddc84" });
const INK = "#3b2d5c";
const bubble = (wide, high) => sprite(
  Array.from({ length: high }, (_, y) => (y === 0 || y === high - 1 ? `.${"D".repeat(wide - 2)}.` : `D${"W".repeat(wide - 2)}D`)),
  { D: INK, W: "#ffffff" },
);
/** Where the words of a bubble come from: it points down and to the left. */
const SAID = sprite([
  "DWWWD",
  "DWWD.",
  "DWD..",
  "DD...",
], { D: INK, W: "#ffffff" });
const QUESTION = sprite([
  ".DDD.",
  "D...D",
  "....D",
  "...D.",
  "..D..",
  ".....",
  "..D..",
], { D: INK });
const RECEIPT = sprite([
  "WWWWWWWWW",
  "WGGGGGGGW",
  "WWWWWWWWW",
  "WGGGWWGGW",
  "WWWWWWWWW",
  "WGGGGWGGW",
  "WWWWWWWWW",
  "WGGWWWGGW",
  "WWWWWWWWW",
  "WGGGGWGGW",
  "WWWWWWWWW",
  "WDDDDDDDW",
  "WWWWWWWWW",
  "WGGGWDDDW",
  "WWWWWWWWW",
  "W.W.W.W.W",
], { W: "#fffaf0", G: "#c9c2d6", D: INK });
const HOURGLASS = sprite([
  "BBBBBBBBB",
  ".WWWWWWW.",
  ".WSSSSSW.",
  "..WSSSW..",
  "...WSW...",
  "....S....",
  "...W.W...",
  "..W.S.W..",
  ".W.SSS.W.",
  ".WSSSSSW.",
  "BBBBBBBBB",
], { B: "#8a5a2b", W: "#d9f1ff", S: "#ffcf5c" });
/** A wallet with nothing in it, open. */
const WALLET = sprite([
  ".BBBBBBBBBBB.",
  "BDDDDDDDDDDDB",
  "BDDDDDDDDDDDB",
  "BBBBBBBBBBBBB",
  "BLLLLLLLLLBGB",
  "BLLLLLLLLLBBB",
  "BLLLLLLLLLLLB",
  ".BBBBBBBBBBB.",
], { B: "#7a4a2a", D: "#3a2212", L: "#a86a3c", G: "#ffcf5c" });
/** A moth: the only thing that lives in the wallet. Feelers, four wings with an eye on each of the upper two, and a body between them. */
const MOTH = sprite([
  "D.....D",
  ".D...D.",
  "WWW.WWW",
  "WSWDWSW",
  "WWWDWWW",
  ".WWDWW.",
  ".W...W.",
], { W: "#d8d2e6", S: "#a99fc4", D: "#7d7499" });
const HAT = sprite([
  "...YY...",
  "...YY...",
  "...PP...",
  "..TTTT..",
  "..PPPP..",
  ".TTTTTT.",
  ".PPPPPP.",
  "TTTTTTTT",
], { Y: "#ffd34d", P: "#ff5fa2", T: "#53d1e6" });
const CALCULATOR = sprite([
  "DDDDDDDDD",
  "DGGGGGGGD",
  "DGGGGGGGD",
  "DDDDDDDDD",
  "DWDWDWDOD",
  "DDDDDDDDD",
  "DWDWDWDOD",
  "DDDDDDDDD",
  "DWDWDWDED",
  "DDDDDDDDD",
], { D: INK, G: "#b8f5c8", W: "#f1ecff", O: "#ffb547", E: "#3ddc84" });
const SNORE = sprite([
  "ZZZZ",
  "..Z.",
  ".Z..",
  "ZZZZ",
], { Z: "#bda9ff" });
const STAR = sprite([
  "...Y...",
  "...Y...",
  "..YLY..",
  "YYLLYYY",
  ".YYYYY.",
  "..YYY..",
  ".YY.YY.",
  ".Y...Y.",
], { Y: "#ffd34d", L: "#fff3c4" });
/** A wing of a coin that flies away: this one is its left. */
const WING = sprite([
  "WW....",
  "WSWW..",
  "WWSWWW",
  ".WWSWW",
  "...WWW",
], { W: "#ffffff", S: "#cfd8ea" });
const sign = (rows, color) => sprite(rows, { C: color });

// ————— a scene —————

/** What a sticker is drawn on. */
class Scene {
  constructor(hero) {
    this.pixels = new Uint16Array(SIDE * SIDE);
    this.heroLook = hero;
  }

  /** A rectangle in pixels. */
  rect(x, y, wide, high, color) {
    if (![x, y, wide, high].every(Number.isInteger) || x < 0 || y < 0 || x + wide > SIDE || y + high > SIDE) throw new Error(`Off the picture: ${x} ${y} ${wide} ${high}`);
    const value = number(color);
    for (let row = y; row < y + high; row += 1) this.pixels.fill(value, row * SIDE + x, row * SIDE + x + wide);
  }

  /** `flip`: the other way round. */
  thing(x, y, unit, { rows, colors, wide }, { flip = false } = {}) {
    rows.forEach((row, j) => [...row].forEach((letter, i) => {
      if (letter !== ".") this.rect(x + (flip ? wide - 1 - i : i) * unit, y + j * unit, unit, unit, colors[letter]);
    }));
  }

  /** A cat, its corner at x and y. `arms`: squares of fur, [column, row] in its own squares. */
  cat(look, x, y, cell, { eyes = "open", arms = [], blush = false, tear = false, flip = false } = {}) {
    const third = cell / 3;
    const parts = catParts(flip, look.longWhiskers);
    const square = (column, row, color) => this.rect(x + column * cell, y + row * cell, cell, cell, color);
    parts.forEach((line, row) => line.forEach((part, column) => {
      if (part) square(column, row, !["open", "bored"].includes(eyes) && (part === "eye" || part === "side") ? look.fur : look[part]);
    }));
    for (const [column, row] of arms) square(flip ? 9 - column : column, row, look.fur);
    if (blush) for (const column of [2, 7]) square(column, 4, look.blush);
    const eye = (rows, color) => {
      for (const column of [3, 6]) rows.forEach((row, j) => [...row].forEach((letter, i) => {
        if (letter !== ".") this.rect(x + column * cell + i * third, y + 3 * cell + j * third, third, third, color);
      }));
    };
    if (eyes === "glad") eye([".X.", "X.X", "..."], look.shut);
    if (eyes === "asleep") eye(["...", "XXX", "..."], look.shut);
    // Not impressed: the eyes as they are, and a lid over each.
    if (eyes === "bored") eye(["XXX", "...", "..."], look.shut);
    if (eyes === "hearts") eye(["X.X", "XXX", ".X."], "#ff4f86");
    if (eyes === "shades") {
      // Two dark glasses down to the nose, a bar between them and over the whiskers, and a light on each.
      const [dark, glint] = ["#1b1030", "#7a6aa8"];
      for (const column of [2, 6]) this.rect(x + column * cell, y + 3 * cell, 2 * cell, cell + 2 * third, dark);
      for (const column of [1, 4, 5, 8]) this.rect(x + column * cell, y + 3 * cell, cell, third, dark);
      for (const column of [2, 6]) {
        this.rect(x + column * cell + third, y + 3 * cell + third, third, third, glint);
        this.rect(x + column * cell + 2 * third, y + 3 * cell + 2 * third, third, third, glint);
      }
    }
    if (tear) this.rect(x + 3 * cell + third, y + 4 * cell, third, 2 * third, "#7fd3ff");
  }

  hero(x, y, cell, options) { this.cat(this.heroLook, x, y, cell, options); }

  /** Another cat: always the same one, whoever the sticker is of. */
  friend(id, x, y, cell, options) {
    const look = lookOf(pixelCat(id));
    this.cat({ ...look, ...catPaints(look) }, x, y, cell, options);
  }

  sparks(...places) { for (const [x, y, unit = 6] of places) this.thing(x, y, unit, SPARK); }
  confetti(...places) { for (const [x, y, color] of places) this.rect(x, y, 10, 10, color); }
}

// ————— the stickers —————

const UP = [[1, 5], [0, 4], [0, 3], [8, 5], [9, 4], [9, 3]];
const [PINK, SKY, SUN, LILAC, MINT] = ["#ff5fa2", "#53d1e6", "#ffd34d", "#bda9ff", "#3ddc84"];

const STICKERS = [
  // "I paid": a coin thrown up. It doesn't touch the ears: what is shut in between them and a coin would be a hole in the sticker.
  ["paid", ["🪙", "💳"], (s) => {
    s.hero(106, 214, SOLO, { eyes: "glad", blush: true, arms: UP });
    s.thing(179, 30, 14, COIN);
    s.sparks([48, 126, 8], [408, 98, 8], [446, 190], [66, 228]);
  }],
  // "Let's split it": one coin, a half each.
  ["half", ["➗"], (s) => {
    const [left, right] = halves();
    s.hero(38, 256, PAIR, { arms: UP });
    s.friend("u82", 264, 256, PAIR, { flip: true, arms: UP });
    s.thing(95, 58, 16, left);
    s.thing(321, 58, 16, right);
  }],
  // "Pay me back": a paw held out, and what it is held out for.
  ["owe", ["🤨", "💰"], (s) => {
    s.hero(44, 238, BIG, { arms: [[8, 5], [9, 5], [10, 5]] });
    s.thing(292, 66, 12, bubble(16, 12));
    s.thing(316, 198, 12, SAID);
    s.thing(312, 94, 8, COIN);
    s.thing(414, 103, 10, QUESTION);
  }],
  // "Sent": the coin is on its way.
  ["sent", ["💸"], (s) => {
    s.hero(36, 262, BIG, { eyes: "glad", arms: [[8, 5], [9, 4], [9, 3]] });
    s.thing(250, 66, 12, WING);
    s.thing(418, 66, 12, WING, { flip: true });
    s.thing(304, 78, 12, COIN);
    for (const [x, y, side] of [[322, 232, 12], [304, 264, 10], [290, 292, 8]]) s.rect(x, y, side, side, LILAC);
  }],
  // "All square": paws together, and a tick over them.
  ["square", ["✅", "🤝"], (s) => {
    s.hero(46, 292, PAIR, { eyes: "glad", blush: true, arms: [[8, 5], [9, 4]] });
    s.friend("u45", 256, 292, PAIR, { flip: true, eyes: "glad", blush: true, arms: [[8, 5], [9, 4]] });
    s.thing(168, 96, 16, TICK);
    s.confetti([70, 170, PINK], [116, 96, SKY], [396, 100, SUN], [436, 180, LILAC], [44, 240, SUN], [456, 250, PINK]);
  }],
  // "Here is the receipt": a long one.
  ["receipt", ["🧾"], (s) => {
    s.thing(74, 138, 14, RECEIPT);
    s.hero(224, 234, BIG, { arms: [[1, 5], [0, 5], [-1, 5]] });
  }],
  // "Let me count".
  ["count", ["🧮", "🤔"], (s) => {
    s.hero(44, 240, BIG, { arms: [[8, 6], [9, 6]] });
    s.thing(308, 296, 16, CALCULATOR);
    s.thing(322, 196, 10, sign([".C.", "CCC", ".C."], MINT));
    s.thing(400, 170, 10, sign(["CCC"], "#ffb547"));
    s.thing(376, 236, 10, sign(["CCC", "...", "CCC"], LILAC));
  }],
  // "Waiting for the transfer".
  ["waiting", ["⏳"], (s) => {
    s.hero(44, 240, BIG, { eyes: "bored" });
    s.thing(326, 302, 14, HOURGLASS);
    for (const x of [347, 383, 419]) s.rect(x, 254, 12, 12, LILAC);
  }],
  // "Later": asleep on the coins.
  ["later", ["😴"], (s) => {
    s.thing(62, 408, 16, FLAT);
    s.thing(274, 408, 16, FLAT);
    s.thing(168, 356, 16, FLAT);
    s.hero(106, 100, SOLO, { eyes: "asleep" });
    s.thing(402, 160, 10, SNORE);
    s.thing(440, 88, 13, SNORE);
    s.thing(384, 216, 7, SNORE);
  }],
  // "I'm broke": an empty wallet, and what lived in it.
  ["broke", ["😿"], (s) => {
    s.hero(44, 212, BIG, { tear: true });
    s.thing(292, 340, 14, WALLET);
    s.thing(356, 214, 11, MOTH);
    s.thing(440, 150, 7, MOTH);
  }],
  // "My treat": a party hat, and coins in the air.
  ["treat", ["🥳", "🎉"], (s) => {
    s.hero(106, 220, SOLO, { eyes: "glad", blush: true, arms: UP });
    s.thing(196, 160, 15, HAT);
    s.thing(28, 112, 8, COIN);
    s.thing(396, 96, 8, COIN);
    s.thing(212, 24, 8, COIN);
    s.thing(418, 246, 7, COIN);
    s.confetti([140, 96, PINK], [344, 170, SKY], [52, 236, LILAC], [350, 40, MINT], [110, 30, SUN]);
  }],
  // "Thank you".
  ["thanks", ["💖", "🙏"], (s) => {
    s.hero(106, 214, SOLO, { eyes: "glad", blush: true });
    s.thing(184, 62, 16, HEART);
    s.thing(56, 150, 7, HEART);
    s.thing(396, 128, 7, HEART);
  }],
  // "Got it": paid back, and glad of it.
  ["rich", ["😎", "🤑"], (s) => {
    s.hero(40, 240, BIG, { eyes: "shades", arms: [[8, 5], [9, 5]] });
    for (const y of [400, 360, 320, 280, 240]) s.thing(322, y, 14, FLAT);
    s.sparks([296, 180], [452, 190, 8]);
  }],
  // "Fine by me": a paw up, and a star for it.
  ["ok", ["👍", "⭐"], (s) => {
    s.hero(70, 214, SOLO, { eyes: "glad", arms: [[8, 5], [9, 4], [9, 3], [9, 2]] });
    s.thing(350, 140, 14, STAR);
    s.sparks([52, 150, 8], [446, 300]);
  }],
];

// ————— the rim and the shadow —————

/** Every pixel that has one of `pixels` within `across` pixels to a side and `down` up or down. */
function grown(pixels, across, down) {
  const rows = new Uint8Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y += 1) {
    for (let x = 0; x < SIDE; x += 1) {
      if (!pixels[y * SIDE + x]) continue;
      rows.fill(1, y * SIDE + Math.max(0, x - across), y * SIDE + Math.min(SIDE, x + across + 1));
    }
  }
  const out = new Uint8Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y += 1) {
    for (let x = 0; x < SIDE; x += 1) {
      if (!rows[y * SIDE + x]) continue;
      for (let to = Math.max(0, y - down); to <= Math.min(SIDE - 1, y + down); to += 1) out[to * SIDE + x] = 1;
    }
  }
  return out;
}

/** The picture with a white rim around all that is drawn, its corners cut, and a shadow under it. */
function rimmed(name, pixels) {
  const [wide, tall] = [grown(pixels, RIM, RIM - CUT), grown(pixels, RIM - CUT, RIM)];
  const [white, shadow] = [number(WHITE), number(SHADOW)];
  const out = new Uint16Array(pixels);
  for (let at = 0; at < SIDE * SIDE; at += 1) if (!out[at] && (wide[at] === 1 || tall[at] === 1)) out[at] = white;
  // What is shut in on all sides is white as well: a sticker is one piece, as if cut out of paper.
  const open = new Uint8Array(SIDE * SIDE);
  const ahead = [];
  const reach = (at) => { if (!open[at] && !out[at]) { open[at] = 1; ahead.push(at); } };
  for (let i = 0; i < SIDE; i += 1) for (const at of [i, (SIDE - 1) * SIDE + i, i * SIDE, i * SIDE + SIDE - 1]) reach(at);
  while (ahead.length > 0) {
    const at = ahead.pop();
    const [x, y] = [at % SIDE, Math.floor(at / SIDE)];
    if (x > 0) reach(at - 1);
    if (x < SIDE - 1) reach(at + 1);
    if (y > 0) reach(at - SIDE);
    if (y < SIDE - 1) reach(at + SIDE);
  }
  for (let at = 0; at < SIDE * SIDE; at += 1) if (!out[at] && !open[at]) out[at] = white;
  // The shadow, last: it falls on what is still empty, from all that is not. From the bottom up, so that it casts none of its own.
  for (let at = SIDE * SIDE - 1; at >= DROP * SIDE; at -= 1) if (!out[at] && out[at - DROP * SIDE]) out[at] = shadow;
  // Nothing may touch the edge: a rim cut off by it is a straight line where a sticker has none.
  for (let i = 0; i < SIDE; i += 1) {
    if (out[i] || out[(SIDE - 1) * SIDE + i] || out[i * SIDE] || out[i * SIDE + SIDE - 1]) throw new Error(`"${name}" reaches the edge`);
  }
  return out;
}

// ————— four kinds of cat, one picture —————

const HERO = { fur: "fur", dark: "dark", nose: "nose", belly: "belly", collar: "collar", spot: "spot", ear: "ear", eye: "eye", side: "side", shut: "shut", blush: "blush" };
/** As `catKind` numbers them (look.ts). */
const KINDS = [{ longWhiskers: false }, { longWhiskers: true }];

function made([name, emoji, draw]) {
  const kinds = KINDS.map((kind) => {
    const scene = new Scene({ ...HERO, ...kind });
    draw(scene);
    return rimmed(name, scene.pixels);
  });
  const colors = [];
  const places = new Map();
  const raw = new Uint8Array(SIDE * (SIDE + 1));
  for (let at = 0; at < SIDE * SIDE; at += 1) {
    const each = kinds.map((pixels) => pixels[at]);
    const key = each.reduce((sum, value) => sum * 65536 + value, 0);
    if (!places.has(key)) {
      places.set(key, colors.length);
      colors.push(each.every((value) => value === each[0]) ? NAMES[each[0]] : each.map((value) => NAMES[value]).join("|"));
    }
    // A row begins with a nought: it is written as it is.
    raw[at + Math.floor(at / SIDE) + 1] = places.get(key);
  }
  if (colors.length > 256) throw new Error(`"${name}" has ${colors.length} colors`);
  const packed = deflateSync(raw, { level: 9 });
  // Whole groups of three bytes, which is what base64 is read by in core (chains/bytes.ts).
  const whole = Buffer.concat([packed, Buffer.alloc((3 - (packed.length % 3)) % 3)]);
  return { name, emoji, colors, size: packed.length, rows: whole.toString("base64"), raw };
}

const all = STICKERS.map(made);
const DATA = "../../packages/core/src/stickers/data.ts";

if (process.argv[2] === "--check") {
  // Is what core has what is drawn here? The packed bytes may differ from one zlib to the next; the pixels may not.
  const { STICKERS: kept } = await import(DATA);
  const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
  const stale = all.length === kept.length ? all.filter(({ name, emoji, colors, raw }, at) => {
    const had = kept[at];
    return !(had.name === name && same(had.emoji, emoji) && same(had.colors, colors)
      && Buffer.from(raw).equals(inflateSync(Buffer.from(had.rows, "base64").subarray(0, had.size))));
  }).map(({ name }) => name) : ["how many there are"];
  if (stale.length > 0) {
    console.error(`packages/core/src/stickers/data.ts is not what this script draws (${stale.join(", ")}): run it without --check.`);
    process.exit(1);
  }
  console.log(`The ${all.length} stickers in core are as drawn here.`);
} else {
  writeFileSync(file(DATA), `// Written by miniapp/scripts/stickers.mjs, which tells what is in it.
/* eslint-disable */
import type { StickerData } from "./look.ts";

export const STICKERS: readonly StickerData[] = [
${all.map(({ raw, ...sticker }) => `  ${JSON.stringify(sticker)},`).join("\n")}
];
`);
  console.log(all.map(({ name, colors, size }) => `${name}: ${colors.length} colors, ${size} bytes`).join("\n"));

  const [folder, ...ids] = process.argv.slice(2);
  if (folder) {
    mkdirSync(folder, { recursive: true });
    // As whoever makes a set gets them: from what has just been written.
    const { catStickers } = await import("../../packages/core/src/stickers/index.ts");
    for (const id of ids.length > 0 ? ids : ["u39"]) {
      for (const { name, png } of catStickers(id)) writeFileSync(`${folder}/${id}-${name}.png`, png);
    }
  }
}
