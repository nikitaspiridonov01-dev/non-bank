// The picture a link to the app is shown with: at night friends fly past the
// moon on a receipt, and the moon is a coin. Not a word is on it: one picture
// for every language. bot-pictures.mjs draws it, and films it: after LONG
// seconds all is as it was.

import { pixelCat } from "../../packages/core/src/cat.ts";

export const LONG = 6;
const [WIDE, TALL] = [640, 360];

/** Between two colours, `k` of the way. */
export const mix = (a, b, k) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("")}`;
const box = (x, y, wide, tall, fill, opacity) => `<path fill="${fill}"${opacity === undefined ? "" : ` opacity="${opacity}"`} d="M${x} ${y}h${wide}v${tall}h${-wide}z"/>`;
/** Everything moves by whole squares of four pixels. */
const step = (at) => Math.round(at / 4) * 4;
/** Turns of a circle: something that is back where it was after LONG seconds has made a whole number of them. */
const turns = (seconds, times, from = 0) => (seconds / LONG * times + from) * 2 * Math.PI;

/** A round thing in squares of `side`. */
function round(x, y, radius, side, fill, opacity) {
  let d = "";
  for (let row = -Math.ceil(radius / side); row < radius / side; row += 1) {
    const half = Math.round(Math.sqrt(Math.max(0, (radius / side) ** 2 - (row + 0.5) ** 2)));
    if (half > 0) d += `M${x - half * side} ${y + row * side}h${2 * half * side}v${side}h${-2 * half * side}z`;
  }
  return `<path fill="${fill}"${opacity === undefined ? "" : ` opacity="${opacity}"`} d="${d}"/>`;
}

// Behind them all.

const EVENING = [["#1a1136", 0], ["#33225f", 0.35], ["#5e4088", 0.62], ["#a4648f", 0.84], ["#f2a07f", 1]];
/** In bands: a picture of 256 colours has no other. */
const SKY = Array.from({ length: 18 }, (_, i) => {
  const at = (i + 0.5) / 18;
  const next = EVENING.findIndex(([, from]) => from >= at);
  const [[a, from], [b, to]] = [EVENING[next - 1], EVENING[next]];
  return box(0, i * 20, WIDE, 20, mix(a, b, (at - from) / (to - from)));
}).join("");
/** Where, and whether it is one of the large ones. */
const STARS = [[40, 36, 1], [92, 92], [140, 28], [176, 76, 1], [232, 24], [60, 140], [24, 196], [120, 148, 1], [252, 104], [200, 132], [560, 40], [604, 84, 1], [588, 160], [620, 24]];
const stars = (seconds) => STARS.map(([x, y, large], i) => {
  const light = Math.round((0.6 + 0.35 * Math.sin(turns(seconds, 1 + (i % 3), i / 5))) * 5) / 5;
  return large ? `<path fill="#fff" opacity="${light}" d="M${x} ${y - 4}h4v4h4v4h-4v4h-4v-4h-4v-4h4z"/>` : box(x, y, 4, 4, "#d9c9ff", light);
}).join("");

/** Round at the bottom: with a notch there it looks like a sad mouth from afar, and the toes like eyes. */
const PAW = "M4 0h2v3h-2zM8 0h2v3h-2zM1 2h2v3h-2zM11 2h2v3h-2zM5 4h4v1h1v1h1v1h1v2h-1v1h-8v-1h-1v-2h1v-1h1v-1h1z";
const [MOON_X, MOON_Y] = [404, 116];
const MOON = round(MOON_X, MOON_Y, 152, 8, "#6a4a96", 0.35) + round(MOON_X, MOON_Y, 128, 8, "#8a62ab", 0.4)
  + round(MOON_X, MOON_Y + 6, 104, 8, "#b9562a") + round(MOON_X, MOON_Y, 104, 8, "#ffb547") + round(MOON_X, MOON_Y, 86, 8, "#e58f35") + round(MOON_X, MOON_Y, 80, 8, "#ffc668")
  + `<path fill="#e08a32" transform="translate(${MOON_X - 56} ${MOON_Y - 56}) scale(8)" d="${PAW}"/>`
  + `<path fill="#ffe2a6" transform="translate(${MOON_X - 64} ${MOON_Y - 72}) scale(8)" d="M0 5v-2h1v-1h1v-1h1v-1h3v1h-2v1h-1v1h-1v2z"/>`;

const CLOUDS = ["M3 0h4v1h-4zM1 1h9v1h-9zM0 2h12v1h-12z", "M2 0h3v1h-3zM7 0h4v1h-4zM1 1h12v1h-12zM0 2h15v1h-15z"];
/** From the left at first, how high, how large its squares are, and which of the two it is. They go by to the left, `rows` times past the picture in the whole time. */
const FAR = [[150, 52, 5, 0, "#4b3580"], [566, 108, 5, 1, "#54398a"], [-24, 164, 8, 1, "#66498f"], [500, 200, 8, 0, "#7d5a9f"]];
const NEAR = [[420, 288, 8, 1, "#b77ea6"], [196, 304, 8, 0, "#c488a3"], [700, 312, 8, 0, "#c488a3"]];
const [ROOM, OUT] = [880, 140];
const clouds = (all, seconds, times) => all.map(([x, y, side, which, fill]) => {
  const at = ((x + OUT - (seconds / LONG) * times * ROOM) % ROOM + ROOM) % ROOM - OUT;
  return `<path fill="${fill}" transform="translate(${step(at)} ${y}) scale(${side})" d="${CLOUDS[which]}"/>`;
}).join("");
const BANK = [[0, 1], [48, 2], [104, 1], [160, 0], [208, 1], [264, 0], [320, 1], [376, 2], [440, 1], [496, 0], [544, 1], [600, 2]]
  .map(([x, up], i, all) => box(x, 352 - up * 8, (all[i + 1]?.[0] ?? WIDE) - x, 8 + up * 8, "#f6d3d8")).join("");

// The receipt. A wave runs along it from its front to its torn end.

const [BACK, FRONT, TOP, DEEP] = [212, 604, 212, 24];
const [PAPER, EDGE, UNDER, WRITTEN, SUM] = ["#fdf7ea", "#ffffff", "#a995cd", "#b3a4c9", "#5b437f"];
const WAVES = 3;
/** How much higher or lower it is there. */
const wave = (x, seconds) => step(11 * Math.sin(((x - BACK) / 176) * 2 * Math.PI + turns(seconds, WAVES)));

function carpet(seconds) {
  let drawn = "";
  for (let x = BACK; x < FRONT; x += 8) {
    // The front of it is rolled up.
    const left = (FRONT - 8 - x) / 8;
    const y = TOP + wave(x, seconds) - (left < 5 ? step((5 - left) ** 2 * 1.6) : 0);
    drawn += box(x, y, 8, DEEP, PAPER) + box(x, y, 8, 4, EDGE) + box(x, y + DEEP, 8, 8, UNDER);
  }
  return drawn;
}

/** What hangs behind: things and what each came to, the sum of them, and the torn end. */
function tail(seconds) {
  const [ROWS, ACROSS] = [13, 96];
  const top = TOP + wave(BACK, seconds) + 8;
  return Array.from({ length: ROWS }, (_, row) => {
    const x = step(BACK - 76 - 3 * row - 0.3 * row * row + (row / ROWS) * 13 * Math.sin(row / 2.2 - turns(seconds, WAVES)));
    const y = top + row * 8;
    if (row === ROWS - 1) return Array.from({ length: ACROSS / 16 }, (_, i) => box(x + i * 16, y, 16, 4, PAPER) + box(x + i * 16, y + 4, 12, 4, PAPER) + box(x + i * 16 + 4, y + 8, 4, 4, PAPER)).join("");
    const paper = box(x, y, ACROSS, 8, ["#cbbbe2", "#e6dbf0"][row] ?? PAPER);
    if (row < 2) return paper;
    const line = { 2: [40, 16], 4: [28, 16], 6: [44, 16], 9: [28, 28] }[row];
    return paper + box(x, y, 4, 8, EDGE) + box(x + ACROSS - 4, y, 4, 8, "#d8cae8")
      + (line ? box(x + 12, y + 2, line[0], row === 9 ? 8 : 4, row === 9 ? SUM : WRITTEN) + box(x + ACROSS - 12 - line[1], y + 2, line[1], row === 9 ? 8 : 4, row === 9 ? SUM : "#8d7bab") : "");
  }).join("");
}

// Who is on it, and what they leave behind.

/** From the left: who, where, and in which seconds they blink and wag their tail. */
const FRIENDS = [["u82", 236, [2.1], [0.6, 1.1]], ["u27", 318, [4.4], [3, 3.5]], ["u39", 400, [1.2, 5.2], [2.2, 2.7]], ["u114", 482, [3.3], [4.6, 5.1]]];
function friend([id, x, blinks, wags], seconds) {
  const { grid, fur } = pixelCat(id);
  const during = (from, long) => seconds >= from && seconds < from + long;
  const [shut, up] = [blinks.some((from) => during(from, 0.14)), wags.some((from) => during(from, 0.25))];
  const squares = grid.flatMap((row, y) => row.map((pixel, x) => (pixel ? box(x, y - (up && pixel.part === "tail" ? 1 : 0), 1, 1, shut && pixel.part === "eye" ? fur : pixel.color) : ""))).join("");
  return `<g transform="translate(${x} ${TOP + wave(x + 36, seconds) - 60}) scale(8)">${squares}</g>`;
}

/** Coins that fly out from under it, one after another: each from the same place, slower and slower, and lower. */
const coins = (seconds) => Array.from({ length: 6 }, (_, i) => {
  const age = ((seconds / LONG) * 2 + i / 6) % 1;
  const radius = [12, 8, 8, 12, 8, 8][i];
  const [x, y] = [step(200 - 210 * age), step(184 + [-22, 14, -6, 20, -30, 4][i] * Math.min(1, 3 * age) + 34 * age * age)];
  const size = age > 0.88 ? radius - 4 : radius;
  return round(x, y + 2, size, 4, "#b9562a") + round(x, y, size, 4, "#ffb547") + box(x - size / 2, y - size / 2, 4, 4, "#ffe2a6");
}).join("");

/** A star that falls, once. */
function falling(seconds) {
  const age = (seconds - 3.6) / 0.7;
  if (age < 0 || age > 1) return "";
  const [x, y] = [step(250 - 190 * age), step(20 + 76 * age)];
  return box(x, y, 8, 4, "#ffffff") + [1, 2, 3, 4].map((i) => box(x + i * 8, y - i * 4 + 4, 8, 4, "#d9c9ff", 1 - i / 5)).join("");
}

/** All of it at that second. */
export const night = (seconds) => `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${TALL}" viewBox="0 0 ${WIDE} ${TALL}" style="display:block" shape-rendering="crispEdges">`
  + SKY + stars(seconds) + falling(seconds) + clouds(FAR, seconds, 1) + MOON + clouds(NEAR, seconds, 1) + BANK + coins(seconds) + tail(seconds) + carpet(seconds)
  + FRIENDS.map((each) => friend(each, seconds)).join("") + "</svg>";
